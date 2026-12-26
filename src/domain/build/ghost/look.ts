import { isDoor } from "../placer/doors";

const colors = [
  "white",
  "orange",
  "magenta",
  "lightBlue",
  "yellow",
  "lime",
  "pink",
  "gray",
  "lightGray",
  "cyan",
  "purple",
  "blue",
  "brown",
  "green",
  "red",
  "black",
] as const;

export const GHOST_LOOKS = [
  "doorLower",
  "doorUpper",
  "glass",
  ...colors,
  "plant",
  "wood",
  "stone",
  "brick",
  "earth",
  "water",
  "common",
] as const;
export type GhostLook = (typeof GHOST_LOOKS)[number];

const dyes = new Map<string, GhostLook>([
  ["silver", "lightGray"],
  ...colors.map(
    (look) =>
      [look.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), look] as const,
  ),
]);

const dyed =
  /^([a-z]+|light_blue|light_gray)_(?:(?:wool|concrete)(?:_stairs|_slab|_double_slab)?|concrete_powder|carpet|terracotta|glazed_terracotta|shulker_box|candle|bed|banner)$/;
const plantSuffix =
  /(?:^|_)(?:leaves|sapling|vine|vines|flower|tulip|fern|bush|azalea|mushroom|lily_pad|orchid|daisy|poppy|dandelion|allium|cornflower|peony|lilac|lily_of_the_valley|short_grass|tall_grass|seagrass)$/;
const plantName =
  /^(?:(?:crimson|warped|hanging|(?:muddy_)?mangrove)_roots|(?:melon|pumpkin)_stem|azalea_leaves_flowered|deadbush|waterlily|sunflower|wildflowers|kelp|bamboo|(?:pale_)?moss_(?:block|carpet))$/;
const woodSuffix =
  /(?:^|_)(?:planks|log|wood|hyphae|chest|bookshelf|barrel|crafting_table)$/;
const woodName =
  /^(?:(?:stripped_)?(?:(?:crimson|warped)_stem|bamboo_block)|mushroom_stem|trapdoor|fence_gate|fence)$/;
const woodPart =
  /^(?:oak|dark_oak|pale_oak|birch|spruce|jungle|acacia|mangrove|cherry|poplar|bamboo|crimson|warped|wooden)_(?:mosaic_)?(?:stairs|fence|fence_gate|trapdoor|slab|double_slab|button|pressure_plate|standing_sign|wall_sign|hanging_sign|mosaic)$/;
const stone =
  /(?:^|_)(?:stone|cobblestone|deepslate|andesite|diorite|granite|blackstone|tuff|calcite|basalt)(?:_|$)/;
const earth =
  /(?:^|_)(?:sand|sandstone|dirt|gravel|mud|clay|grass_block|grass_path|farmland|podzol|mycelium)(?:_|$)/;

export function ghostLookOf(typeId: string): GhostLook | undefined {
  if (isDoor(typeId)) return "doorLower";
  if (!typeId.startsWith("minecraft:")) return "common";
  const name = typeId.slice("minecraft:".length);
  if (/^(?:air|structure_void|light_block(?:_\d+)?|barrier)$/.test(name))
    return undefined;
  if (/(?:^|_)glass(?:_pane)?$/.test(name)) return "glass";
  const dye = dyed.exec(name)?.[1];
  if (dye && dyes.has(dye)) return dyes.get(dye);
  if (plantSuffix.test(name) || plantName.test(name)) return "plant";
  if (woodSuffix.test(name) || woodName.test(name) || woodPart.test(name))
    return "wood";
  if (
    stone.test(name) &&
    !/(?:^|_)(?:sandstone|redstone|glowstone)(?:_|$)/.test(name)
  )
    return "stone";
  if (/(?:^|_)bricks?(?:_|$)/.test(name)) return "brick";
  if (earth.test(name)) return "earth";
  if (/^(?:flowing_)?water$/.test(name)) return "water";
  return "common";
}
