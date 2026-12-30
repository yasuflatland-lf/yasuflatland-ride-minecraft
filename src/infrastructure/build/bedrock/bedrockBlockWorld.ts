import {
  BlockPermutation,
  type Dimension,
  type Entity,
  system,
  world,
} from "@minecraft/server";
import type { BuildBlockWorld } from "../../../application/build/ports/blocks";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import { AIR, type BlockState } from "../../../domain/build/blockState";
import {
  type CellFacts,
  mayEditCell,
  mayRestoreCell,
} from "../../../domain/build/edit/cellProtection";
import type { HeightRange } from "../../../domain/build/heightRange";
import type { ColumnTop } from "../../../domain/build/terrain/column";
import type { Cell } from "../../../domain/shared/cells";
import type { DimensionId } from "../../../domain/shared/ids";
import { DropSweep } from "../../shared/engine/dropSweep";
import { LAID_BLOCK_TAG } from "../../shared/identifiers";
import { stateOfPermutation } from "./blockStates";

export function blockHeightRange(dimension: Dimension): HeightRange {
  const { min, max } = dimension.heightRange;
  return { minY: min, maxY: max - 1 };
}

export class BedrockBlockWorld implements BuildBlockWorld {
  private readonly drops = new DropSweep(() => system.currentTick);

  constructor(private readonly deps: { isProtected: SpaceCheck }) {}

  heightRange(dimensionId: DimensionId): HeightRange {
    return blockHeightRange(world.getDimension(dimensionId));
  }

  columnTop(dimensionId: DimensionId, x: number, z: number): ColumnTop {
    try {
      const dimension = world.getDimension(dimensionId);
      const { maxY } = blockHeightRange(dimension);
      // Rule B keeps fluids and other blocks the engine's top query skips (ADR 0276).
      return dimension.getBlock({ x, y: maxY, z }) === undefined
        ? { kind: "unreadable" }
        : { kind: "top", y: maxY };
    } catch {
      return { kind: "unreadable" };
    }
  }

  isAir(dimensionId: DimensionId, cell: Cell): boolean {
    try {
      return world.getDimension(dimensionId).getBlock(cell)?.isAir === true;
    } catch {
      return false;
    }
  }

  stateAt(dimensionId: DimensionId, cell: Cell): BlockState | undefined {
    try {
      const permutation = world
        .getDimension(dimensionId)
        .getBlock(cell)?.permutation;
      return permutation ? stateOfPermutation(permutation) : undefined;
    } catch {
      return undefined;
    }
  }

  erase(dimensionId: DimensionId, cell: Cell): boolean {
    if (!this.setState(dimensionId, cell, AIR)) return false;
    this.drops.record(dimensionId, cell, {
      x: cell.x + 1,
      y: cell.y + 1,
      z: cell.z + 1,
    });
    return true;
  }

  sweepDrop(entity: Entity): boolean {
    return this.drops.sweep(entity);
  }

  setState(dimensionId: DimensionId, cell: Cell, state: BlockState): boolean {
    try {
      const block = world.getDimension(dimensionId).getBlock(cell);
      if (!block) return false;
      block.setPermutation(
        BlockPermutation.resolve(state.typeId, state.states),
      );
      return true;
    } catch {
      return false;
    }
  }

  mayRestore(dimensionId: DimensionId, cell: Cell): boolean {
    return mayRestoreCell({
      claimed: this.deps.isProtected(dimensionId, cell),
    });
  }

  mayEdit(dimensionId: DimensionId, cell: Cell): boolean {
    const claimed = this.deps.isProtected(dimensionId, cell);
    const block = claimed ? undefined : this.readBlockFacts(dimensionId, cell);
    return mayEditCell({ claimed, block });
  }

  private readBlockFacts(
    dimensionId: DimensionId,
    cell: Cell,
  ): CellFacts["block"] {
    try {
      const block = world.getDimension(dimensionId).getBlock(cell);
      return block && { laid: block.hasTag(LAID_BLOCK_TAG) };
    } catch {
      return undefined;
    }
  }
}
