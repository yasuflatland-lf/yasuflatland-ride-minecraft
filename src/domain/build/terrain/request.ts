import type { Cell } from "../../shared/cells";
import type { BlockState } from "../blockState";
import type { CellBox } from "../box";
import type { HeightRange } from "../heightRange";
import type { TerrainOp } from "./area";
import type { ColumnTop } from "./column";

export type TerrainRequest = Readonly<{
  op: TerrainOp;
  area: CellBox;
  range: HeightRange;
  material: BlockState;
  columnTop: (x: number, z: number) => ColumnTop;
  isFillable: (cell: Cell) => boolean;
}>;
