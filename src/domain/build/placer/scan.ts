import { type Cell, cellOf } from "../../shared/cells";
import type { Size } from "../box";
import type { Facing } from "../rotation/facing";
import { frontFromDoors, isDoor } from "./doors";

export interface StructureCells {
  readonly size: Size;
  /** Unrotated coordinates relative to the minimum corner. */
  typeAt(cell: Cell): string | undefined;
}

export class StructureScan {
  private next = 0;
  private readonly doors: Cell[] = [];

  constructor(private readonly cells: StructureCells) {}

  step(budget: number): boolean {
    const { x, y, z } = this.cells.size;
    const layer = x * z;
    const total = layer * y;
    const end = Math.min(total, this.next + Math.floor(budget));
    while (this.next < end) {
      const index = this.next++;
      const cell = cellOf({
        x: index % x,
        y: Math.floor(index / layer),
        z: Math.floor(index / x) % z,
      });
      const type = this.cells.typeAt(cell);
      if (type !== undefined && isDoor(type)) this.doors.push(cell);
    }
    return this.next === total;
  }

  get front(): Facing | undefined {
    return frontFromDoors(this.doors, this.cells.size);
  }
}
