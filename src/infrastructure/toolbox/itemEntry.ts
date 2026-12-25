import type { ToolItemId } from "../../domain/toolbox/stock";

export type MenuEntryOverrides = Readonly<
  Record<string, { readonly textKey: string; readonly iconPath: string }>
>;

export function itemEntry(id: ToolItemId, overrides: MenuEntryOverrides) {
  const override = overrides[id];
  if (override) return { id, ...override };
  return {
    id,
    textKey: `item.${id}.name`,
    iconPath: `textures/items/${id.replace(":", "/")}`,
  };
}
