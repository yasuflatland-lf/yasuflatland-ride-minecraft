import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { cellOf, sameCell } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { distance3 } from "../../../../src/domain/shared/vec";
import { GearOccupancyRegistry } from "../../../../src/infrastructure/shared/gear/gearOccupancy";
import { cellIn } from "../../../support/arbitraries";

const dimension = asDimensionId("overworld");
// Keep the footprints close enough for independent sources to overlap.
const cells = fc.array(cellIn(1));

it("finds exactly the queried cells shared with any source", async () => {
  await fc.assert(
    fc.property(fc.array(cells), cells, (sources, query) => {
      const registry = new GearOccupancyRegistry();
      for (const source of sources) registry.register(() => source);
      expect(registry.isOccupied(dimension, query)).toBe(
        sources.flat().some((a) => query.some((b) => sameCell(a, b))),
      );
    }),
  );
});

it("reaches the far corner of a second roof tent from the first footprint", () => {
  const registry = new GearOccupancyRegistry();
  const corner = cellOf({ x: 2, y: 0, z: 2 });
  const searches = vi.fn();
  registry.register((d, near, radius) => {
    searches(d, near, radius);
    return distance3(near, { x: 3.5, y: 0, z: 3.5 }) <= radius ? [corner] : [];
  });
  expect(
    registry.isOccupied(dimension, [cellOf({ x: 0, y: 0, z: 0 }), corner]),
  ).toBe(true);
  expect(searches).toHaveBeenNthCalledWith(
    1,
    dimension,
    { x: 0.5, y: 0, z: 0.5 },
    4,
  );
});

it("refuses on a failed read and retries on the next placement", () => {
  const registry = new GearOccupancyRegistry();
  registry.register(
    vi
      .fn(() => [])
      .mockImplementationOnce(() => {
        throw Error("unloaded");
      }),
  );
  const query = [cellOf({ x: 1, y: 2, z: 3 })];
  expect(registry.isOccupied(dimension, query)).toBe(true);
  expect(registry.isOccupied(dimension, query)).toBe(false);
});

it("skips the sources for an empty query", () => {
  const registry = new GearOccupancyRegistry();
  const source = vi.fn(() => []);
  registry.register(source);
  expect(registry.isOccupied(dimension, [])).toBe(false);
  expect(source).not.toHaveBeenCalled();
});
