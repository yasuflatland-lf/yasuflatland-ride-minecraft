import type { Cell } from "../../shared/cells";
import type { Facing } from "../rotation/facing";
import type { GhostLook } from "./look";
import type { GhostShape } from "./shape";

export type GhostBlock = Readonly<{
  cell: Cell;
  look: GhostLook;
  shape: GhostShape;
  /** Edge for panelEdge, facing for panelMiddle, south for other shapes. */
  side: Facing;
}>;
