import { anchorCell, type BlockFace } from "../../shared/blockFace";
import { type Cell, cellOf } from "../../shared/cells";
import type { CellBox, Size } from "../box";
import type { Facing } from "../rotation/facing";
import type { QuarterTurn } from "../rotation/quarterTurn";
import {
  type AnchorCorner,
  boxAtCorner,
  cornerCell,
  turnCorner,
} from "./anchorCorner";
import { centeredBox } from "./centered";

export type PastePlacement =
  | Readonly<{ kind: "corner"; anchor: AnchorCorner }>
  | Readonly<{ kind: "centered"; lift: number }>;

export function centeredPlacement(lift: number): PastePlacement {
  if (!Number.isInteger(lift)) throw new RangeError("Expected an integer lift");
  return Object.freeze({ kind: "centered", lift });
}

export function cornerPlacement(anchor: AnchorCorner): PastePlacement {
  return Object.freeze({
    kind: "corner",
    anchor: Object.freeze({ ...anchor }),
  });
}

export function aimedBox(
  placement: PastePlacement,
  size: Size,
  block: Cell,
  face: BlockFace,
  turn: QuarterTurn,
  facing: Facing,
): CellBox {
  if (placement.kind === "centered")
    return centeredBox(block, size, facing, placement.lift);
  return boxAtCorner(
    anchorCell(block, face),
    size,
    turnCorner(placement.anchor, turn),
  );
}

export function snapsToGround(placement: PastePlacement): boolean {
  return placement.kind === "corner";
}

export function markerCell(
  placement: PastePlacement,
  box: CellBox,
  turn: QuarterTurn,
  block: Cell,
): Cell {
  if (placement.kind === "centered") return cellOf({ ...block, y: box.min.y });
  return cornerCell(box, turnCorner(placement.anchor, turn));
}
