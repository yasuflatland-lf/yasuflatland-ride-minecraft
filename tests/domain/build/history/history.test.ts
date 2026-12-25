import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AIR } from "../../../../src/domain/build/blockState";
import { cellBox } from "../../../../src/domain/build/box";
import type { EditRecord } from "../../../../src/domain/build/edit/change";
import { cornerTaps } from "../../../../src/domain/build/flow/taps";
import {
  EMPTY_HISTORY,
  takeLast,
  type UndoEntry,
  type UndoHistory,
  withEntry,
} from "../../../../src/domain/build/history/history";
import type { StructureHandle } from "../../../../src/domain/build/structure/handle";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { stone } from "../../../support/buildValues";

const dim = asDimensionId("minecraft:overworld");

const recordAt = (x: number): EditRecord => ({
  dimensionId: dim,
  changes: [{ cell: cellOf({ x, y: 0, z: 0 }), before: AIR, after: stone }],
});
const recordArb = fc.integer({ min: 1, max: 50 }).map(recordAt);
const cells = (record: EditRecord): UndoEntry => ({ kind: "cells", record });
const handleOf = (n: number) => `h${n}` as StructureHandle;
const snapshotAt = (n: number): UndoEntry => ({
  kind: "snapshot",
  snapshot: {
    dimensionId: dim,
    box: cellBox(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 1, y: 1, z: 1 })),
    handle: handleOf(n),
  },
});
describe("undo history", () => {
  it("never exceeds depth and keeps the newest records in order", async () => {
    await fc.assert(
      fc.property(
        fc.array(recordArb, { maxLength: 40 }),
        fc.integer({ min: 1, max: 12 }),
        (records, depth) => {
          const h = records.reduce<UndoHistory>(
            (acc, r) => withEntry(acc, cells(r), depth).history,
            EMPTY_HISTORY,
          );
          expect(h.entries.length).toBeLessThanOrEqual(depth);
          expect(h.entries).toEqual(records.slice(-depth).map(cells));
        },
      ),
    );
  });

  it("takeLast returns the record just added", async () => {
    await fc.assert(
      fc.property(fc.array(recordArb, { maxLength: 5 }), recordArb, (rs, r) => {
        const h = rs.reduce<UndoHistory>(
          (acc, x) => withEntry(acc, cells(x), 10).history,
          EMPTY_HISTORY,
        );
        const taken = takeLast(withEntry(h, cells(r), 10).history);
        expect(taken.entry).toEqual(cells(r));
        expect(taken.rest).toEqual(h);
      }),
    );
  });

  it("does not add an empty record", () => {
    const before = cellBox(
      cellOf({ x: 0, y: 0, z: 0 }),
      cellOf({ x: 1, y: 0, z: 1 }),
    );
    const empty: EditRecord = {
      dimensionId: dim,
      changes: [],
      selection: { before, beforeTaps: cornerTaps(before), after: before },
    };
    expect(withEntry(EMPTY_HISTORY, cells(empty), 10).history).toBe(
      EMPTY_HISTORY,
    );
  });

  const stepsArb = fc.array(fc.boolean(), { maxLength: 40 }).map((kinds) =>
    kinds.map((snapshot, index) => ({
      entry: snapshot ? snapshotAt(index) : cells(recordAt(index)),
    })),
  );

  it("caps mixed history, reports every evicted snapshot once and takes newest first", async () => {
    await fc.assert(
      fc.property(stepsArb, fc.integer({ min: 0, max: 12 }), (steps, depth) => {
        let history = EMPTY_HISTORY;
        const dropped: StructureHandle[] = [];
        const pushed: UndoEntry[] = [];
        for (const { entry } of steps) {
          pushed.push(entry);
          const result = withEntry(history, entry, depth);
          history = result.history;
          dropped.push(...result.dropped);
          expect(history.entries).toEqual(
            pushed.slice(pushed.length - Math.min(pushed.length, depth)),
          );
          const evicted = pushed.slice(0, Math.max(0, pushed.length - depth));
          expect(dropped).toEqual(
            evicted.flatMap((e) =>
              e.kind === "snapshot" ? [e.snapshot.handle] : [],
            ),
          );
          expect(new Set(dropped).size).toBe(dropped.length);
          for (const e of history.entries)
            if (e.kind === "snapshot")
              expect(dropped).not.toContain(e.snapshot.handle);
        }
        const expected = [...history.entries].reverse();
        for (const entry of expected) {
          const result = takeLast(history);
          expect(result.entry).toBe(entry);
          history = result.rest;
        }
        expect(takeLast(history).entry).toBeUndefined();
      }),
    );
  });
});
