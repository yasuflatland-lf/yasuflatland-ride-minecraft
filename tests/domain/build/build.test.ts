import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  blockStateOf,
  sameBlockState,
  sameBlockStateIgnoringDerived,
} from "../../../src/domain/build/blockState";
import {
  type CellBox,
  cellBox,
  cellsOf,
  contains,
  edgePoints,
  volume,
} from "../../../src/domain/build/box";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellKey, cellOf } from "../../../src/domain/shared/cells";

const coord = fc.integer({ min: -50, max: 50 });
const cell = fc.record({ x: coord, y: coord, z: coord }).map(cellOf);
const smallCell = fc
  .record({
    x: fc.integer({ min: 0, max: 7 }),
    y: fc.integer({ min: 0, max: 7 }),
    z: fc.integer({ min: 0, max: 7 }),
  })
  .map(cellOf);
const smallBox = fc.tuple(smallCell, smallCell).map(([a, b]) => cellBox(a, b));
const keys = (cells: Iterable<{ x: number; y: number; z: number }>) =>
  [...cells].map((cell) => cellKey(cellOf(cell))).sort();

describe("Box", () => {
  it("is built the same from either corner, with min <= max", async () => {
    await fc.assert(
      fc.property(cell, cell, (a, b) => {
        const box = cellBox(a, b);
        expect(box).toEqual(cellBox(b, a));
        expect(box.min.x).toBeLessThanOrEqual(box.max.x);
        expect(box.min.y).toBeLessThanOrEqual(box.max.y);
        expect(box.min.z).toBeLessThanOrEqual(box.max.z);
      }),
    );
  });

  it("counts its cells as its volume, and contains each of them", async () => {
    await fc.assert(
      fc.property(smallBox, (box) => {
        const cells = [...cellsOf(box)];
        expect(cells.length).toBe(volume(box));
        expect(cells.every((c) => contains(box, c))).toBe(true);
      }),
    );
  });

  it("walks y outermost, then z, then x", () => {
    const cells = [
      ...cellsOf(
        cellBox(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 1, y: 1, z: 1 })),
      ),
    ];
    expect(cells[1]).toEqual({ x: 1, y: 0, z: 0 });
    expect(cells[2]).toEqual({ x: 0, y: 0, z: 1 });
    expect(cells[4]).toEqual({ x: 0, y: 1, z: 0 });
  });

  it("returns at most maxPoints edge points, all on an edge of the box", async () => {
    const onEdge = (box: CellBox, c: { x: number; y: number; z: number }) => {
      const extremes =
        Number(c.x === box.min.x || c.x === box.max.x) +
        Number(c.y === box.min.y || c.y === box.max.y) +
        Number(c.z === box.min.z || c.z === box.max.z);
      return contains(box, cellOf(c)) && extremes >= 2;
    };
    await fc.assert(
      fc.property(
        smallBox,
        fc.integer({ min: 0, max: 40 }),
        (box, maxPoints) => {
          const points = edgePoints(box, maxPoints);
          expect(new Set(points.map((cell) => cellKey(cell))).size).toBe(
            points.length,
          );
          expect(points.length).toBeLessThanOrEqual(maxPoints);
          expect(points.every((p) => onEdge(box, p))).toBe(true);
        },
      ),
    );
  });
});

describe("edgePoints coverage", () => {
  it("returns every distinct edge cell when the limit is not reached", async () => {
    await fc.assert(
      fc.property(smallBox, (box) => {
        const expected = [...cellsOf(box)].filter((c) => {
          const extremes =
            Number(c.x === box.min.x || c.x === box.max.x) +
            Number(c.y === box.min.y || c.y === box.max.y) +
            Number(c.z === box.min.z || c.z === box.max.z);
          return extremes >= 2;
        });
        expect(keys(edgePoints(box, 10_000))).toEqual(keys(expected));
      }),
    );
  });

  it("samples a huge box without walking its edges", () => {
    const box = cellBox(
      cellOf({ x: 0, y: 0, z: 0 }),
      cellOf({ x: 1_000_000_000, y: 5, z: 5 }),
    );
    expect(edgePoints(box, 512).length).toBe(512);
  });
});

describe("BlockState", () => {
  it("sorts and freezes its state keys, including __proto__", async () => {
    await fc.assert(
      fc.property(
        fc.dictionary(
          fc.string({ minLength: 1, maxLength: 4 }).map((k) => `k${k}`),
          fc.oneof(fc.string(), fc.integer(), fc.boolean()),
        ),
        (states) => {
          const state = blockStateOf("a:b", states);
          expect(Object.keys(state.states)).toEqual(Object.keys(states).sort());
          expect(Object.isFrozen(state)).toBe(true);
          expect(Object.isFrozen(state.states)).toBe(true);
        },
      ),
    );
    const parsed = JSON.parse('{"__proto__":1}');
    expect(Object.keys(blockStateOf("a:b", parsed).states)).toEqual([
      "__proto__",
    ]);
  });

  it("ignores the order of state keys", async () => {
    await fc.assert(
      fc.property(
        fc.dictionary(
          fc.string({ minLength: 1, maxLength: 4 }),
          fc.oneof(fc.string(), fc.integer(), fc.boolean()),
        ),
        (states) => {
          const reversed = Object.fromEntries(Object.entries(states).reverse());
          expect(
            sameBlockState(
              blockStateOf("a:b", states),
              blockStateOf("a:b", reversed),
            ),
          ).toBe(true);
        },
      ),
    );
  });

  it("tells different types and values apart", () => {
    expect(sameBlockState(blockStateOf("a:b"), blockStateOf("a:c"))).toBe(
      false,
    );
    expect(
      sameBlockState(
        blockStateOf("a:b", { k: 1 }),
        blockStateOf("a:b", { k: 2 }),
      ),
    ).toBe(false);
    expect(
      sameBlockState(blockStateOf("a:b", { k: 1 }), blockStateOf("a:b")),
    ).toBe(false);
  });

  it("ignores derived corner values and their absence", async () => {
    const corners = fc.constantFrom("none", "inner_left", "outer_right");
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.boolean(),
        corners,
        corners,
        (direction, upsideDown, firstCorner, secondCorner) => {
          const typeId = "minecraft:oak_stairs";
          const states = {
            weirdo_direction: direction,
            upside_down_bit: upsideDown,
          };
          const base = blockStateOf(typeId, states);
          const first = blockStateOf(typeId, {
            ...states,
            "minecraft:corner": firstCorner,
          });
          const second = blockStateOf(typeId, {
            ...states,
            "minecraft:corner": secondCorner,
          });
          expect(sameBlockStateIgnoringDerived(first, second)).toBe(true);
          expect(sameBlockStateIgnoringDerived(base, first)).toBe(true);
          expect(sameBlockStateIgnoringDerived(first, base)).toBe(true);
        },
      ),
    );
  });
});

describe("BUILD_SPEC", () => {
  it("lets a copy fit inside an edit", () => {
    expect(BUILD_SPEC.maxCopyVolume).toBeLessThanOrEqual(BUILD_SPEC.maxVolume);
  });
});
