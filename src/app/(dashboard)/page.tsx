import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assignCategoryColors } from "@/lib/categoryColors";
import { ACCOUNT_TYPE_LABELS } from "@/lib/accountTypes";
import Link from "next/link";
import { formatCurrency } from "@/lib/formatCurrency";
import { monthLabel, parseMonthYear, shiftMonth } from "@/lib/monthNav";
import { TransactionSummaryRow } from "@/components/TransactionSummaryRow";
import { ExpenseByCategoryChart } from "./ExpenseByCategoryChart";
import { MonthlyBalanceChart } from "./MonthlyBalanceChart";

const DEFAULT_CATEGORY_COLOR = "#6366f1";
const MONTHS_IN_TREND = 6;

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const session = await getServerSession(authOptions);
  const householdId = session!.user.householdId;

  const query = await searchParams;
  const { month, year } = parseMonthYear({
    month: typeof query.month === "string" ? query.month : undefined,
    year: typeof query.year === "string" ? query.year : undefined,
  });
  const previous = shiftMonth(month, year, -1);
  const next = shiftMonth(month, year, 1);
  const selectedCategoryParam =
    typeof query.categoria === "string" ? query.categoria : null;

  const [accounts, transactions, categories] = await Promise.all([
    prisma.account.findMany({
      where: { householdId },
      orderBy: { name: "asc" },
    }),
    prisma.transaction.findMany({
      where: { householdId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: { category: true, account: true },
    }),
    prisma.category.findMany({
      where: { householdId },
      select: { id: true, name: true, color: true },
    }),
  ]);
  const categoryColors = assignCategoryColors(categories);

  const monthTransactions = transactions.filter(
    (t) => t.date.getFullYear() === year && t.date.getMonth() === month - 1,
  );

  const recentTransactions = monthTransactions.slice(0, 5);

  const expenseByCategory = new Map<
    string,
    { id: string; name: string; color: string; value: number }
  >();
  for (const t of monthTransactions) {
    if (t.type !== "EXPENSE") continue;
    const existing = expenseByCategory.get(t.categoryId);
    if (existing) {
      existing.value += t.amount;
    } else {
      expenseByCategory.set(t.categoryId, {
        id: t.categoryId,
        name: t.category.name,
        color: categoryColors.get(t.categoryId) ?? DEFAULT_CATEGORY_COLOR,
        value: t.amount,
      });
    }
  }
  const expenseChartData = Array.from(expenseByCategory.values()).sort(
    (a, b) => b.value - a.value,
  );

  // Only trust the category from the URL if it has spending this month.
  const selectedCategory = selectedCategoryParam
    ? (expenseByCategory.get(selectedCategoryParam) ?? null)
    : null;
  const categoryTransactions = selectedCategory
    ? monthTransactions.filter(
        (t) => t.type === "EXPENSE" && t.categoryId === selectedCategoryParam,
      )
    : [];

  const monthlyBalanceData = Array.from({ length: MONTHS_IN_TREND }, (_, i) => {
    const monthDate = new Date(year, month - 1 - (MONTHS_IN_TREND - 1 - i), 1);
    const net = transactions
      .filter(
        (t) =>
          t.date.getFullYear() === monthDate.getFullYear() &&
          t.date.getMonth() === monthDate.getMonth(),
      )
      .reduce((sum, t) => sum + (t.type === "INCOME" ? t.amount : -t.amount), 0);

    return {
      label: monthDate.toLocaleDateString("pt-PT", { month: "short" }),
      month: monthDate.getMonth() + 1,
      year: monthDate.getFullYear(),
      net,
    };
  });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Resumo
          </h1>
          <p className="mt-1 text-sm capitalize text-zinc-500 dark:text-zinc-400">
            {monthLabel(month, year)}
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm font-medium">
          <Link
            href={`/?month=${previous.month}&year=${previous.year}`}
            className="text-indigo-600 hover:text-indigo-500"
          >
            ← Anterior
          </Link>
          <Link
            href={`/?month=${next.month}&year=${next.year}`}
            className="text-indigo-600 hover:text-indigo-500"
          >
            Próximo →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Gastos por categoria
          </h2>
          <ExpenseByCategoryChart
            data={expenseChartData}
            selectedId={selectedCategory ? selectedCategoryParam : null}
            month={month}
            year={year}
          />
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Evolução do saldo
          </h2>
          <MonthlyBalanceChart
            data={monthlyBalanceData}
            selectedMonth={month}
            selectedYear={year}
          />
        </div>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-bold text-zinc-900 dark:text-zinc-50">
          Contas
        </h2>
        {accounts.length === 0 ? (
          <EmptyState message="Nenhuma conta cadastrada ainda." />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {accounts.map((account) => (
              <Link
                key={account.id}
                href={`/transacoes?conta=${account.id}`}
                className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm hover:border-indigo-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-indigo-700"
              >
                <p className="font-medium text-zinc-900 dark:text-zinc-50">
                  {account.name}
                </p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {ACCOUNT_TYPE_LABELS[account.type]}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        {selectedCategory ? (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                Gastos em {selectedCategory.name} · {formatCurrency(selectedCategory.value)}
              </h2>
              <Link
                href={`/?month=${month}&year=${year}`}
                scroll={false}
                className="text-sm font-medium text-indigo-600 hover:text-indigo-500"
              >
                Limpar filtro
              </Link>
            </div>
            <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white shadow-sm dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {categoryTransactions.map((t) => (
                <TransactionSummaryRow key={t.id} transaction={t} />
              ))}
            </div>
          </>
        ) : (
          <>
            <h2 className="mb-3 text-lg font-bold text-zinc-900 dark:text-zinc-50">
              Transações recentes
            </h2>
            {recentTransactions.length === 0 ? (
              <EmptyState message="Nenhuma transação neste mês." />
            ) : (
              <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white shadow-sm dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {recentTransactions.map((t) => (
                  <TransactionSummaryRow key={t.id} transaction={t} />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-400">
      {message}
    </div>
  );
}
