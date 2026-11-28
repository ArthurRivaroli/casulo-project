type EntryType = "INCOME" | "EXPENSE";

type Rule = {
  label: string;
  pattern: RegExp;
  // Words used to recognise an existing category the user may have named differently.
  aliases: string[];
};

const EXPENSE_RULES: Rule[] = [
  { label: "Renda/Habitação", pattern: /Silvestre da Silva/i, aliases: ["renda", "habitac", "aluguel", "aluguer"] },
  { label: "Crédito/Empréstimo", pattern: /COFIDIS/i, aliases: ["credito", "emprestimo", "financiamento", "prestac"] },
  { label: "Segurança Social", pattern: /SEGURANCA SOCIAL/i, aliases: ["seguranca social", "imposto"] },
  { label: "Combustível", pattern: /PETROGAL|EURO BOMBA|GALP|REPSOL/i, aliases: ["combustivel", "gasolina", "transporte"] },
  { label: "Água", pattern: /AGERE|AGUAS/i, aliases: ["agua", "contas"] },
  { label: "Telecom/Internet", pattern: /MEO,|DIGI PORTUGAL|VODAFONE|NOS COMUNICA/i, aliases: ["telecom", "internet", "telefone", "telemovel"] },
  { label: "Ginásio", pattern: /EFIT|GINASIO|FITNESS/i, aliases: ["ginasio", "academia"] },
  { label: "Assinaturas digitais", pattern: /GOOGLE|Amazon Prime|ANTHROPIC|NETFLIX|SPOTIFY|APPLE\.COM/i, aliases: ["assinatura", "streaming", "digital"] },
  { label: "Taxas bancárias", pattern: /IMPOSTO DO SELO|IMP SELO|MANUTENCAO CONTA|COMISSAO/i, aliases: ["taxa", "banco", "bancari"] },
  { label: "Levantamento (dinheiro)", pattern: /^LEVANTAMENTO/i, aliases: ["levantamento", "dinheiro", "saque"] },
  { label: "Farmácia/Saúde", pattern: /FARMACIA|PRISMA SORRISOS|CLINICA|HOSPITAL|DENTIST/i, aliases: ["farmacia", "saude"] },
  { label: "Supermercado", pattern: /CONTINENTE|MERCADONA|LIDL|PINGO DOCE|RECHEIO|FROIZ|MEGA CHINA|TALHO|AUCHAN|MINIPRECO/i, aliases: ["mercado", "supermercado", "mercearia", "alimentac"] },
  { label: "Restaurantes/Cafés", pattern: /MCDONALDS|MANTEIGARIA|BRAKIOSK|EATALY|PASTELARIA|SEASIDE|FANCY ALLEGORY|CAFE|RESTAURANTE|BURGER|PIZZA/i, aliases: ["restaurante", "cafe", "lanche", "alimentacao fora"] },
  { label: "Cantina/Trabalho", pattern: /APTIV BRAGA|FAURECIA/i, aliases: ["cantina", "trabalho"] },
  { label: "Compras/Casa/Vestuário", pattern: /IKEA|LEROY MERLIN|WORTEN|MANSA HOME|TOYS R US|NORMALAS|PRIMARK|ZARA|LEFTIES|ICREGREEN|KINGDOM PET|SINAL MAGICO|CRAZY PUPPET|POSICO|TF BRAGA|AMAZON|Vinted|ARM  ?FANCY/i, aliases: ["compras", "casa", "vestuario", "roupa"] },
  { label: "Transferência pessoal", pattern: /^TRF |MBWAY\)-APP PROPRIA/i, aliases: ["transferencia", "familia"] },
];

const INCOME_RULES: Rule[] = [
  { label: "Salário", pattern: /APTIVPORT|SALARIO|VENCIMENTO/i, aliases: ["salario", "ordenado", "vencimento"] },
  { label: "Subsídio Habitação", pattern: /INSTITUTO DA HABITACAO/i, aliases: ["subsidio", "habitac"] },
  { label: "Reembolsos", pattern: /DEVOLUCAO|SEGUROS/i, aliases: ["reembolso", "devoluc", "seguro"] },
  { label: "Doações", pattern: /Igreja/i, aliases: ["doac", "igreja"] },
  { label: "Transferência pessoal", pattern: /^TRF /i, aliases: ["transferencia", "familia"] },
];

const FALLBACK_LABEL: Record<EntryType, string> = {
  EXPENSE: "Outras despesas",
  INCOME: "Outras receitas",
};

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

type CategoryRef = { id: string; name: string; type: EntryType };

// `matched` is false when no keyword rule recognised the description, so the
// category is just a generic fallback the user should look at.
export type CategorySuggestion = { matched: boolean } & (
  | { categoryId: string; newCategoryName: null }
  | { categoryId: null; newCategoryName: string }
);

export function suggestCategory(
  description: string,
  type: EntryType,
  existing: CategoryRef[],
): CategorySuggestion {
  const rules = type === "EXPENSE" ? EXPENSE_RULES : INCOME_RULES;
  const rule = rules.find((r) => r.pattern.test(description));
  const label = rule?.label ?? FALLBACK_LABEL[type];
  const candidates = existing.filter((c) => c.type === type);

  const exact = candidates.find((c) => normalize(c.name) === normalize(label));
  if (exact) return { matched: !!rule, categoryId: exact.id, newCategoryName: null };

  if (rule) {
    const aliased = candidates.find((c) => {
      const name = normalize(c.name);
      return rule.aliases.some((a) => name.includes(a));
    });
    if (aliased) return { matched: true, categoryId: aliased.id, newCategoryName: null };
  }

  return { matched: !!rule, categoryId: null, newCategoryName: label };
}
