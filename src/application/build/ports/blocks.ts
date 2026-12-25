import type { BlockState } from "../../../domain/build/blockState";
import type { HeightRange } from "../../../domain/build/heightRange";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";

export interface BuildBlockWorld {
  heightRange(dimensionId: DimensionId): HeightRange;
  /** False for unreadable cells. */
  isAir(dimensionId: DimensionId, cell: Cell): boolean;
  /** The block state at `cell`; undefined when unreadable (unloaded, outside the world). */
  stateAt(dimensionId: DimensionId, cell: Cell): BlockState | undefined;
  /** Sets the block without drops; false when the cell is unreadable or the engine refuses. */
  setState(dimensionId: DimensionId, cell: Cell, state: BlockState): boolean;
  /** Applies `mayEditCell` from `domain/build/edit/cellProtection.ts`. */
  mayEdit(dimensionId: DimensionId, cell: Cell): boolean;
  /** Applies `mayRestoreCell` from `domain/build/edit/cellProtection.ts` for snapshot Undo. */
  mayRestore(dimensionId: DimensionId, cell: Cell): boolean;
}
