import type { BlockState } from "../../../domain/build/blockState";
import type { HeightRange } from "../../../domain/build/heightRange";
import type { ColumnTop } from "../../../domain/build/terrain/column";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";

export interface BuildBlockWorld {
  heightRange(dimensionId: DimensionId): HeightRange;
  columnTop(dimensionId: DimensionId, x: number, z: number): ColumnTop;
  /** False for unreadable cells. */
  isAir(dimensionId: DimensionId, cell: Cell): boolean;
  /** The block state at `cell`; undefined when unreadable (unloaded, outside the world). */
  stateAt(dimensionId: DimensionId, cell: Cell): BlockState | undefined;
  /** Sets the block without drops; false when the cell is unreadable or the engine refuses. */
  setState(dimensionId: DimensionId, cell: Cell, state: BlockState): boolean;
  /** Sets the cell to air, removes items this causes to drop and reports failures like `setState`. */
  erase(dimensionId: DimensionId, cell: Cell): boolean;
  /** Applies `mayEditCell` from `domain/build/edit/cellProtection.ts`. */
  mayEdit(dimensionId: DimensionId, cell: Cell): boolean;
  /** Applies `mayRestoreCell` from `domain/build/edit/cellProtection.ts` for snapshot Undo. */
  mayRestore(dimensionId: DimensionId, cell: Cell): boolean;
}
