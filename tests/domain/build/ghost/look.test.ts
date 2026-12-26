import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { ghostLookOf } from "../../../../src/domain/build/ghost/look";

it.each([
  [undefined, "air structure_void light_block light_block_7 barrier"],
  ["doorLower", "oak_door wooden_door poplar_door"],
  [
    "glass",
    "glass tinted_glass red_stained_glass glass_pane red_stained_glass_pane",
  ],
  [
    "red",
    "red_wool red_concrete red_terracotta red_concrete_powder red_shulker_box red_candle red_bed red_banner",
  ],
  ["lightGray", "silver_glazed_terracotta light_gray_wool"],
  ["lightBlue", "light_blue_carpet"],
  ["plant", "oak_leaves short_grass vine poppy"],
  ["plant", "melon_stem pumpkin_stem azalea_leaves_flowered"],
  ["plant", "deadbush waterlily sunflower wildflowers kelp bamboo"],
  ["plant", "moss_block moss_carpet pale_moss_block pale_moss_carpet"],
  [
    "wood",
    "crimson_stem warped_stem stripped_crimson_stem stripped_warped_stem mushroom_stem",
  ],
  ["wood", "bamboo_block stripped_bamboo_block"],
  [
    "wood",
    "poplar_log poplar_planks poplar_wood stripped_poplar_log stripped_poplar_wood",
  ],
  [
    "wood",
    "poplar_stairs poplar_slab poplar_double_slab poplar_fence poplar_fence_gate poplar_trapdoor",
  ],
  [
    "wood",
    "poplar_button poplar_pressure_plate poplar_hanging_sign poplar_standing_sign poplar_wall_sign",
  ],
  ["stone", "end_stone tuff_bricks polished_blackstone_bricks"],
  ["earth", "dirt_with_roots"],
  [
    "wood",
    "oak_planks stripped_oak_log oak_stairs oak_fence chest oak_trapdoor trapdoor fence_gate oak_slab oak_double_slab",
  ],
  [
    "stone",
    "stone stone_bricks cobblestone mossy_cobblestone deepslate_bricks",
  ],
  ["brick", "brick_block nether_brick mud_bricks"],
  ["earth", "sand sandstone red_sandstone dirt grass_block"],
  ["water", "water flowing_water"],
  ["common", "glowstone redstone_lamp red_mushroom_block blue_ice"],
] as const)("uses look %s for %s", (look, names) => {
  for (const name of names.split(" "))
    expect(ghostLookOf(`minecraft:${name}`), name).toBe(look);
});

it("only recognizes doors outside vanilla", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(
        "thing",
        "stone",
        "air",
        "glass",
        "oak_door",
        "oak_trapdoor",
        "red_wool",
      ),
      (name) => {
        expect(ghostLookOf(`other:${name}`)).toBe(
          name.endsWith("_door") ? "doorLower" : "common",
        );
      },
    ),
  );
});

it("never mistakes sandstone, glowstone or redstone for stone", () => {
  for (const id of Object.values(MinecraftBlockTypes)) {
    if (/sandstone|glowstone|redstone/.test(id))
      expect(ghostLookOf(id), id).not.toBe("stone");
  }
});
