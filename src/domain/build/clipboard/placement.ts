import { anchorCell, type BlockFace } from "../../shared/blockFace";
import type { Cell } from "../../shared/cells";
import type { CellBox, Size } from "../box";
import type { QuarterTurn } from "../rotation/quarterTurn";
import {
  type AnchorCorner,
  boxAtCorner,
  cornerCell,
  turnCorner,
} from "./anchorCorner";

export type PastePlacement = Readonly<{ kind: "corner"; anchor: AnchorCorner }>;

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
): CellBox {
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
): Cell {
  return cornerCell(box, turnCorner(placement.anchor, turn));
}
