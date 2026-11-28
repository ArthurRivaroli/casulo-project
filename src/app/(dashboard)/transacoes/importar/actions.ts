"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { suggestCategory } from "@/lib/categorizeStatement";
import { CATEGORY_PALETTE } from "@/lib/categoryColors";
import { toDateInputValue } from "@/lib/dateInput";
import {
  MAX_STATEMENT_BYTES,
  decodeStatementBytes,
  parseStatement as parseStatementText,
} from "@/lib/statementParser";

const MAX_AMOUNT = 1_000_000_000;
const MAX_IMPORT_ROWS = 2000;
const MAX_DESCRIPTION = 200;
const MAX_CATEGORY_NAME = 60;

async function requireSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user) throw new Error("Não autenticado.");
  return session.user;
}

export type ImportRow = {
  key: number;
  date: string;
  description: string;
  amount: number;
  type: "INCOME" | "EXPENSE";
  categoryId: string | null;
  newCategoryName: string | null;
  matched: boolean;
};

export type ParseStatementResult =
  | { error: string; rows?: undefined }
  | { error: null; rows: ImportRow[] };

export async function parseStatement(formData: FormData): Promise<ParseStatementResult> {
  const user = await requireSession();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Escolha um arquivo de extrato." };
  }
  if (file.size > MAX_STATEMENT_BYTES) {
    return { error: "Arquivo grande demais (máximo 900 KB)." };
  }

  let parsed;
  try {
    const text = decodeStatementBytes(new Uint8Array(await file.arrayBuffer()));
    parsed = parseStatementText(text);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Não consegui ler o arquivo." };
  }
  if (parsed.length === 0) {
    return { error: "Nenhum lançamento encontrado no arquivo." };
  }

  const categories = await prisma.category.findMany({
    where: { householdId: user.householdId },
    select: { id: true, name: true, type: true },
  });

  const rows: ImportRow[] = parsed.map((row, key) => ({
    key,
    ...row,
    ...suggestCategory(row.description, row.type, categories),
  }));
  return { error: null, rows };
}

export type ImportSubmission = {
  date: string;
  description: string;
  amount: number;
  type: "INCOME" | "EXPENSE";
  categoryId: string | null;
  newCategoryName: string | null;
};

export type ImportResult =
  | { error: string }
  | { error: null; created: number; skipped: number; newCategories: number };

export async function importTransactions(
  accountId: string,
  rows: ImportSubmission[],
): Promise<ImportResult> {
  const user = await requireSession();
  const householdId = user.householdId;

  if (!Array.isArray(rows) || rows.length === 0) {
    return { error: "Nenhum lançamento selecionado." };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return { error: `Máximo de ${MAX_IMPORT_ROWS} lançamentos por importação.` };
  }

  const account = await prisma.account.findFirst({ where: { id: accountId, householdId } });
  if (!account) return { error: "Conta inválida." };

  const existingCategories = await prisma.category.findMany({
    where: { householdId },
    select: { id: true, name: true, type: true, color: true },
  });
  const categoryById = new Map(existingCategories.map((c) => [c.id, c]));
  const categoryByNameAndType = new Map(
    existingCategories.map((c) => [`${c.type}|${c.name.toLowerCase()}`, c.id]),
  );

  type CleanRow = {
    date: string;
    dateValue: Date;
    description: string | null;
    amount: number;
    type: "INCOME" | "EXPENSE";
    categoryId: string | null;
    newCategoryName: string | null;
  };
  const clean: CleanRow[] = [];

  for (const row of rows) {
    if (row.type !== "INCOME" && row.type !== "EXPENSE") return { error: "Tipo inválido." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return { error: "Data inválida." };
    const dateValue = new Date(`${row.date}T00:00:00`);
    if (Number.isNaN(dateValue.getTime())) return { error: "Data inválida." };
    if (!Number.isFinite(row.amount) || row.amount <= 0 || row.amount > MAX_AMOUNT) {
      return { error: "Valor inválido." };
    }
    const amount = Math.round(row.amount * 100) / 100;
    const description = String(row.description ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_DESCRIPTION);

    let categoryId: string | null = null;
    let newCategoryName: string | null = null;
    if (row.categoryId) {
      const category = categoryById.get(row.categoryId);
      if (!category || category.type !== row.type) return { error: "Categoria inválida." };
      categoryId = category.id;
    } else {
      const name = String(row.newCategoryName ?? "").trim().slice(0, MAX_CATEGORY_NAME);
      if (!name) return { error: "Toda linha precisa de uma categoria." };
      newCategoryName = name;
    }
    clean.push({
      date: row.date,
      dateValue,
      description: description || null,
      amount,
      type: row.type,
      categoryId,
      newCategoryName,
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    // Resolve (or create) each distinct new category once.
    const createdIds = new Map<string, string>();
    let newCategories = 0;
    // Each new category gets the first palette colour nobody uses yet.
    const usedColors = new Set(existingCategories.map((c) => c.color).filter(Boolean));
    const nextColor = () => {
      const free = CATEGORY_PALETTE.find((c) => !usedColors.has(c));
      const color = free ?? CATEGORY_PALETTE[usedColors.size % CATEGORY_PALETTE.length];
      usedColors.add(color);
      return color;
    };
    for (const row of clean) {
      if (!row.newCategoryName) continue;
      const key = `${row.type}|${row.newCategoryName.toLowerCase()}`;
      let id = createdIds.get(key) ?? categoryByNameAndType.get(key);
      if (!id) {
        const created = await tx.category.create({
          data: { name: row.newCategoryName, type: row.type, householdId, color: nextColor() },
        });
        id = created.id;
        newCategories++;
      }
      createdIds.set(key, id);
    }

    // Skip rows already in this account (same day, value, type and text),
    // counting multiplicity so genuinely repeated lines still import.
    const dates = clean.map((r) => r.dateValue.getTime());
    const existing = await tx.transaction.findMany({
      where: {
        householdId,
        accountId,
        date: { gte: new Date(Math.min(...dates)), lte: new Date(Math.max(...dates)) },
      },
      select: { date: true, amount: true, type: true, description: true },
    });
    const seen = new Map<string, number>();
    const keyOf = (date: string, amount: number, type: string, description: string | null) =>
      `${date}|${Math.round(amount * 100)}|${type}|${description ?? ""}`;
    for (const t of existing) {
      const key = keyOf(toDateInputValue(t.date), t.amount, t.type, t.description);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }

    const toCreate = [];
    let skipped = 0;
    for (const row of clean) {
      const key = keyOf(row.date, row.amount, row.type, row.description);
      const count = seen.get(key) ?? 0;
      if (count > 0) {
        seen.set(key, count - 1);
        skipped++;
        continue;
      }
      const categoryId =
        row.categoryId ??
        createdIds.get(`${row.type}|${row.newCategoryName!.toLowerCase()}`)!;
      toCreate.push({
        amount: row.amount,
        description: row.description,
        date: row.dateValue,
        type: row.type,
        householdId,
        accountId,
        categoryId,
        userId: user.id,
      });
    }
    if (toCreate.length > 0) await tx.transaction.createMany({ data: toCreate });
    return { created: toCreate.length, skipped, newCategories };
  }, { timeout: 30000 });

  revalidatePath("/transacoes");
  revalidatePath("/contas");
  revalidatePath("/categorias");
  revalidatePath("/orcamentos");
  revalidatePath("/");
  return { error: null, ...result };
}
