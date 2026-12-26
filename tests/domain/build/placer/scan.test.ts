import * as fc from "fast-check";
import { expect, it } from "vitest";
import { frontFromDoors } from "../../../../src/domain/build/placer/doors";
import { StructureScan } from "../../../../src/domain/build/placer/scan";
import {
  type Cell,
  cellKey,
  cellOf,
} from "../../../../src/domain/shared/cells";

const side = fc.integer({ min: 1, max: 7 });
const sizes = fc.record({ x: side, y: side, z: side });

it("visits each cell once in Y, Z, X order and respects every slice budget", () => {
  fc.assert(
    fc.property(sizes, fc.integer({ min: 1, max: 50 }), (size, budget) => {
      const expected: Cell[] = [];
      for (let y = 0; y < size.y; y++)
        for (let z = 0; z < size.z; z++)
          for (let x = 0; x < size.x; x++) expected.push(cellOf({ x, y, z }));
      const reads: Cell[] = [];
      const scan = new StructureScan({
        size,
        typeAt(cell) {
          reads.push(cell);
          return undefined;
        },
      });
      expect(scan.step(0)).toBe(false);
      expect(reads).toHaveLength(0);
      for (let start = 0; start < expected.length; start += budget) {
        const done = scan.step(budget);
        expect(reads).toHaveLength(Math.min(start + budget, expected.length));
        expect(done).toBe(start + budget >= expected.length);
      }
      expect(scan.step(budget)).toBe(true);
      expect(reads).toEqual(expected);
      expect(scan.front).toBeUndefined();
    }),
  );
});

it("finds the same front for every budget", () => {
  const size = { x: 9, y: 6, z: 7 };
  const cell = fc
    .record({
      x: fc.integer({ min: 0, max: size.x - 1 }),
      y: fc.integer({ min: 0, max: size.y - 1 }),
      z: fc.integer({ min: 0, max: size.z - 1 }),
    })
    .map(cellOf);
  const total = size.x * size.y * size.z;
  fc.assert(
    fc.property(
      fc.uniqueArray(cell, { selector: cellKey }),
      fc.integer({ min: 1, max: total }),
      (doors, budget) => {
        const keys = new Set(doors.map(cellKey));
        const scan = new StructureScan({
          size,
          typeAt: (at) =>
            keys.has(cellKey(at)) ? "minecraft:wooden_door" : "minecraft:air",
        });
        for (let start = 0; start < total; start += budget) scan.step(budget);
        expect(scan.front).toBe(frontFromDoors(doors, size));
      },
    ),
  );
});
