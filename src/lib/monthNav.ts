export function shiftMonth(month: number, year: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1);
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

export function parseMonthYear(searchParams: { month?: string; year?: string }) {
  const now = new Date();
  const month = Number(searchParams.month);
  const year = Number(searchParams.year);

  return {
    month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : now.getMonth() + 1,
    year: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : now.getFullYear(),
  };
}

export function monthLabel(month: number, year: number) {
  return new Date(year, month - 1, 1).toLocaleDateString("pt-PT", {
    month: "long",
    year: "numeric",
  });
}

// "YYYY-MM", the value format of <input type="month"> and the /transacoes `mes` filter.
export function monthParam(month: number, year: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}
