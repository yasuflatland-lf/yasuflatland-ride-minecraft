import type { ToolItemId } from "../../domain/toolbox/stock";

export function itemEntry(id: ToolItemId) {
  if (id === "yasu_build:warp_block") {
    return {
      id,
      textKey: `tile.${id}.name`,
      iconPath: "textures/blocks/yasu_build/warp_block_top",
    };
  }
  return {
    id,
    textKey: `item.${id}.name`,
    iconPath: `textures/items/${id.replace(":", "/")}`,
  };
}
