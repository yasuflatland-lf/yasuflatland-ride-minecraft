import { WOOD_TYPES } from "./woodTypes";

// The blade cut keeps KEPT_BLOCKS so it never floods or drains, and every block that holds items, including item frames and campfires, is kept with its contents. Cell-based placement may write into air and fluids but never over PLACE_KEPT_BLOCKS (ADR 0137, 0178, 0181).
const OPEN_BLOCKS: readonly string[] = [
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:lava",
  "minecraft:flowing_lava",
];

/** The blocks a placement (a fill or a road) must never overwrite. Air and fluids are kept only by the bulldozer blade cut (ADR 0137, 0178, 0181). */
export const PLACE_KEPT_BLOCKS: readonly string[] = [
  "minecraft:chest",
  "minecraft:trapped_chest",
  "minecraft:ender_chest",
  "minecraft:barrel",
  "minecraft:undyed_shulker_box",
  "minecraft:white_shulker_box",
  "minecraft:orange_shulker_box",
  "minecraft:magenta_shulker_box",
  "minecraft:light_blue_shulker_box",
  "minecraft:yellow_shulker_box",
  "minecraft:lime_shulker_box",
  "minecraft:pink_shulker_box",
  "minecraft:gray_shulker_box",
  "minecraft:light_gray_shulker_box",
  "minecraft:cyan_shulker_box",
  "minecraft:purple_shulker_box",
  "minecraft:blue_shulker_box",
  "minecraft:brown_shulker_box",
  "minecraft:green_shulker_box",
  "minecraft:red_shulker_box",
  "minecraft:black_shulker_box",
  "minecraft:furnace",
  "minecraft:lit_furnace",
  "minecraft:blast_furnace",
  "minecraft:lit_blast_furnace",
  "minecraft:smoker",
  "minecraft:lit_smoker",
  "minecraft:hopper",
  "minecraft:dropper",
  "minecraft:dispenser",
  "minecraft:crafter",
  "minecraft:brewing_stand",
  "minecraft:chiseled_bookshelf",
  "minecraft:decorated_pot",
  "minecraft:lectern",
  "minecraft:jukebox",
  "minecraft:copper_chest",
  "minecraft:exposed_copper_chest",
  "minecraft:weathered_copper_chest",
  "minecraft:oxidized_copper_chest",
  "minecraft:waxed_copper_chest",
  "minecraft:waxed_exposed_copper_chest",
  "minecraft:waxed_weathered_copper_chest",
  "minecraft:waxed_oxidized_copper_chest",
  ...WOOD_TYPES.map((wood) => `minecraft:${wood}_shelf`),
  "minecraft:frame",
  "minecraft:glow_frame",
  "minecraft:campfire",
  "minecraft:soul_campfire",
  "minecraft:flower_pot",
  "minecraft:suspicious_sand",
  "minecraft:suspicious_gravel",
  "minecraft:beehive",
  "minecraft:bee_nest",
];

export const KEPT_BLOCKS: readonly string[] = [
  ...OPEN_BLOCKS,
  ...PLACE_KEPT_BLOCKS,
];

export function isOpenBlock(typeId: string): boolean {
  return OPEN_BLOCKS.includes(typeId);
}
