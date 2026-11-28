export type ParsedStatementRow = {
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // always positive
  type: "INCOME" | "EXPENSE";
};

export const MAX_STATEMENT_BYTES = 900 * 1024;
const MAX_ROWS = 2000;

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export function decodeStatementBytes(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 200));
  const declared = /encoding="([^"]+)"/i.exec(head)?.[1]?.toLowerCase();
  if (declared === "utf-8" || declared === "utf8") {
    return new TextDecoder("utf-8").decode(bytes);
  }
  if (declared) return new TextDecoder("latin1").decode(bytes);
  // No XML declaration (likely CSV): prefer UTF-8, fall back to latin1.
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("latin1").decode(bytes);
  }
}

// Excel 2003 XML ("SpreadsheetML"), which Portuguese banks export with an
// .xls extension. The format is regular enough that a small extractor is
// safer than pulling in a general spreadsheet library for untrusted uploads.
function readSpreadsheetMl(text: string): string[][] {
  const rows: string[][] = [];
  const rowRe = /<Row\b[^>]*?(?:\/>|>([\s\S]*?)<\/Row>)/g;
  const cellRe = /<Cell\b[^>]*?(?:\/>|>([\s\S]*?)<\/Cell>)/g;
  const dataRe = /<Data\b[^>]*>([\s\S]*?)<\/Data>/;

  for (const rowMatch of text.matchAll(rowRe)) {
    const cells: string[] = [];
    for (const cellMatch of (rowMatch[1] ?? "").matchAll(cellRe)) {
      const data = dataRe.exec(cellMatch[1] ?? "");
      cells.push(data ? decodeEntities(data[1]).trim() : "");
    }
    rows.push(cells);
    if (rows.length > MAX_ROWS + 50) break;
  }
  return rows;
}

function readCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = firstLine.split(";").length >= firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
      if (rows.length > MAX_ROWS + 50) break;
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

function parseAmountCell(value: string | undefined): number | null {
  if (!value) return null;
  let v = value.replace(/\s|€|EUR/gi, "");
  if (v === "" || v === "-") return null;
  const lastComma = v.lastIndexOf(",");
  const lastDot = v.lastIndexOf(".");
  if (lastComma > lastDot) v = v.replace(/\./g, "").replace(",", ".");
  else v = v.replace(/,/g, "");
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function parseDateCell(value: string | undefined): string | null {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = /^(\d{2})[-/.](\d{2})[-/.](\d{4})/.exec(value);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

export function parseStatement(text: string): ParsedStatementRow[] {
  const looksLikeXml = /<Workbook\b/i.test(text.slice(0, 2000)) || /<Row\b/i.test(text.slice(0, 5000));
  const grid = looksLikeXml ? readSpreadsheetMl(text) : readCsv(text);

  let headerIndex = -1;
  let cols = { date: -1, description: -1, debit: -1, credit: -1 };
  for (let i = 0; i < grid.length; i++) {
    const names = grid[i].map(normalize);
    const date = names.findIndex((n) => n === "data operacao" || n === "data");
    const description = names.findIndex((n) => n.startsWith("descri"));
    const debit = names.findIndex((n) => n === "debito");
    const credit = names.findIndex((n) => n === "credito");
    if (date >= 0 && description >= 0 && debit >= 0 && credit >= 0) {
      headerIndex = i;
      cols = { date, description, debit, credit };
      break;
    }
  }
  if (headerIndex < 0) {
    throw new Error(
      "Não encontrei as colunas Data, Descrição, Débito e Crédito no arquivo.",
    );
  }

  const result: ParsedStatementRow[] = [];
  for (const row of grid.slice(headerIndex + 1)) {
    const date = parseDateCell(row[cols.date]);
    const description = (row[cols.description] ?? "").replace(/\s+/g, " ").trim();
    if (!date || !description) continue;

    const debit = parseAmountCell(row[cols.debit]);
    const credit = parseAmountCell(row[cols.credit]);
    if (debit !== null && debit !== 0) {
      result.push({ date, description, amount: Math.abs(debit), type: "EXPENSE" });
    } else if (credit !== null && credit !== 0) {
      result.push({ date, description, amount: Math.abs(credit), type: "INCOME" });
    }
    if (result.length > MAX_ROWS) {
      throw new Error(`O arquivo tem lançamentos demais (máximo ${MAX_ROWS}).`);
    }
  }
  return result;
}
