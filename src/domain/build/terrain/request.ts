import type { Cell } from "../../shared/cells";
import type { BlockState } from "../blockState";
import type { CellBox } from "../box";
import type { HeightRange } from "../heightRange";
import type { TerrainOp } from "./area";
import type { ColumnTop } from "./column";
import type { CellRead } from "./fillable";

export type TerrainRequest = Readonly<{
  op: TerrainOp;
  area: CellBox;
  range: HeightRange;
  material: BlockState;
  columnTop: (x: number, z: number) => ColumnTop;
  readCell: (cell: Cell) => CellRead;
}>;
