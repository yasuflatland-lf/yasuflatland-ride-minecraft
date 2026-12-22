import { type Cell, cellOf } from "../../shared/cells";
import { boxFromSize, type CellBox, type Size } from "../box";
import {
  FACINGS,
  type Facing,
  facingVector,
  rightOf,
} from "../rotation/facing";
import type { QuarterTurn } from "../rotation/quarterTurn";

export function centeredBox(
  center: Cell,
  size: Size,
  facing: Facing,
  lift: number,
): CellBox {
  const forward = facingVector(facing);
  const right = rightOf(forward);
  function minimum(axis: "x" | "z") {
    const positive = forward[axis] + right[axis] > 0;
    return (
      center[axis] - Math.floor((positive ? size[axis] - 1 : size[axis]) / 2)
    );
  }
  return boxFromSize(
    cellOf({ x: minimum("x"), y: center.y + 1 + lift, z: minimum("z") }),
    size,
  );
}

export function worldFront(front: Facing, turn: QuarterTurn): Facing {
  return FACINGS[(FACINGS.indexOf(front) + turn) % 4] as Facing;
}

export function turnedFront(front: Facing): Facing {
  return worldFront(front, 3);
}
