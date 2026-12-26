import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  ghostShapeOf,
  isOpaqueCube,
} from "../../../../src/domain/build/ghost/shape";

it.each([
  ["panelEdge", "oak_door wooden_door poplar_door"],
  ["panelMiddle", "glass_pane red_stained_glass_pane"],
  ["bottomHalf", "moss_carpet pale_moss_carpet poplar_slab poplar_trapdoor"],
  ["bottomHalf", "light_blue_carpet oak_trapdoor trapdoor oak_slab"],
  [
    "cube",
    "glass tinted_glass red_stained_glass red_wool red_concrete red_terracotta silver_glazed_terracotta oak_leaves short_grass vine poppy oak_planks stripped_oak_log oak_stairs oak_fence chest oak_double_slab stone_bricks cobblestone mossy_cobblestone deepslate_bricks brick_block nether_brick mud_bricks sand sandstone red_sandstone dirt grass_block water flowing_water glowstone redstone_lamp",
  ],
] as const)("uses %s for %s", (shape, names) => {
  for (const name of names.split(" "))
    expect(ghostShapeOf(`minecraft:${name}`, {}), name).toBe(shape);
});

it("only single slabs and trapdoors change half", () => {
  fc.assert(
    fc.property(fc.boolean(), fc.boolean(), (top, upside) => {
      const states = {
        "minecraft:vertical_half": top ? "top" : "bottom",
        upside_down_bit: upside,
      };
      for (const id of Object.values(MinecraftBlockTypes)) {
        if (id.endsWith("_slab"))
          expect(ghostShapeOf(id, states), id).toBe(
            id.includes("double_") ? "cube" : top ? "topHalf" : "bottomHalf",
          );
        if (id.endsWith("trapdoor"))
          expect(ghostShapeOf(id, states), id).toBe(
            upside ? "topHalf" : "bottomHalf",
          );
        if (id.endsWith("_pane"))
          expect(ghostShapeOf(id, states), id).toBe("panelMiddle");
        if (id.endsWith("_carpet"))
          expect(ghostShapeOf(id, states), id).toBe("bottomHalf");
      }
      expect(ghostShapeOf("other:thing", states)).toBe("cube");
      expect(ghostShapeOf("other:oak_slab", states)).toBe("cube");
    }),
    { numRuns: 10 },
  );
});

it.each([
  [true, "dirt_with_roots bamboo_block stripped_bamboo_block"],
  [true, "end_stone tuff_bricks polished_blackstone_bricks"],
  [
    true,
    "poplar_log poplar_planks poplar_wood stripped_poplar_log stripped_poplar_wood poplar_double_slab",
  ],
  [false, "poplar_stairs poplar_slab poplar_fence poplar_trapdoor poplar_door"],
  [true, "oak_planks stone red_wool dirt brick_block"],
  [
    false,
    "oak_stairs oak_fence cobblestone_wall oak_slab glass oak_leaves water oak_door glowstone chest red_bed red_banner red_carpet red_candle red_shulker_box stone_button stone_pressure_plate ladder farmland grass_path",
  ],
] as const)("opacity %s for %s", (opaque, names) => {
  for (const name of names.split(" "))
    expect(isOpaqueCube(`minecraft:${name}`), name).toBe(opaque);
});

it("never hides neighbors behind partial vanilla blocks", () => {
  for (const id of Object.values(MinecraftBlockTypes)) {
    if (/stairs|fence|wall|door|carpet|button|sign|pressure_plate/.test(id))
      expect(isOpaqueCube(id), id).toBe(false);
  }
});
