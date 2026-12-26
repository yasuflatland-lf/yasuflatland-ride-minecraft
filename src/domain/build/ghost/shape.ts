import type { BlockState } from "../blockState";
import { isDoor } from "../placer/doors";
import { ghostLookOf } from "./look";

export const GHOST_SHAPES = [
  "cube",
  "bottomHalf",
  "topHalf",
  "panelEdge",
  "panelMiddle",
] as const;
export type GhostShape = (typeof GHOST_SHAPES)[number];

export function ghostShapeOf(
  typeId: string,
  states: BlockState["states"],
): GhostShape {
  if (isDoor(typeId)) return "panelEdge";
  if (!typeId.startsWith("minecraft:")) return "cube";
  const name = typeId.slice("minecraft:".length);
  if (/(?:^|_)pane$/.test(name)) return "panelMiddle";
  if (/(?:^|_)carpet$/.test(name)) return "bottomHalf";
  if (/(?:^|_)trapdoor$/.test(name))
    return states.upside_down_bit === true ? "topHalf" : "bottomHalf";
  if (name.endsWith("_slab") && !/(?:^|_)double_/.test(name))
    return states["minecraft:vertical_half"] === "top"
      ? "topHalf"
      : "bottomHalf";
  return "cube";
}

const fullWood =
  /^(?:stripped_)?(?:oak|dark_oak|pale_oak|birch|spruce|jungle|acacia|mangrove|cherry|poplar|bamboo|crimson|warped)_(?:planks|wood|log|stem|hyphae|double_slab|mosaic)$|^(?:stripped_)?bamboo_block$/;
const fullStone =
  /^(?:stone|smooth_stone|end_stone|tuff_bricks|polished_blackstone_bricks|(?:mossy_)?cobblestone|(?:mossy_|cracked_|chiseled_)?stone_bricks|(?:cobbled_|polished_|chiseled_)?deepslate|(?:cracked_)?deepslate_(?:bricks|tiles)|(?:polished_)?(?:andesite|granite|diorite|blackstone|tuff|basalt)|calcite)$/;
const fullBrick =
  /^(?:brick_block|mud_bricks|(?:red_)?nether_brick|end_bricks)$/;
const fullEarth =
  /^(?:sand|red_sand|(?:smooth_|cut_|chiseled_)?(?:red_)?sandstone|dirt|coarse_dirt|rooted_dirt|dirt_with_roots|grass_block|gravel|clay|mud|packed_mud|podzol|mycelium)$/;

export function isOpaqueCube(typeId: string): boolean {
  const look = ghostLookOf(typeId);
  const name = typeId.slice("minecraft:".length);
  switch (look) {
    case "wood":
      return (
        fullWood.test(name) ||
        /^(?:bookshelf|crafting_table|barrel)$/.test(name)
      );
    case "stone":
      return fullStone.test(name);
    case "brick":
      return fullBrick.test(name);
    case "earth":
      return fullEarth.test(name);
    case undefined:
    case "common":
    case "plant":
    case "glass":
    case "water":
    case "doorLower":
    case "doorUpper":
      return false;
    default:
      return /_(?:wool|concrete|concrete_powder|terracotta)$/.test(name);
  }
}
