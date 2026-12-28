import { cellOf } from "../../shared/cells";
import { AIR } from "../blockState";
import { type EditPlan, SCAN_STEP, WAIT_STEP } from "../edit/change";
import { PendingByChunk } from "./pending";
import type { TerrainRequest } from "./request";

type Column = Readonly<{ x: number; z: number; fromY: number }>;

export function planRemoveAbove(request: TerrainRequest) {
  const { area, range, columnTop } = request;
  const floor = area.min.y;
  const pending = new PendingByChunk<Column>();
  let unfinishedChunks: number | undefined;

  function* clear(column: Column): EditPlan {
    const { x, z, fromY } = column;
    yield SCAN_STEP;
    const top = columnTop(x, z);
    if (top.kind === "unreadable") {
      pending.add(x, z, column);
      return;
    }
    if (top.kind === "empty") return;
    for (let y = Math.min(top.y, fromY); y > floor; y--) {
      const reply = yield { cell: cellOf({ x, y, z }), after: AIR };
      if (reply === "unreadable") {
        pending.add(x, z, { x, z, fromY: y });
        return;
      }
    }
  }

  function* steps(): EditPlan {
    if (floor >= range.maxY) return;
    for (let x = area.min.x; x <= area.max.x; x++) {
      for (let z = area.min.z; z <= area.max.z; z++) {
        yield* clear({ x, z, fromY: range.maxY });
      }
    }
    while (pending.chunkCount > 0) {
      unfinishedChunks = pending.chunkCount;
      for (const { x, z, items } of pending.takeAll()) {
        yield SCAN_STEP;
        if (columnTop(x, z).kind === "unreadable") {
          for (const item of items) pending.add(item.x, item.z, item);
          continue;
        }
        // Each group owns one distinct chunk. Any requeued column keeps it pending.
        const before = pending.chunkCount;
        for (const item of items) yield* clear(item);
        if (pending.chunkCount === before) unfinishedChunks--;
      }
      if (pending.chunkCount > 0) yield WAIT_STEP;
    }
  }

  return {
    steps: steps(),
    pendingChunks: () => unfinishedChunks ?? pending.chunkCount,
  } as const;
}
