"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { formatCurrency } from "@/lib/formatCurrency";
import { formatDate } from "@/lib/formatDate";
import {
  importTransactions,
  parseStatement,
  type ImportResult,
  type ImportRow,
} from "./actions";

type AccountOption = { id: string; name: string };
type CategoryOption = { id: string; name: string; type: "INCOME" | "EXPENSE" };

type EditableRow = ImportRow & { included: boolean };
type Filter = "all" | "new" | "review";

const inputClass =
  "w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800";

function rowValue(row: EditableRow) {
  return row.categoryId ? `id:${row.categoryId}` : `new:${row.newCategoryName}`;
}

export function ImportClient({
  accounts,
  categories,
}: {
  accounts: AccountOption[];
  categories: CategoryOption[];
}) {
  const [rows, setRows] = useState<EditableRow[] | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [result, setResult] = useState<Extract<ImportResult, { error: null }> | null>(null);
  const [isParsing, startParse] = useTransition();
  const [isImporting, startImport] = useTransition();

  const selected = useMemo(() => (rows ?? []).filter((r) => r.included), [rows]);
  const totals = useMemo(() => {
    let expense = 0;
    let income = 0;
    for (const r of selected) {
      if (r.type === "EXPENSE") expense += r.amount;
      else income += r.amount;
    }
    return { expense, income };
  }, [selected]);

  // New category names suggested so far, offered as options in every matching row.
  const newNames = useMemo(() => {
    const names = new Set<string>();
    for (const r of rows ?? []) {
      if (r.newCategoryName) names.add(`${r.type}|${r.newCategoryName}`);
    }
    return [...names].map((n) => {
      const [type, ...rest] = n.split("|");
      return { type: type as "INCOME" | "EXPENSE", name: rest.join("|") };
    });
  }, [rows]);

  const counts = useMemo(() => {
    const list = rows ?? [];
    return {
      all: list.length,
      new: list.filter((r) => r.newCategoryName !== null).length,
      review: list.filter((r) => !r.matched).length,
    };
  }, [rows]);

  const visibleRows = useMemo(
    () =>
      (rows ?? []).filter((r) => {
        if (filter === "new" && r.newCategoryName === null) return false;
        if (filter === "review" && r.matched) return false;
        if (categoryFilter && rowValue(r) !== categoryFilter) return false;
        return true;
      }),
    [rows, filter, categoryFilter],
  );

  // Every category currently assigned to some row, for the "by category" filter.
  const usedCategories = useMemo(() => {
    const byValue = new Map<string, string>();
    for (const r of rows ?? []) {
      const name = r.categoryId
        ? categories.find((c) => c.id === r.categoryId)?.name
        : `${r.newCategoryName} (nova)`;
      if (name) byValue.set(rowValue(r), `${name} · ${r.type === "INCOME" ? "receita" : "despesa"}`);
    }
    return [...byValue.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows, categories]);

  function handleParse(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setError(null);
    setResult(null);
    setFilter("all");
    setCategoryFilter("");
    startParse(async () => {
      const response = await parseStatement(formData);
      if (response.error !== null) {
        setError(response.error);
        setRows(null);
        return;
      }
      setRows(response.rows.map((r) => ({ ...r, included: true })));
    });
  }

  function updateRow(key: number, patch: Partial<EditableRow>) {
    setRows((current) => current?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null);
  }

  function handleCategoryChange(row: EditableRow, value: string) {
    if (value === "__new__") {
      const name = prompt("Nome da nova categoria:")?.trim();
      if (!name) return;
      updateRow(row.key, { categoryId: null, newCategoryName: name, matched: true });
    } else if (value.startsWith("id:")) {
      updateRow(row.key, { categoryId: value.slice(3), newCategoryName: null, matched: true });
    } else {
      updateRow(row.key, { categoryId: null, newCategoryName: value.slice(4), matched: true });
    }
  }

  function handleImport() {
    setError(null);
    startImport(async () => {
      const response = await importTransactions(
        accountId,
        selected.map((r) => ({
          date: r.date,
          description: r.description,
          amount: r.amount,
          type: r.type,
          categoryId: r.categoryId,
          newCategoryName: r.newCategoryName,
        })),
      );
      if (response.error !== null) {
        setError(response.error);
        return;
      }
      setResult(response);
      setRows(null);
    });
  }

  if (result) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <p className="font-medium">
          {result.created} lançamento(s) importado(s)
          {result.skipped > 0 && `, ${result.skipped} já existia(m) e foi(ram) ignorado(s)`}
          {result.newCategories > 0 && `, ${result.newCategories} categoria(s) nova(s) criada(s)`}.
        </p>
        <Link href="/transacoes" className="font-medium text-indigo-600 hover:text-indigo-500">
          Ver transações
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={handleParse}
        className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="min-w-0 flex-1">
          <label
            htmlFor="file"
            className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            Extrato (.xls, .xlsx exportado em XML, ou .csv)
          </label>
          <input
            id="file"
            name="file"
            type="file"
            accept=".xls,.xml,.csv"
            required
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={isParsing}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
        >
          {isParsing ? "Lendo..." : "Ler extrato"}
        </button>
      </form>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {rows && (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <label
                htmlFor="accountId"
                className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                Conta do extrato
              </label>
              <select
                id="accountId"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputClass}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {selected.length} de {rows.length} selecionados · despesas{" "}
              <span className="font-medium text-red-600">-{formatCurrency(totals.expense)}</span> ·
              receitas{" "}
              <span className="font-medium text-emerald-600">+{formatCurrency(totals.income)}</span>
            </p>
            <button
              type="button"
              onClick={handleImport}
              disabled={isImporting || selected.length === 0 || !accountId}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {isImporting ? "Importando..." : `Importar ${selected.length} lançamento(s)`}
            </button>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", "Todos", counts.all],
                  ["new", "Categoria nova", counts.new],
                  ["review", "Sem classificação (revisar)", counts.review],
                ] as const
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-full border px-3 py-1 text-sm ${
                    filter === value
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {label} ({count})
                </button>
              ))}
            </div>
            <select
              aria-label="Filtrar por categoria"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={inputClass}
            >
              <option value="">Todas as categorias</option>
              {usedCategories.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Mostrando {visibleRows.length} de {rows.length}. Escolher uma categoria numa linha
              tira ela da lista de revisão.
            </p>
          </div>

          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white shadow-sm dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {visibleRows.map((row) => {
              const existing = categories.filter((c) => c.type === row.type);
              const suggestions = newNames.filter((n) => n.type === row.type);
              return (
                <div
                  key={row.key}
                  className={`flex flex-col gap-2 px-4 py-3 ${row.included ? "" : "opacity-50"}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex min-w-0 items-center gap-3 text-sm text-zinc-500 dark:text-zinc-400">
                      <input
                        type="checkbox"
                        checked={row.included}
                        onChange={(e) => updateRow(row.key, { included: e.target.checked })}
                      />
                      <span className="shrink-0">{formatDate(new Date(`${row.date}T00:00:00`))}</span>
                    </label>
                    <span
                      className={`shrink-0 font-medium ${
                        row.type === "INCOME" ? "text-emerald-600" : "text-red-600"
                      }`}
                    >
                      {row.type === "INCOME" ? "+" : "-"}
                      {formatCurrency(row.amount)}
                    </span>
                  </div>
                  <p className="min-w-0 break-words text-sm text-zinc-900 dark:text-zinc-50">
                    {row.description}
                  </p>
                  <select
                    value={rowValue(row)}
                    onChange={(e) => handleCategoryChange(row, e.target.value)}
                    className={inputClass}
                  >
                    {existing.map((c) => (
                      <option key={c.id} value={`id:${c.id}`}>
                        {c.name}
                      </option>
                    ))}
                    {suggestions.map((s) => (
                      <option key={s.name} value={`new:${s.name}`}>
                        {s.name} (nova)
                      </option>
                    ))}
                    <option value="__new__">＋ Nova categoria…</option>
                  </select>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
