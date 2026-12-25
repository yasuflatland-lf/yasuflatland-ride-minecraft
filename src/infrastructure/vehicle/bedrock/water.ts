import type { Dimension } from "@minecraft/server";
import { cellOf } from "../../../domain/shared/cells";
import type { Vec3 } from "../../../domain/shared/vec";

/** Whether the block cell at `at` holds water, including a waterlogged block. */
export function isWaterAt(dimension: Dimension, at: Vec3): boolean {
  try {
    const block = dimension.getBlock(cellOf(at));
    return (
      block !== undefined &&
      (block.typeId === "minecraft:water" ||
        block.typeId === "minecraft:flowing_water" ||
        block.typeId === "minecraft:bubble_column" ||
        block.isWaterlogged)
    );
  } catch {
    return false; // Unloaded chunk or outside the world
  }
}

// On the dev BDS (2026-12-25), settled minecraft:water reported liquid_depth 0
// for a source and 1-7 for flow from the source or the foot of a fall.
// Falling water reported 8 plus the depth of the cell it fell from
// (8 under a source, 11 under a depth 3 cell).
export function flowStepOf(dimension: Dimension, at: Vec3): number | undefined {
  try {
    const block = dimension.getBlock(cellOf(at));
    if (
      !block ||
      (block.typeId !== "minecraft:water" &&
        block.typeId !== "minecraft:flowing_water")
    )
      return undefined;
    const depth = block.permutation.getState("liquid_depth");
    return typeof depth === "number" && depth >= 1 && depth <= 7
      ? depth
      : undefined;
  } catch {
    return undefined;
  }
}

export function isLavaAt(dimension: Dimension, at: Vec3): boolean {
  try {
    const block = dimension.getBlock(cellOf(at));
    return (
      block?.typeId === "minecraft:lava" ||
      block?.typeId === "minecraft:flowing_lava"
    );
  } catch {
    return false;
  }
}
