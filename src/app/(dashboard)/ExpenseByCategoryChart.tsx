"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/formatCurrency";
import { ChartTooltip } from "./ChartTooltip";

type Item = { id: string; name: string; color: string; value: number };

export function ExpenseByCategoryChart({
  data,
  selectedId,
  month,
  year,
}: {
  data: Item[];
  selectedId: string | null;
  month: number;
  year: number;
}) {
  const router = useRouter();
  const selected = data.find((d) => d.id === selectedId) ?? null;

  // Clicking the selected category clears the selection.
  function hrefFor(categoryId: string | null) {
    const base = `/?month=${month}&year=${year}`;
    return categoryId ? `${base}&categoria=${categoryId}` : base;
  }

  if (data.length === 0) {
    return (
      <p className="flex h-40 items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
        Nenhuma despesa neste mês.
      </p>
    );
  }

  function toggle(id: string) {
    router.push(hrefFor(id === selectedId ? null : id), { scroll: false });
  }

  return (
    <div className="text-zinc-500 dark:text-zinc-400 [&_*]:outline-none">
      <ResponsiveContainer width="100%" height={Math.max(120, data.length * 40)}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 56, left: 4, bottom: 4 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={120}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "currentColor" }}
          />
          <Tooltip
            content={ChartTooltip}
            cursor={{ fill: "currentColor", opacity: 0.05 }}
          />
          <Bar
            dataKey="value"
            radius={[0, 4, 4, 0]}
            maxBarSize={20}
            cursor="pointer"
            onClick={(entry) => toggle((entry as unknown as Item).id)}
            label={{
              position: "right",
              formatter: (value: unknown) => formatCurrency(Number(value)),
              fontSize: 12,
              fill: "currentColor",
            }}
          >
            {data.map((entry) => (
              <Cell
                key={entry.id}
                fill={entry.color}
                fillOpacity={selectedId && selectedId !== entry.id ? 0.55 : 1}
                stroke={selectedId === entry.id ? "currentColor" : "none"}
                strokeWidth={selectedId === entry.id ? 2 : 0}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <details className="mt-2 text-sm">
        <summary className="cursor-pointer select-none text-xs font-medium text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200">
          {selected ? `Categoria: ${selected.name}` : "Filtrar por categoria"}
        </summary>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {data.map((entry) => (
            <li key={entry.id}>
              <Link
                href={hrefFor(entry.id === selectedId ? null : entry.id)}
                scroll={false}
                aria-pressed={entry.id === selectedId}
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs ${
                  entry.id === selectedId
                    ? "bg-indigo-600 text-white"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.name}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
