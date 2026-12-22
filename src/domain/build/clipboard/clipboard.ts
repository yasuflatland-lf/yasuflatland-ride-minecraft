import type { BlockFace } from "../../shared/blockFace";
import type { Cell } from "../../shared/cells";
import type { BlockState } from "../blockState";
import { type CellBox, type Size, sizeOf, volume } from "../box";
import { type Facing, oppositeFacing } from "../rotation/facing";
import { type QuarterTurn, rotatedSize } from "../rotation/quarterTurn";
import type { Selection } from "../selection";
import type { StructureHandle } from "../structure/handle";
import { anchorCornerOf } from "./anchorCorner";
import { worldFront } from "./centered";
import {
  aimedBox,
  cornerPlacement,
  markerCell,
  type PastePlacement,
} from "./placement";

export interface Clipboard {
  readonly placement: PastePlacement;
  readonly material: BlockState;
  readonly facing: Facing;
  /** Box dimensions. */
  readonly size: Size;
  /** What the "copied" and paste hint messages show. */
  readonly blockCount: number;
  readonly contents: {
    readonly kind: "structure";
    readonly handle: StructureHandle;
  };
}

export function clipboardOf({
  selection,
  facing,
  handle,
  point1,
}: {
  point1?: Cell;
  selection: Selection;
  facing: Facing;
  handle: StructureHandle;
}): Clipboard {
  return {
    placement: cornerPlacement(anchorCornerOf(selection.box, point1, facing)),
    material: selection.material,
    facing,
    size: sizeOf(selection.box),
    blockCount: volume(selection.box),
    contents: { kind: "structure", handle },
  };
}

export function ownedStructureOf(
  clipboard: Clipboard | undefined,
): StructureHandle | undefined {
  return clipboard?.contents.handle;
}

export type PasteTarget = {
  front?: Facing;
  anchor: Cell;
  corner: Cell;
  box: CellBox;
  turn: QuarterTurn;
};

export function targetAt(
  clipboard: Clipboard,
  box: CellBox,
  turn: QuarterTurn,
  block: Cell,
): PasteTarget {
  return {
    ...(clipboard.placement.kind === "centered"
      ? { front: worldFront(oppositeFacing(clipboard.facing), turn) }
      : {}),
    turn,
    box,
    anchor: box.min,
    corner: markerCell(clipboard.placement, box, turn, block),
  };
}

export function pasteTarget(
  clipboard: Clipboard,
  block: Cell,
  face: BlockFace,
  turn: QuarterTurn,
  facing: Facing = clipboard.facing,
): PasteTarget {
  const size = rotatedSize(clipboard.size, turn);
  const box = aimedBox(clipboard.placement, size, block, face, turn, facing);
  return targetAt(clipboard, box, turn, block);
}
