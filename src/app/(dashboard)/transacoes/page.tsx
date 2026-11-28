import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/formatCurrency";
import { createTransaction } from "./actions";
import { TransactionFields } from "./TransactionFields";
import { TransactionRow } from "./TransactionRow";

function param(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export default async function TransacoesPage({
  searchParams,
}: PageProps<"/transacoes">) {
  const session = await getServerSession(authOptions);
  const householdId = session!.user.householdId;

  const query = await searchParams;
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(param(query.mes)) ? param(query.mes) : "";
  const categoria = param(query.categoria).slice(0, 64);
  const conta = param(query.conta).slice(0, 64);
  const q = param(query.q).slice(0, 100);
  const hasFilters = !!(mes || categoria || conta || q);

  const monthRange = mes
    ? {
        gte: new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)) - 1, 1),
        lt: new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)), 1),
      }
    : undefined;

  const [accounts, categories, transactions] = await Promise.all([
    prisma.account.findMany({
      where: { householdId },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      where: { householdId },
      orderBy: { name: "asc" },
    }),
    prisma.transaction.findMany({
      where: {
        householdId,
        ...(monthRange && { date: monthRange }),
        ...(categoria && { categoryId: categoria }),
        ...(conta && { accountId: conta }),
        ...(q && { description: { contains: q, mode: "insensitive" as const } }),
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { account: true, category: true },
    }),
  ]);

  const totals = transactions.reduce(
    (acc, t) => {
      if (t.type === "INCOME") acc.income += t.amount;
      else acc.expense += t.amount;
      return acc;
    },
    { income: 0, expense: 0 },
  );

  const canCreate = accounts.length > 0 && categories.length > 0;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Transações
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Lançamentos de receitas e despesas da casa.
          </p>
        </div>
        <Link
          href="/transacoes/importar"
          className="text-sm font-medium text-indigo-600 hover:text-indigo-500"
        >
          Importar extrato
        </Link>
      </div>

      {canCreate ? (
        <form
          action={createTransaction}
          className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex sm:flex-wrap sm:items-end dark:border-zinc-800 dark:bg-zinc-900"
        >
          <TransactionFields
            key={transactions.length}
            accounts={accounts}
            categories={categories}
            showRecurrenceOptions
          />
          <button
            type="submit"
            className="col-span-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 sm:col-auto"
          >
            Adicionar
          </button>
        </form>
      ) : (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-400">
          {accounts.length === 0 && categories.length === 0
            ? "Cadastre pelo menos uma conta e uma categoria para lançar transações."
            : accounts.length === 0
              ? "Cadastre pelo menos uma conta para lançar transações."
              : "Cadastre pelo menos uma categoria para lançar transações."}
          <br />
          {accounts.length === 0 && (
            <Link href="/contas" className="font-medium text-indigo-600 hover:text-indigo-500">
              Ir para Contas
            </Link>
          )}
          {accounts.length === 0 && categories.length === 0 && " · "}
          {categories.length === 0 && (
            <Link
              href="/categorias"
              className="font-medium text-indigo-600 hover:text-indigo-500"
            >
              Ir para Categorias
            </Link>
          )}
        </p>
      )}

      <form
        method="get"
        className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex sm:flex-wrap sm:items-end dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div>
          <label htmlFor="filter-mes" className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Mês
          </label>
          <input
            id="filter-mes"
            name="mes"
            type="month"
            defaultValue={mes}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          />
        </div>
        <div className="min-w-0 sm:min-w-[140px]">
          <label htmlFor="filter-categoria" className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Categoria
          </label>
          <select
            id="filter-categoria"
            name="categoria"
            defaultValue={categoria}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 sm:min-w-[140px]">
          <label htmlFor="filter-conta" className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Conta
          </label>
          <select
            id="filter-conta"
            name="conta"
            defaultValue={conta}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          >
            <option value="">Todas</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 sm:min-w-[160px] sm:flex-1">
          <label htmlFor="filter-q" className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Buscar na descrição
          </label>
          <input
            id="filter-q"
            name="q"
            defaultValue={q}
            placeholder="Ex: mercadona"
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Filtrar
        </button>
        {hasFilters && (
          <Link
            href="/transacoes"
            className="self-center text-center text-sm font-medium text-indigo-600 hover:text-indigo-500"
          >
            Limpar
          </Link>
        )}
      </form>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {transactions.length} lançamento(s) · despesas{" "}
        <span className="font-medium text-red-600">-{formatCurrency(totals.expense)}</span> ·
        receitas{" "}
        <span className="font-medium text-emerald-600">+{formatCurrency(totals.income)}</span>
      </p>

      {transactions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-400">
          {hasFilters ? "Nenhuma transação com esses filtros." : "Nenhuma transação lançada ainda."}
        </p>
      ) : (
        <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white shadow-sm dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {transactions.map((transaction) => (
            <TransactionRow
              key={transaction.id}
              transaction={transaction}
              accounts={accounts}
              categories={categories}
            />
          ))}
        </div>
      )}
    </div>
  );
}
