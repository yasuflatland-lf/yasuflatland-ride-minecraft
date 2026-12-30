import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { blockStateOf } from "../../../../src/domain/build/blockState";
import { eraseChange } from "../../../../src/domain/build/edit/change";
import {
  decideWrite,
  keepsUndoEntry,
  tallyWrite,
} from "../../../../src/domain/build/edit/decideWrite";
import { BUILD_KEPT_BLOCKS } from "../../../../src/domain/build/edit/guard";
import { cellOf } from "../../../../src/domain/shared/cells";
import { PLACE_KEPT_BLOCKS } from "../../../../src/domain/shared/keptBlocks";

it("erases every kept type only when the cell permits edits", async () => {
  const types = [...PLACE_KEPT_BLOCKS, ...BUILD_KEPT_BLOCKS];
  const erase = eraseChange(cellOf({ x: 0, y: 64, z: 0 }));
  const ordinary = { cell: erase.cell, after: erase.after };
  await fc.assert(
    fc.property(fc.constantFrom(...types), (type) => {
      const before = blockStateOf(type);
      expect(decideWrite(before, erase, () => true)).toBe("write");
      expect(decideWrite(before, erase, () => false)).toBe("skip");
      expect(decideWrite(before, ordinary, () => true)).toBe("skip");
    }),
    {
      numRuns: types.length,
      examples: types.map((type): [string] => [type]),
    },
  );
});

it("keeps Undo only with zero changes and unreadable cells", async () => {
  const count = fc.oneof(fc.constant(0), fc.integer({ min: 1 }));
  await fc.assert(
    fc.property(count, count, (changed, unreadable) => {
      expect(keepsUndoEntry({ changed, unreadable })).toBe(
        changed === 0 && unreadable > 0,
      );
    }),
  );
});

it("decides writes before querying world protection", async () => {
  await fc.assert(
    fc.property(fc.integer(), fc.boolean(), (direction, allowed) => {
      const cell = cellOf({ x: direction, y: 64, z: 0 });
      const before = blockStateOf("minecraft:oak_stairs", {
        direction,
        "minecraft:corner": "straight",
      });
      const differentCorner = blockStateOf(before.typeId, {
        direction,
        "minecraft:corner": "inner_left",
      });
      const differentDirection = blockStateOf(before.typeId, {
        ...before.states,
        direction: direction + 1,
      });
      const differentType = blockStateOf(
        "minecraft:brick_stairs",
        before.states,
      );
      const kept = blockStateOf("minecraft:standing_sign");
      const guardedDecision = allowed ? "write" : "skip";

      const cases = [
        {
          current: undefined,
          after: before,
          expected: undefined,
          decision: "unreadable",
          checks: 0,
        },
        {
          current: undefined,
          after: before,
          expected: before,
          decision: "unreadable",
          checks: 0,
        },
        {
          current: before,
          after: before,
          expected: undefined,
          decision: "unchanged",
          checks: 0,
        },
        {
          current: before,
          after: before,
          expected: differentDirection,
          decision: "unchanged",
          checks: 0,
        },
        {
          current: before,
          after: differentCorner,
          expected: differentDirection,
          decision: "conflict",
          checks: 0,
        },
        {
          current: before,
          after: differentDirection,
          expected: differentType,
          decision: "conflict",
          checks: 0,
        },
        {
          current: kept,
          after: before,
          expected: differentType,
          decision: "conflict",
          checks: 0,
        },
        {
          current: kept,
          after: kept,
          expected: kept,
          decision: "unchanged",
          checks: 0,
        },
        {
          current: kept,
          after: before,
          expected: kept,
          decision: "skip",
          checks: 0,
        },
        {
          current: before,
          after: kept,
          expected: undefined,
          decision: guardedDecision,
          checks: 1,
        },
        {
          current: before,
          after: differentCorner,
          expected: differentCorner,
          decision: guardedDecision,
          checks: 1,
        },
        {
          current: before,
          after: differentDirection,
          expected: before,
          decision: guardedDecision,
          checks: 1,
        },
      ];

      for (const { current, after, expected, decision, checks } of cases) {
        let protectionChecks = 0;
        const result = decideWrite(current, { cell, after, expected }, () => {
          protectionChecks++;
          return allowed;
        });
        expect(result).toBe(decision);
        expect(protectionChecks).toBe(checks);
      }
    }),
  );
});

describe.each([
  { kind: "undoable", skippedOnFailure: 0, recordsWrite: true },
  { kind: "undo", skippedOnFailure: 1, recordsWrite: false },
  { kind: "irreversible", skippedOnFailure: 0, recordsWrite: false },
] as const)("$kind cell edit", ({ kind, skippedOnFailure, recordsWrite }) => {
  it("counts each outcome and records successful undoable writes", async () => {
    await fc.assert(
      fc.property(fc.integer(), fc.integer(), (x, z) => {
        const before = blockStateOf("minecraft:stone");
        const after = blockStateOf("minecraft:dirt");
        const change = { cell: cellOf({ x, y: 64, z }), after };
        expect(tallyWrite(kind, "unreadable", change, undefined)).toEqual({
          changed: 0,
          unreadable: 1,
          skipped: skippedOnFailure,
        });
        expect(tallyWrite(kind, "skip", change, before)).toEqual({
          changed: 0,
          unreadable: 0,
          skipped: skippedOnFailure,
        });
        expect(tallyWrite(kind, "conflict", change, before)).toEqual({
          changed: 0,
          unreadable: 0,
          skipped: 1,
        });
        expect(tallyWrite(kind, "unchanged", change, before)).toEqual({
          changed: 0,
          unreadable: 0,
          skipped: 0,
        });
        expect(tallyWrite(kind, "written", change, before)).toEqual({
          changed: 1,
          unreadable: 0,
          skipped: 0,
          applied: recordsWrite ? { ...change, before } : undefined,
        });
      }),
    );
  });
});
