import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ImportClient } from "./ImportClient";

export default async function ImportarPage() {
  const session = await getServerSession(authOptions);
  const householdId = session!.user.householdId;

  const [accounts, categories] = await Promise.all([
    prisma.account.findMany({
      where: { householdId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.category.findMany({
      where: { householdId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, type: true },
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Importar extrato
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Suba o extrato do banco, confira as categorias sugeridas e importe tudo de uma vez.
        </p>
      </div>

      {accounts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-400">
          Cadastre pelo menos uma conta para importar um extrato.{" "}
          <Link href="/contas" className="font-medium text-indigo-600 hover:text-indigo-500">
            Ir para Contas
          </Link>
        </p>
      ) : (
        <ImportClient accounts={accounts} categories={categories} />
      )}
    </div>
  );
}
