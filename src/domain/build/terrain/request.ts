import type { Cell } from "../../shared/cells";
import type { BlockState } from "../blockState";
import type { CellBox } from "../box";
import type { HeightRange } from "../heightRange";
import type { TerrainOp } from "./area";

export type TerrainRequest = Readonly<{
  op: TerrainOp;
  area: CellBox;
  range: HeightRange;
  material: BlockState;
  isFillable: (cell: Cell) => boolean;
}>;
