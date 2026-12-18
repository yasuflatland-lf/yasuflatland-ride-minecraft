import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import { expect, it } from "vitest";
import { BUILD_KEPT_BLOCKS } from "../../../src/domain/build/edit/guard";
import {
  KEPT_BLOCKS,
  PLACE_KEPT_BLOCKS,
} from "../../../src/domain/shared/keptBlocks";

it.each([
  { rule: "bulldozer protection (ADR 0137)", blocks: KEPT_BLOCKS },
  { rule: "build protection (ADR 0178)", blocks: BUILD_KEPT_BLOCKS },
])(
  "lists each kept block once as a real vanilla block id for $rule",
  ({ blocks }) => {
    const vanilla = new Set<string>(Object.values(MinecraftBlockTypes));
    expect(new Set(blocks).size).toBe(blocks.length);
    for (const id of blocks) expect(vanilla.has(id), id).toBe(true);
  },
);
it("keeps every vanilla sign and shelf", () => {
  for (const id of Object.values(MinecraftBlockTypes)) {
    if (
      id === "minecraft:standing_sign" ||
      id === "minecraft:wall_sign" ||
      id.endsWith("_standing_sign") ||
      id.endsWith("_wall_sign") ||
      id.endsWith("_hanging_sign")
    ) {
      expect(BUILD_KEPT_BLOCKS).toContain(id);
    }
    if (id.endsWith("_shelf")) expect(PLACE_KEPT_BLOCKS).toContain(id);
  }
});
it("keeps air, the liquids, and every block that holds items (ADR 0137)", () => {
  expect(KEPT_BLOCKS).toEqual(
    expect.arrayContaining(
      [
        "air",
        "water",
        "flowing_water",
        "lava",
        "flowing_lava",
        "chest",
        "trapped_chest",
        "ender_chest",
        "barrel",
        "undyed_shulker_box",
        "white_shulker_box",
        "black_shulker_box",
        "furnace",
        "lit_furnace",
        "blast_furnace",
        "lit_blast_furnace",
        "smoker",
        "lit_smoker",
        "hopper",
        "dropper",
        "dispenser",
        "crafter",
        "brewing_stand",
        "chiseled_bookshelf",
        "decorated_pot",
        "lectern",
        "jukebox",
        "copper_chest",
        "waxed_oxidized_copper_chest",
        "oak_shelf",
        "warped_shelf",
        "frame",
        "glow_frame",
        "campfire",
        "soul_campfire",
        "flower_pot",
        "suspicious_sand",
        "suspicious_gravel",
        "beehive",
        "bee_nest",
      ].map((id) => `minecraft:${id}`),
    ),
  );
});
it("cuts bedrock, technical, unbreakable, and light blocks (ADR 0137)", () => {
  for (const id of [
    "bedrock",
    "barrier",
    "command_block",
    "structure_block",
    "end_portal_frame",
    "reinforced_deepslate",
    "light_block_15",
  ])
    expect(KEPT_BLOCKS).not.toContain(`minecraft:${id}`);
});
