import type { Brand } from "../shared/ids";

export type ToolItemId = Brand<string, "ToolItemId">;
export type Supply = "each" | "single";
export type StockItem = Readonly<{ id: ToolItemId; supply: Supply }>;
export const TOOLBOX_GROUPS = [
  "vehicles",
  "building",
  "warp",
  "equipment",
] as const;
export type ToolboxGroup = (typeof TOOLBOX_GROUPS)[number];
export const TAKE_ALL_GROUPS: readonly ToolboxGroup[] = ["building"];
export type ToolboxStock = Readonly<Record<ToolboxGroup, readonly StockItem[]>>;

export function defineStock(groups: ToolboxStock): ToolboxStock {
  const seen = new Set<ToolItemId>();
  const stock = {} as Record<ToolboxGroup, readonly StockItem[]>;
  for (const group of TOOLBOX_GROUPS) {
    if (!groups[group].length) throw new Error(`Empty toolbox group: ${group}`);
    stock[group] = Object.freeze(
      groups[group].map(({ id, supply }) => {
        if (seen.has(id)) throw new Error(`Duplicate toolbox item: ${id}`);
        seen.add(id);
        return Object.freeze({ id, supply });
      }),
    );
  }
  return Object.freeze(stock);
}

export function itemsToGive(
  items: readonly StockItem[],
  carried: ReadonlySet<string>,
): readonly ToolItemId[] {
  return items
    .filter((item) => item.supply === "each" || !carried.has(item.id))
    .map((item) => item.id);
}
