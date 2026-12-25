import type { Dimension } from "@minecraft/server";
import type { Cell } from "../../../domain/shared/cells";
import type { Vec3 } from "../../../domain/shared/vec";
import {
  overflowExitSpot as findOverflowExitSpot,
  seatExitSpot as findSeatExitSpot,
} from "../../../domain/vehicle/seatExit";
import { sampleBlock } from "../../shared/engine/blocks";

function sampleAt(dimension: Dimension) {
  return (cell: Cell) => sampleBlock(dimension, cell, { probeSolidity: false });
}

export function seatExitSpot(dimension: Dimension, at: Vec3): Vec3 | undefined {
  return findSeatExitSpot(at, sampleAt(dimension));
}

export function overflowExitSpot(
  dimension: Dimension,
  feet: Cell,
): Vec3 | undefined {
  return findOverflowExitSpot(feet, sampleAt(dimension));
}
