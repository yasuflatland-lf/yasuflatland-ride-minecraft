import { type Cell, cellOf } from "../../shared/cells";
import type { Size } from "../box";
import { worldFront } from "../clipboard/centered";
import type { Facing } from "../rotation/facing";
import type { QuarterTurn } from "../rotation/quarterTurn";
import type { GhostLook } from "./look";
import type { GhostShape } from "./shape";

export type GhostBlock = Readonly<{
  cell: Cell;
  look: GhostLook;
  shape: GhostShape;
  /** Edge for panelEdge, facing for panelMiddle, south for other shapes. */
  side: Facing;
}>;

export function placedGhosts(
  blocks: readonly GhostBlock[],
  size: Size,
  turn: QuarterTurn,
  min: Cell,
): GhostBlock[] {
  return blocks.map((block) => {
    let { x, z } = block.cell;
    for (let i = 0; i < turn; i++)
      [x, z] = [(i % 2 === 0 ? size.z : size.x) - 1 - z, x];
    const cell = cellOf({
      x: min.x + x,
      y: min.y + block.cell.y,
      z: min.z + z,
    });
    return { ...block, cell, side: worldFront(block.side, turn) };
  });
}
