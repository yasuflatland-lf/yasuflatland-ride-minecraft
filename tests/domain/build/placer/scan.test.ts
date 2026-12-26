import * as fc from "fast-check";
import { expect, it } from "vitest";
import { ghostLookOf } from "../../../../src/domain/build/ghost/look";
import {
  ghostShapeOf,
  isOpaqueCube,
} from "../../../../src/domain/build/ghost/shape";
import { frontFromDoors } from "../../../../src/domain/build/placer/doors";
import { StructureScan } from "../../../../src/domain/build/placer/scan";
import { BUILD_SPEC } from "../../../../src/domain/build/spec";
import {
  type Cell,
  cellKey,
  cellOf,
} from "../../../../src/domain/shared/cells";

const { scanStateReadCost } = BUILD_SPEC;
const options = { findFront: true, ghostLimit: BUILD_SPEC.ghostLimit };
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
      const scan = new StructureScan(
        {
          stateAt: () => undefined,
          size,
          typeAt(cell) {
            reads.push(cell);
            return undefined;
          },
        },
        options,
      );
      expect(scan.step(0)).toBe(false);
      expect(reads).toHaveLength(0);
      for (
        let start = 0;
        start < expected.length + size.x * size.z;
        start += budget
      ) {
        const done = scan.step(budget);
        expect(reads).toHaveLength(Math.min(start + budget, expected.length));
        expect(done).toBe(start + budget >= expected.length + size.x * size.z);
      }
      expect(scan.step(budget)).toBe(true);
      expect(reads).toEqual(expected);
      expect(scan.front).toBeUndefined();
    }),
  );
});

it("bounds type and state reads per step without changing ghosts or front", () => {
  const columns = fc.shuffledSubarray(
    ["wooden_door", "oak_slab", "trapdoor", "stone"],
    { minLength: 4 },
  );
  return fc.assert(
    fc.property(
      columns,
      side,
      fc.integer({ min: 1, max: 24 }),
      (names, pairs, budget) => {
        const size = { x: names.length, y: 2 * pairs, z: 1 };
        const type = ({ x }: Cell) => `minecraft:${names[x]}`;
        let cost = 0;
        const cells = {
          size,
          typeAt(cell: Cell) {
            cost++;
            return type(cell);
          },
          stateAt(cell: Cell) {
            cost += scanStateReadCost;
            return {
              typeId: type(cell),
              states: {
                upper_block_bit: cell.y % 2 === 1,
                upside_down_bit: true,
              },
            };
          },
        };
        const full = new StructureScan(cells, options);
        expect(full.step(Infinity)).toBe(true);
        const scan = new StructureScan(cells, options);
        let done = false;
        for (let left = size.x * (size.y + 1); left > 0 && !done; left--) {
          cost = 0;
          done = scan.step(budget);
          expect(cost).toBeLessThanOrEqual(budget + 2 * scanStateReadCost);
        }
        expect(done).toBe(true);
        expect(scan.ghosts).toEqual(full.ghosts);
        expect(scan.front).toBe(full.front);
      },
    ),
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
        const scan = new StructureScan(
          {
            stateAt: () => undefined,
            size,
            typeAt: (at) =>
              keys.has(cellKey(at)) ? "minecraft:wooden_door" : "minecraft:air",
          },
          options,
        );
        for (let left = total + size.x * size.z; !scan.step(budget); left--)
          expect(left).toBeGreaterThan(1);
        expect(scan.front).toBe(frontFromDoors(doors, size));
      },
    ),
  );
});

it.each([
  ["stone", "stone", 26],
  ["stone", "glass", 27],
  ["air", "air", 0],
] as const)(
  "scans a 3 x 3 x 3 %s cube with a %s face center and shows %i blocks",
  (base, face, count) => {
    const scan = new StructureScan(
      {
        size: { x: 3, y: 3, z: 3 },
        typeAt: ({ x, y, z }) =>
          `minecraft:${x === 1 && y === 1 && z === 0 ? face : base}`,
        stateAt: () => {
          throw new Error("unexpected state read");
        },
      },
      options,
    );
    expect(scan.step(36)).toBe(true);
    expect(scan.ghosts).toHaveLength(count);
  },
);

it("includes 1,700 blocks and stops ghost work at 1,701 even when looking for a later door", () => {
  for (const findFront of [false, true]) {
    let reads = 0,
      states = 0;
    const scan = new StructureScan(
      {
        size: { x: 1, y: 1710, z: 1 },
        typeAt: ({ y }) => {
          reads++;
          return y === 1709 ? "minecraft:wooden_door" : "minecraft:oak_slab";
        },
        stateAt: () => {
          states++;
          return undefined;
        },
      },
      { ...options, findFront },
    );
    expect(scan.step(1701 + 1700 * scanStateReadCost)).toBe(false);
    expect(scan.ghosts).toHaveLength(1700);
    expect(scan.step(1)).toBe(!findFront);
    expect(scan.ghosts).toBe("tooMany");
    expect(scan.step(100)).toBe(true);
    expect(reads).toBe(findFront ? 1710 : 1702);
    expect(states).toBe(1700);
    expect(scan.front).toBe(findFront ? "south" : undefined);
  }
});

it("budgets the top layer of slabs separately", () => {
  let states = 0;
  const scan = new StructureScan(
    {
      size: { x: 64, y: 1, z: 64 },
      typeAt: () => "minecraft:oak_slab",
      stateAt: () => {
        states++;
        return undefined;
      },
    },
    options,
  );
  expect(scan.step(4096)).toBe(false);
  expect(states).toBe(0);
  expect(scan.step(0)).toBe(false);
  expect(states).toBe(0);
  expect(scan.step(1)).toBe(false);
  expect(states).toBe(1);
  expect(scan.step(1 + scanStateReadCost)).toBe(false);
  expect(states).toBe(2);
});

it("matches a full grid read for any slice budget", () => {
  const types = fc.constantFrom(
    undefined,
    "air",
    "barrier",
    "stone",
    "oak_planks",
    "red_wool",
    "glass",
    "glass_pane",
    "wooden_door",
    "oak_slab",
    "oak_double_slab",
    "trapdoor",
    "red_carpet",
  );
  const structures = sizes.chain((size) => {
    const length = size.x * size.y * size.z;
    return fc
      .array(types, { minLength: length, maxLength: length })
      .map((names) => ({ size, names }));
  });
  fc.assert(
    fc.property(
      structures,
      fc.integer({ min: 1, max: 50 }),
      fc.boolean(),
      fc.integer({ min: 0, max: 150 }),
      ({ size, names }, budget, findFront, ghostLimit) => {
        const grid = new Map<string, string>();
        const cells: Cell[] = [];
        for (let y = 0; y < size.y; y++)
          for (let z = 0; z < size.z; z++)
            for (let x = 0; x < size.x; x++) {
              const cell = cellOf({ x, y, z });
              const name = names[cells.length];
              if (name) grid.set(cellKey(cell), `minecraft:${name}`);
              cells.push(cell);
            }
        const typeAt = (cell: Cell) => grid.get(cellKey(cell));
        const states = {
          "minecraft:vertical_half": "top",
          upside_down_bit: true,
          "minecraft:cardinal_direction": "south",
          open_bit: false,
        };
        const expected = [];
        const stateReads: Cell[] = [];
        for (const cell of cells) {
          const type = typeAt(cell);
          if (!type) continue;
          const look = ghostLookOf(type);
          if (!look) continue;
          const { x, y, z } = cell;
          const neighbors = [
            { x: x - 1, y, z },
            { x: x + 1, y, z },
            { x, y: y - 1, z },
            { x, y: y + 1, z },
            { x, y, z: z - 1 },
            { x, y, z: z + 1 },
          ].map((v) => typeAt(cellOf(v)));
          if (neighbors.every((id) => id && isOpaqueCube(id))) continue;
          const shape = ghostShapeOf(type, states);
          const across = neighbors
            .slice(0, 2)
            .some((id) => id && ghostLookOf(id));
          const side =
            shape === "panelEdge"
              ? "west"
              : shape === "panelMiddle" && !across
                ? "east"
                : "south";
          if (
            expected.length < ghostLimit &&
            (shape === "panelEdge" || shape === "topHalf")
          ) {
            stateReads.push(cell);
            if (shape === "panelEdge" && neighbors[3] === type)
              stateReads.push(cellOf({ x, y: y + 1, z }));
          }
          expected.push({ cell, look, shape, side });
        }
        const reads: Cell[] = [];
        const scan = new StructureScan(
          {
            size,
            typeAt,
            stateAt: (cell) => {
              reads.push(cell);
              return { typeId: typeAt(cell) ?? "", states };
            },
          },
          { findFront, ghostLimit },
        );
        for (
          let left =
            cells.length +
            size.x * size.z +
            stateReads.length * scanStateReadCost;
          !scan.step(budget);
          left -= budget
        )
          expect(left).toBeGreaterThan(budget);
        expect(scan.ghosts).toEqual(
          expected.length > ghostLimit ? "tooMany" : expected,
        );
        expect(reads).toEqual(stateReads);
        expect(scan.front).toBe(
          findFront
            ? frontFromDoors(
                cells.filter((cell) => typeAt(cell)?.endsWith("_door")),
                size,
              )
            : undefined,
        );
      },
    ),
  );
});

it("finishes with a list exactly at the limit", () => {
  const scan = new StructureScan(
    {
      size: { x: 10, y: 17, z: 10 },
      typeAt: () => "minecraft:glass",
      stateAt: () => undefined,
    },
    options,
  );
  expect(scan.step(1800)).toBe(true);
  expect(scan.ghosts).toHaveLength(1700);
});

it("uses the upper door's own states over unrelated blocks and defaults unknown directions to south", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("minecraft:stone", "other:custom_door", "minecraft:air"),
      fc.boolean(),
      (lower, known) => {
        const typeId = "minecraft:wooden_door";
        const scan = new StructureScan(
          {
            size: { x: 1, y: 2, z: 1 },
            typeAt: ({ y }) => (y === 0 ? lower : typeId),
            stateAt: ({ y }) => {
              if (y === 0) {
                expect(lower).toBe("other:custom_door");
                return undefined;
              }
              return {
                typeId,
                states: {
                  upper_block_bit: true,
                  "minecraft:cardinal_direction": known ? "north" : "unknown",
                  open_bit: false,
                },
              };
            },
          },
          options,
        );
        expect(scan.step(Infinity)).toBe(true);
        expect(scan.ghosts.at(-1)).toMatchObject({
          look: "doorUpper",
          side: known ? "east" : "south",
        });
      },
    ),
  );
});
