import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  footprintColumns,
  rectFootprint,
  regularOctagonFootprint,
} from "../../../src/domain/shared/footprint";
import { rainCeilingCells } from "../../../src/domain/shared/rainCeiling";

const coordinate = fc.integer({ min: -3200, max: 3200 }).map((n) => n / 16);
const origin = fc.record({ x: coordinate, y: coordinate, z: coordinate });
const yaw = fc.double({ min: -360, max: 360, noNaN: true });
const extent = fc.integer({ min: 1, max: 80 }).map((n) => n / 16);
const footprint = fc.oneof(
  fc.tuple(extent, extent).map(([a, b]) => rectFootprint(a, b)),
  extent.map(regularOctagonFootprint),
);

it("covers the footprint columns at the first cell above the roof", async () => {
  await fc.assert(
    fc.property(origin, yaw, footprint, extent, (at, angle, shape, height) => {
      const cells = rainCeilingCells(at, angle, shape, height);
      const column = ({ x, z }: { x: number; z: number }) => ({ x, z });

      for (const cell of cells) {
        expect(cell.y).toBe(Math.floor(at.y + height) + 1);
      }
      expect(cells.map(column)).toEqual(
        footprintColumns(at, angle, shape, 0).map(column),
      );
    }),
    {
      examples: [
        [{ x: 0.5, y: -2.5, z: 0.5 }, 90, rectFootprint(1, 2), 0.5],
        [{ x: 0, y: -2.5, z: 0 }, 45, regularOctagonFootprint(1), 0.25],
      ],
    },
  );
});
