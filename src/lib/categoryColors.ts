// Categorical palette (validated reference set, assigned in fixed order).
export const CATEGORY_PALETTE = [
  "#2a78d6",
  "#eb6834",
  "#1baf7a",
  "#eda100",
  "#e87ba4",
  "#008300",
  "#4a3aa7",
  "#e34948",
];

type CategoryLike = { id: string; name: string; color: string | null };

// Keeps a category's own colour; categories without one (e.g. created by the
// statement import) get palette colours in name order, so a category keeps the
// same colour in every month and on every page.
export function assignCategoryColors(categories: CategoryLike[]): Map<string, string> {
  const colors = new Map<string, string>();
  const uncolored = categories
    .filter((c) => !c.color)
    .sort((a, b) => a.name.localeCompare(b.name));
  uncolored.forEach((c, i) => colors.set(c.id, CATEGORY_PALETTE[i % CATEGORY_PALETTE.length]));
  for (const c of categories) if (c.color) colors.set(c.id, c.color);
  return colors;
}
