import { anchorCell } from "../../shared/blockFace";
import { type Cell, cellOf } from "../../shared/cells";
import type { CellBox, Size } from "../box";
import type { QuarterTurn } from "../rotation/quarterTurn";
import {
  type AnchorCorner,
  boxAtCorner,
  cornerCell,
  turnCorner,
} from "./anchorCorner";
import { centeredBox } from "./centered";
import type { PasteSpot } from "./spot";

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
  spot: PasteSpot,
  turn: QuarterTurn,
): CellBox {
  if (placement.kind === "centered")
    return centeredBox(spot.cell, size, spot.facing, placement.lift);
  return boxAtCorner(
    anchorCell(spot.cell, spot.face ?? "up"),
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
