import { cellOf } from "../../shared/cells";
import { sizeOf } from "../box";
import { type EditPlan, SCAN_STEP, WAIT_STEP } from "../edit/change";
import { fillMarkCount } from "./area";
import { CellMarks } from "./marks";
import { PendingByChunk } from "./pending";
import type { TerrainRequest } from "./request";

export function planFillBelow(request: TerrainRequest) {
  const { area, range, material, readCell } = request;
  const pending = new PendingByChunk<number>();
  let probing = 0;

  function* steps(): EditPlan {
    const { x: width, z: depth } = sizeOf(area);
    const bottomY = range.minY;
    const layers = area.max.y - bottomY + 1;
    if (layers <= 0) return;
    const plane = width * depth;
    // Scan marks survive writes, so filling cannot disconnect the remaining search.
    const visited = new CellMarks(fillMarkCount(area, bottomY));
    // In an open 997 x 997 x 135 prism a single LIFO stack peaked at 67.9
    // million indices. Draining the highest layer first peaked at 994,009.
    const stacks = Array.from({ length: layers }, (): number[] => []);
    let highest = -1;
    const push = (index: number) => {
      const layer = Math.floor(index / plane);
      stacks[layer]?.push(index);
      highest = Math.max(highest, layer);
    };
    const enqueue = (index: number) => {
      if (visited.mark(index)) push(index);
    };
    const cellAt = (index: number) =>
      cellOf({
        x: area.min.x + (index % width),
        y: bottomY + Math.floor(index / plane),
        z: area.min.z + (Math.floor(index / width) % depth),
      });

    for (let i = 0; i < plane; i++) enqueue((layers - 1) * plane + i);
    while (true) {
      while (highest >= 0) {
        const index = stacks[highest]?.pop();
        if (index === undefined) {
          highest--;
          continue;
        }
        const cell = cellAt(index);
        // Read on resume so a scan that exhausts the tick cannot leave a stale write.
        yield SCAN_STEP;
        const read = readCell(cell);
        if (read === "barrier") continue;
        if (read === "unreadable") {
          pending.add(cell.x, cell.z, index);
          continue;
        }
        const reply = yield { cell, after: material };
        if (reply === "unreadable") {
          pending.add(cell.x, cell.z, index);
          continue;
        }
        if (cell.x > area.min.x) enqueue(index - 1);
        if (cell.x < area.max.x) enqueue(index + 1);
        if (cell.z > area.min.z) enqueue(index - width);
        if (cell.z < area.max.z) enqueue(index + width);
        if (cell.y > bottomY) enqueue(index - plane);
        if (cell.y < area.max.y) enqueue(index + plane);
      }
      if (pending.chunkCount === 0) return;
      probing = pending.chunkCount;
      for (const group of pending.takeAll()) {
        yield SCAN_STEP;
        probing--;
        if (readCell(cellAt(group.items[0] as number)) === "unreadable") {
          pending.restore(group);
          continue;
        }
        for (const index of group.items) push(index);
      }
      if (highest < 0) yield WAIT_STEP;
    }
  }

  return {
    steps: steps(),
    pendingChunks: () => pending.chunkCount + probing,
  } as const;
}
