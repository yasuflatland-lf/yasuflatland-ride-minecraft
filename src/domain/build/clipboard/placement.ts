import { anchorCell } from "../../shared/blockFace";
import type { Cell } from "../../shared/cells";
import type { CellBox, Size } from "../box";
import type { QuarterTurn } from "../rotation/quarterTurn";
import {
  type AnchorCorner,
  boxAtCorner,
  cornerCell,
  turnCorner,
} from "./anchorCorner";
import { frontBox } from "./front";
import type { PasteSpot } from "./spot";

export type PastePlacement =
  | Readonly<{ kind: "corner"; anchor: AnchorCorner }>
  | Readonly<{ kind: "front"; lift: number }>;

export function frontPlacement(lift: number): PastePlacement {
  if (!Number.isInteger(lift)) throw new RangeError("Expected an integer lift");
  return Object.freeze({ kind: "front", lift });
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
  if (placement.kind === "front") return frontBox(spot, size, placement.lift);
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
): Cell | undefined {
  if (placement.kind === "front") return undefined;
  return cornerCell(box, turnCorner(placement.anchor, turn));
}
