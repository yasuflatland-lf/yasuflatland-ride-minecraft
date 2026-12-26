import { type Cell, cellOf } from "../../shared/cells";
import type { BlockState } from "../blockState";
import type { Size } from "../box";
import { worldFront } from "../clipboard/front";
import type { GhostBlock } from "../ghost/block";
import { type GhostLook, ghostLookOf } from "../ghost/look";
import { type GhostShape, ghostShapeOf, isOpaqueCube } from "../ghost/shape";
import { FACINGS, type Facing } from "../rotation/facing";
import { BUILD_SPEC } from "../spec";
import { frontFromDoors, isDoor } from "./doors";

export interface StructureCells {
  readonly size: Size;
  /** Unrotated coordinates relative to the minimum corner. */
  typeAt(cell: Cell): string | undefined;
  stateAt(cell: Cell): BlockState | undefined;
}

const EMPTY = 0;
const OPAQUE = 1;
const OTHER = 2;

type Material = Readonly<{
  typeId: string;
  look: GhostLook;
  opaque: boolean;
  shape: GhostShape;
}>;

function doorSide(
  own: BlockState["states"],
  lower?: BlockState["states"],
  upper?: BlockState["states"],
): Facing {
  const direction =
    lower?.["minecraft:cardinal_direction"] ??
    own["minecraft:cardinal_direction"];
  const cardinal = FACINGS.find((facing) => facing === direction);
  if (!cardinal) return "south";
  const open = lower?.open_bit ?? own.open_bit;
  if (open === false) return worldFront(cardinal, 1);
  // The engine takes the hinge from the upper half.
  const hinge = upper?.door_hinge_bit ?? own.door_hinge_bit;
  if (open !== true || typeof hinge !== "boolean") return "south";
  return hinge ? cardinal : worldFront(cardinal, 2);
}

export class StructureScan {
  private next = 0;
  private remaining = 0;
  private readonly doors: Cell[] = [];
  private readonly occupancy: Uint8Array;
  private readonly materials = new Map<string, Material | undefined>();
  private readonly pending: (Material | undefined)[] = [];
  private blocks: GhostBlock[] | "tooMany" = [];
  private readonly size: Size;

  constructor(
    private readonly cells: StructureCells,
    private readonly options: Readonly<
      | { findFront: true; ghostLimit?: never }
      | { findFront: boolean; ghostLimit: number }
    >,
  ) {
    this.size = cells.size;
    const { x, y, z } = this.size;
    this.occupancy = new Uint8Array(
      options.ghostLimit === undefined ? 0 : x * y * z,
    );
  }

  step(budget: number): boolean {
    const { x, z } = this.size;
    const layer = x * z;
    const total = layer * this.size.y;
    this.remaining = Math.floor(budget);
    while (this.remaining > 0 && !this.finished(total, layer)) {
      this.remaining--;
      const index = this.next++;
      const cell = cellOf({
        x: index % x,
        y: Math.floor(index / layer),
        z: Math.floor(index / x) % z,
      });
      const type = index < total ? this.cells.typeAt(cell) : undefined;
      if (this.options.findFront && type !== undefined && isDoor(type))
        this.doors.push(cell);
      if (this.options.ghostLimit === undefined || this.blocks === "tooMany")
        continue;
      const material = type === undefined ? undefined : this.material(type);
      if (material) this.occupancy[index] = material.opaque ? OPAQUE : OTHER;
      // Keep two layers of types so an upper door can check the type below
      // without reading states from an unrelated block.
      const slot = index % (2 * layer);
      const below = this.pending[(index + layer) % (2 * layer)];
      if (below)
        this.decide(
          index - layer,
          layer,
          below,
          cell,
          this.pending[slot],
          material,
        );
      this.pending[slot] = material;
    }
    return this.finished(total, layer);
  }

  private finished(total: number, layer: number): boolean {
    return this.options.ghostLimit === undefined || this.blocks === "tooMany"
      ? !this.options.findFront || this.next >= total
      : this.next === total + layer;
  }

  private material(typeId: string): Material | undefined {
    if (!this.materials.has(typeId)) {
      const look = ghostLookOf(typeId);
      this.materials.set(
        typeId,
        look && {
          typeId,
          look,
          opaque: isOpaqueCube(typeId),
          shape: ghostShapeOf(typeId, {}),
        },
      );
    }
    return this.materials.get(typeId);
  }

  private stateAt(cell: Cell): BlockState | undefined {
    this.remaining -= BUILD_SPEC.scanStateReadCost;
    return this.cells.stateAt(cell);
  }

  private decide(
    index: number,
    layer: number,
    material: Material,
    above: Cell,
    below: Material | undefined,
    aboveMaterial: Material | undefined,
  ): void {
    const { x, z } = above;
    const width = this.size.x;
    const grid = this.occupancy;
    const west = x > 0 ? grid[index - 1] : EMPTY;
    const east = x + 1 < width ? grid[index + 1] : EMPTY;
    if (
      west === OPAQUE &&
      east === OPAQUE &&
      z > 0 &&
      z + 1 < this.size.z &&
      grid[index - width] === OPAQUE &&
      grid[index + width] === OPAQUE &&
      grid[index - layer] === OPAQUE &&
      grid[index + layer] === OPAQUE
    )
      return;
    if (
      this.blocks === "tooMany" ||
      this.options.ghostLimit === undefined ||
      this.blocks.length >= this.options.ghostLimit
    ) {
      this.blocks = "tooMany";
      return;
    }
    const cell = cellOf({ x, y: above.y - 1, z });
    const { typeId } = material;
    let { look, shape } = material;
    let side: Facing = "south";
    if (shape === "panelMiddle") {
      if (west === EMPTY && east === EMPTY) side = "east";
    } else if (shape === "panelEdge") {
      const own = this.stateAt(cell)?.states ?? {};
      let lower: BlockState["states"] | undefined;
      let upper: BlockState["states"] | undefined;
      if (own.upper_block_bit === true) {
        look = "doorUpper";
        if (below === material) {
          const candidate = this.stateAt(
            cellOf({ x, y: cell.y - 1, z }),
          )?.states;
          if (candidate?.upper_block_bit === false) lower = candidate;
        }
      } else if (aboveMaterial === material) {
        const candidate = this.stateAt(above)?.states;
        if (candidate?.upper_block_bit === true) upper = candidate;
      }
      side = doorSide(own, lower, upper);
    } else if (shape === "bottomHalf" && !typeId.endsWith("carpet")) {
      shape = ghostShapeOf(typeId, this.stateAt(cell)?.states ?? {});
    }
    this.blocks.push({ cell, look, shape, side });
  }

  get remainingBudget(): number {
    return this.remaining;
  }

  get ghosts(): readonly GhostBlock[] | "tooMany" {
    return this.blocks;
  }

  get front(): Facing | undefined {
    return frontFromDoors(this.doors, this.size);
  }
}
