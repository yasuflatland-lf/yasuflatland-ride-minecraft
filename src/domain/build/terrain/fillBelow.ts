import { type Cell, cellOf } from "../../shared/cells";
import { sizeOf } from "../box";
import {
  type EditPlan,
  type PlanStep,
  SCAN_STEP,
  type StepReply,
  WAIT_STEP,
} from "../edit/change";
import { fillMarkCount } from "./area";
import type { CellRead } from "./fillable";
import { CellMarks } from "./marks";
import { PendingByChunk } from "./pending";
import type { TerrainRequest } from "./request";

const CHUNK_SIZE = 16;

function chunkStart(coordinate: number) {
  return Math.floor(coordinate / CHUNK_SIZE) * CHUNK_SIZE;
}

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

    const topStart = (layers - 1) * plane;
    const topIndex = (x: number, z: number) =>
      topStart + (z - area.min.z) * width + x - area.min.x;

    function* visit(
      index: number,
      cell: Cell,
    ): Generator<PlanStep, CellRead, StepReply> {
      // Read on resume so a scan that exhausts the tick cannot leave a stale write.
      yield SCAN_STEP;
      const read = readCell(cell);
      if (read === "barrier") return read;
      if (read === "open") {
        const reply = yield { cell, after: material };
        if (reply !== "unreadable") return "open";
      }
      pending.add(cell.x, cell.z, index);
      return "unreadable";
    }

    // A stopped tile needs only one resume index per chunk, even if every
    // remaining top cell is unloaded.
    function* seedTile(start: number): EditPlan {
      const first = cellAt(start);
      const minX = Math.max(area.min.x, chunkStart(first.x));
      const minZ = Math.max(area.min.z, chunkStart(first.z));
      const maxX = Math.min(area.max.x, chunkStart(first.x) + CHUNK_SIZE - 1);
      for (let z = first.z; z >= minZ; z--) {
        for (let x = z === first.z ? first.x : maxX; x >= minX; x--) {
          const index = topIndex(x, z);
          const result = yield* visit(index, cellAt(index));
          if (result === "unreadable") return;
          if (result === "open" && layers > 1) enqueue(index - plane);
        }
      }
    }

    for (let z = area.max.z; z >= area.min.z; z = chunkStart(z) - 1) {
      for (let x = area.max.x; x >= area.min.x; x = chunkStart(x) - 1) {
        yield* seedTile(topIndex(x, z));
      }
    }
    while (true) {
      while (highest >= 0) {
        const index = stacks[highest]?.pop();
        if (index === undefined) {
          // A drained array can retain its full capacity for the rest of the job.
          stacks[highest] = [];
          highest--;
          continue;
        }
        if (index >= topStart) {
          yield* seedTile(index);
          continue;
        }
        const cell = cellAt(index);
        if ((yield* visit(index, cell)) !== "open") continue;
        if (cell.x > area.min.x) enqueue(index - 1);
        if (cell.x < area.max.x) enqueue(index + 1);
        if (cell.z > area.min.z) enqueue(index - width);
        if (cell.z < area.max.z) enqueue(index + width);
        if (cell.y > bottomY) enqueue(index - plane);
        if (index + plane < topStart) enqueue(index + plane);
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
