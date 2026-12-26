import type { BlockFace } from "../../shared/blockFace";
import type { Cell } from "../../shared/cells";
import type { DimensionId } from "../../shared/ids";
import type { Facing } from "../rotation/facing";

export type PasteSpot = Readonly<{
  dimensionId: DimensionId;
  cell: Cell;
  face?: BlockFace;
  facing: Facing;
}>;
