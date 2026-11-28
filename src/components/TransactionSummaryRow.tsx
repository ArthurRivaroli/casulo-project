import { formatCurrency } from "@/lib/formatCurrency";
import { formatDate } from "@/lib/formatDate";
import { RecurrenceBadge } from "@/components/RecurrenceBadge";

export function TransactionSummaryRow({
  transaction: t,
}: {
  transaction: {
    description: string | null;
    type: "INCOME" | "EXPENSE";
    amount: number;
    date: Date;
    isFixed: boolean;
    installmentNumber: number | null;
    installmentTotal: number | null;
    category: { name: string };
    account: { name: string };
  };
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-zinc-900 dark:text-zinc-50">
            {t.description || t.category.name}
          </p>
          <RecurrenceBadge
            isFixed={t.isFixed}
            installmentNumber={t.installmentNumber}
            installmentTotal={t.installmentTotal}
          />
        </div>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {t.category.name} · {t.account.name} · {formatDate(t.date)}
        </p>
      </div>
      <span
        className={
          t.type === "INCOME"
            ? "shrink-0 font-medium text-emerald-600"
            : "shrink-0 font-medium text-red-600"
        }
      >
        {t.type === "INCOME" ? "+" : "-"}
        {formatCurrency(t.amount)}
      </span>
    </div>
  );
}
