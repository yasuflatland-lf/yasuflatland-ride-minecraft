// Terrain scans also treat protected cells as barriers.
import { type Cell, cellOf } from "../../shared/cells";
import type { BlockState } from "../blockState";
import { type CellBox, sizeOf } from "../box";
import { type PlanStep, SCAN_STEP } from "../edit/change";

/** Scan marks survive writes, so filling cannot disconnect the remaining search. */
export function* planFillBelow(
  area: CellBox,
  material: BlockState,
  isFillable: (cell: Cell) => boolean,
  bottomY: number,
): Iterable<PlanStep> {
  const { x: width, z: depth } = sizeOf(area);
  const layers = area.max.y - bottomY + 1;
  if (layers <= 0) return;
  const plane = width * depth;
  const visited = new Uint8Array(plane * layers);
  const stack: number[] = [];
  const enqueue = (index: number) => {
    if (visited[index]) return;
    visited[index] = 1;
    stack.push(index);
  };
  for (let i = 0; i < plane; i++) enqueue((layers - 1) * plane + i);
  while (stack.length > 0) {
    const index = stack.pop() as number;
    const x = index % width;
    const z = Math.floor(index / width) % depth;
    const y = Math.floor(index / plane);
    const cell = cellOf({
      x: area.min.x + x,
      y: bottomY + y,
      z: area.min.z + z,
    });
    // The scan can exhaust this tick's budget. Read on resume so the job
    // checks the barrier and writes in the same turn.
    yield SCAN_STEP;
    if (!isFillable(cell)) continue;
    yield { cell, after: material };
    if (x > 0) enqueue(index - 1);
    if (x + 1 < width) enqueue(index + 1);
    if (z > 0) enqueue(index - width);
    if (z + 1 < depth) enqueue(index + width);
    if (y > 0) enqueue(index - plane);
    if (y + 1 < layers) enqueue(index + plane);
  }
}
