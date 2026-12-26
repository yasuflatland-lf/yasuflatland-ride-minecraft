import type { Cell } from "../../shared/cells";
import { AIR, type BlockState } from "../blockState";
import { type CellBox, type Size, sizeOf, volume } from "../box";
import { DEFAULT_FRONT } from "../placer/memory";
import { type Facing, oppositeFacing } from "../rotation/facing";
import { type QuarterTurn, rotatedSize } from "../rotation/quarterTurn";
import type { Selection } from "../selection";
import type { StructureHandle } from "../structure/handle";
import { anchorCornerOf } from "./anchorCorner";
import { worldFront } from "./front";
import {
  aimedBox,
  cornerPlacement,
  frontPlacement,
  markerCell,
  type PastePlacement,
} from "./placement";
import type { PasteSpot } from "./spot";

export interface Clipboard {
  readonly placement: PastePlacement;
  readonly material: BlockState;
  readonly facing: Facing;
  /** Box dimensions. */
  readonly size: Size;
  /** What the "copied" and paste hint messages show. */
  readonly blockCount: number;
  readonly contents:
    | Readonly<{ kind: "borrowed"; handle: StructureHandle; reading: boolean }>
    | Readonly<{ kind: "structure"; handle: StructureHandle }>;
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

export function borrowedClipboard({
  name,
  size,
  front,
  lift,
}: {
  name: StructureHandle;
  size: Size;
  front: Facing | undefined;
  lift: number;
}): Clipboard {
  return {
    placement: frontPlacement(lift),
    material: AIR,
    facing: oppositeFacing(front ?? DEFAULT_FRONT),
    size,
    blockCount: size.x * size.y * size.z,
    contents: { kind: "borrowed", handle: name, reading: front === undefined },
  };
}

export function isReading(clipboard: Clipboard | undefined): boolean {
  return clipboard?.contents.kind === "borrowed" && clipboard.contents.reading;
}

export function isBorrowed(clipboard: Clipboard | undefined): boolean {
  return clipboard?.contents.kind === "borrowed";
}

export function ownedStructureOf(
  clipboard: Clipboard | undefined,
): StructureHandle | undefined {
  return clipboard?.contents.kind === "structure"
    ? clipboard.contents.handle
    : undefined;
}

export type PasteTarget = {
  front?: Facing;
  anchor: Cell;
  corner?: Cell;
  box: CellBox;
  turn: QuarterTurn;
};

export function targetAt(
  clipboard: Clipboard,
  box: CellBox,
  turn: QuarterTurn,
): PasteTarget {
  const corner = markerCell(clipboard.placement, box, turn);
  return {
    ...(corner ? { corner } : { front: worldFront(frontOf(clipboard), turn) }),
    turn,
    box,
    anchor: box.min,
  };
}

export function pasteTarget(
  clipboard: Clipboard,
  spot: PasteSpot,
  turn: QuarterTurn,
): PasteTarget {
  const size = rotatedSize(clipboard.size, turn);
  const box = aimedBox(clipboard.placement, size, spot, turn);
  return targetAt(clipboard, box, turn);
}

export function frontOf(clipboard: Clipboard): Facing {
  return oppositeFacing(clipboard.facing);
}
export function liftOf(clipboard: Clipboard): number {
  return clipboard.placement.kind === "front" ? clipboard.placement.lift : 0;
}
