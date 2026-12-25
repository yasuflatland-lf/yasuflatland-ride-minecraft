import { BlockPermutation } from "@minecraft/server";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import {
  type Cell,
  cellKey,
  cellOf,
  parseCell,
} from "../../../domain/shared/cells";
import { asDimensionId, type DimensionId } from "../../../domain/shared/ids";
import type { LaidCell } from "../../../domain/shared/laidCells";
import { ticks } from "../../../domain/shared/ticks";
import { NAMESPACE } from "../identifiers";
import { type CellCodec, type CellHolder, CellLayer } from "./laidCells";

type SingleBlock = Readonly<Record<string, never>>;

function singleBlockCodec(
  property: string,
  blockId: string,
): CellCodec<SingleBlock> {
  return {
    property,
    intoAirOnly: true,
    upgrade(saved) {
      const cell = parseCell(saved);
      return cell && { ...cell, block: {} };
    },
    isCell: (value): value is LaidCell<SingleBlock> => value !== undefined,
    encode: cellOf,
    same: () => true,
    blockIdOf: () => blockId,
    permutationOf: () => BlockPermutation.resolve(blockId),
  };
}

export class SingleBlockLayer<Owner extends string> {
  private readonly layer: CellLayer<Owner, SingleBlock>;

  constructor(
    blockId: string,
    property: string,
    private readonly isVehicleSpace: SpaceCheck,
    private readonly label: string,
  ) {
    this.layer = new CellLayer(singleBlockCodec(property, blockId), ticks(1));
  }

  /** Feature pose reads can share the lay operation's warning budget. */
  warning(operation: "lay" | "clear"): (error: unknown) => void {
    let warned = false;
    return (error) => {
      if (!warned)
        console.warn(
          `[${NAMESPACE}] ${this.label} ${operation} failed: ${error}`,
        );
      warned = true;
    };
  }

  remember(owner: Owner, holder: CellHolder): void {
    this.layer.restore(owner, holder);
  }

  forget(owner: Owner): void {
    this.layer.forget(owner);
  }

  heldCells(owner: Owner, holder: CellHolder): readonly Cell[] {
    return this.layer.held(owner, holder).map(cellOf);
  }

  ownerOf(
    dimensionId: DimensionId,
    cell: Cell,
    typeId: string,
  ): Owner | undefined {
    return this.layer.laidBlockOwner(dimensionId, cell, typeId);
  }

  lay(
    owner: Owner,
    holder: CellHolder,
    wanted: readonly Cell[],
    warn = this.warning("lay"),
  ): void {
    try {
      const dimensionId = asDimensionId(holder.dimension.id);
      const held = this.layer.heldKeys(owner, holder);
      const cells = wanted.filter(
        (cell) =>
          held.has(cellKey(cell)) || !this.isVehicleSpace(dimensionId, cell),
      );
      this.layer.lay(
        owner,
        holder,
        cells.map((cell) => ({ ...cell, block: {} })),
      );
    } catch (error) {
      warn(error);
    }
  }

  clear(owner: Owner, holder?: CellHolder): readonly Cell[] {
    return this.layer.clear(owner, holder, this.warning("clear")).map(cellOf);
  }
}
