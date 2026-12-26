import { cellOf } from "../../shared/cells";
import { boxFromSize, type CellBox, type Size } from "../box";
import {
  FACINGS,
  type Facing,
  facingVector,
  rightOf,
} from "../rotation/facing";
import type { QuarterTurn } from "../rotation/quarterTurn";
import { BUILD_SPEC } from "../spec";
import type { PasteSpot } from "./spot";

export function frontBox(
  { cell, facing }: PasteSpot,
  size: Size,
  lift: number,
): CellBox {
  const forward = facingVector(facing);
  const right = rightOf(forward);
  function minimum(axis: "x" | "z") {
    const span = size[axis] - 1;
    if (forward[axis] > 0) return cell[axis] + BUILD_SPEC.placeGap;
    if (forward[axis] < 0) return cell[axis] - BUILD_SPEC.placeGap - span;
    const left = Math.floor(span / 2);
    return cell[axis] - (right[axis] > 0 ? left : span - left);
  }
  return boxFromSize(
    cellOf({ x: minimum("x"), y: cell.y + lift, z: minimum("z") }),
    size,
  );
}

export function worldFront(front: Facing, turn: QuarterTurn): Facing {
  return FACINGS[(FACINGS.indexOf(front) + turn) % 4] as Facing;
}

export function turnedFront(front: Facing): Facing {
  return worldFront(front, 3);
}
