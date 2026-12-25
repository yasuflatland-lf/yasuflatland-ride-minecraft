import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { lightCellCodec } from "../../../../src/infrastructure/shared/laid/lightCells";
import { resetFakeBedrock } from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const codec = lightCellCodec("yasu_ride:test_cells");

it("accepts well-formed saved cells and resolves the light level", async () => {
  await fc.assert(
    fc.property(
      fc.record({
        x: fc.integer(),
        y: fc.integer(),
        z: fc.integer(),
        block: fc.record({ level: fc.integer({ min: 0, max: 15 }) }),
      }),
      (cell) => {
        expect(codec.isCell(JSON.parse(JSON.stringify(cell)))).toBe(true);
        expect(codec.upgrade(cell)).toBe(cell);
        expect(codec.blockIdOf(cell.block)).toBe(
          `minecraft:light_block_${cell.block.level}`,
        );
        expect(codec.permutationOf(cell.block)).toMatchObject({
          typeId: `minecraft:light_block_${cell.block.level}`,
        });
        expect(codec.same(cell.block, { level: cell.block.level })).toBe(true);
        expect(
          codec.same(cell.block, { level: (cell.block.level + 1) % 16 }),
        ).toBe(false);
      },
    ),
  );
});

it("rejects malformed coordinates and light levels", () => {
  const good = { x: 0, y: 0, z: 0, block: { level: 15 } };
  for (const value of [
    null,
    [],
    {},
    { ...good, block: null },
    ...["x", "y", "z"].flatMap((axis) =>
      [undefined, "1", 0.5, NaN, Infinity].map((v) => ({ ...good, [axis]: v })),
    ),
    ...[undefined, "15", 1.5, NaN, Infinity].map((level) => ({
      ...good,
      block: { level },
    })),
  ])
    expect(codec.isCell(value)).toBe(false);
});

it("rejects integer light levels outside 0 to 15", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(fc.integer({ max: -1 }), fc.integer({ min: 16 })),
      (level) => {
        expect(codec.isCell({ x: 0, y: 0, z: 0, block: { level } })).toBe(
          false,
        );
      },
    ),
  );
});
