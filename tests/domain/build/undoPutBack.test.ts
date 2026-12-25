import * as fc from "fast-check";
import { expect, it } from "vitest";
import { AIR } from "../../../src/domain/build/blockState";
import { boxOf, cellBox } from "../../../src/domain/build/box";
import {
  EMPTY_HISTORY,
  takeLast,
  type UndoEntry,
  withEntry,
  withPutBack,
} from "../../../src/domain/build/history/history";
import { BuildSession, isEditRefusal } from "../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";

const dimensionId = asDimensionId("minecraft:overworld");
const cell = fc
  .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
  .map(cellOf);
const entry: fc.Arbitrary<UndoEntry> = fc.oneof(
  cell.map((cell) => ({
    kind: "cells" as const,
    record: { dimensionId, changes: [{ cell, before: AIR, after: AIR }] },
  })),
  fc.tuple(cell, fc.string({ minLength: 1 })).map(([cell, name]) => ({
    kind: "snapshot" as const,
    snapshot: {
      dimensionId,
      box: cellBox(cell, cell),
      handle: structureHandle(name),
    },
  })),
);

it("when takeUndo returns an entry, beginEdit returns undefined", async () => {
  await fc.assert(
    fc.property(
      fc.array(entry, { minLength: 1, maxLength: BUILD_SPEC.undoDepth }),
      (entries) => {
        for (const history of [[], entries]) {
          for (const editing of [false, true]) {
            const session = new BuildSession(asPlayerId("alex"));
            for (const item of history) session.putBackUndo(item);
            if (editing) session.beginEdit();

            const taken = session.takeUndo();
            if (editing) expect(taken).toBe("busy");
            else if (history.length === 0) expect(taken).toBe("nothingToUndo");
            else {
              expect(taken).toBe(history.at(-1));
              expect(session.beginEdit()).toBeUndefined();
            }
          }
        }
      },
    ),
  );
});

it("take then put back restores every entry in order without trimming or replacing snapshots", async () => {
  await fc.assert(
    fc.property(fc.array(entry, { minLength: 1, maxLength: 40 }), (entries) => {
      const history = entries.reduce(
        (history, entry) =>
          withEntry(history, entry, BUILD_SPEC.undoDepth).history,
        EMPTY_HISTORY,
      );
      const { entry, rest } = takeLast(history);
      if (!entry) throw new Error("Missing entry");
      expect(withPutBack(rest, entry)).toEqual(history);
      expect(history.entries).toEqual(entries.slice(-BUILD_SPEC.undoDepth));
      const session = new BuildSession(asPlayerId("alex"));
      for (const entry of history.entries) session.putBackUndo(entry);
      const taken = session.takeUndo();
      if (isEditRefusal(taken)) throw new Error(taken);
      session.putBackUndo(taken);
      for (const entry of [...history.entries].reverse())
        expect(session.takeUndo()).toBe(entry);
      expect(session.takeUndo()).toBe("nothingToUndo");
    }),
  );
});

it("retains optional pre-edit selections on the newest entries after eviction", async () => {
  const selectionChange = fc.option(
    fc.tuple(cell, cell, cell, cell).map(([a, b, c, d]) => ({
      before: boxOf(a, b),
      beforeTaps: { from: a, to: b },
      after: boxOf(c, d),
    })),
    { nil: undefined },
  );
  const historyEntry = fc
    .tuple(entry, selectionChange)
    .map(([item, selection]): UndoEntry => {
      if (!selection) return item;
      return item.kind === "cells"
        ? { kind: "cells", record: { ...item.record, selection } }
        : { kind: "snapshot", snapshot: { ...item.snapshot, selection } };
    });
  const depth = BUILD_SPEC.undoDepth;
  await fc.assert(
    fc.property(
      fc.array(historyEntry, { minLength: depth + 1, maxLength: depth * 2 }),
      (entries) => {
        let history = entries.reduce(
          (h, item) => withEntry(h, item, depth).history,
          EMPTY_HISTORY,
        );
        for (const expected of entries.slice(-depth).reverse()) {
          const { entry: taken, rest } = takeLast(history);
          expect(taken).toStrictEqual(expected);
          if (!taken) throw new Error("Missing entry");
          expect(takeLast(withPutBack(rest, taken)).entry).toStrictEqual(
            expected,
          );
          history = rest;
        }
        expect(history).toStrictEqual(EMPTY_HISTORY);
      },
    ),
  );
});
