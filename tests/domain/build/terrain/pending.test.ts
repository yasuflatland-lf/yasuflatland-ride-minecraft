import * as fc from "fast-check";
import { expect, it } from "vitest";
import { PendingByChunk } from "../../../../src/domain/build/terrain/pending";

it("returns each item once with its chunk's first coordinates as the probe", () => {
  const coord = fc.integer({ min: -40, max: 40 });
  const point = fc.record({ x: coord, z: coord });
  fc.assert(
    fc.property(fc.array(point), (points) => {
      const pending = new PendingByChunk<number>();
      const expected = new Map<string, number[]>();
      const chunk = (x: number, z: number) => `${x >> 4},${z >> 4}`;
      points.forEach(({ x, z }, index) => {
        pending.add(x, z, index);
        const key = chunk(x, z);
        expected.set(key, [...(expected.get(key) ?? []), index]);
      });
      expect(pending.chunkCount).toBe(expected.size);
      const groups = pending.takeAll();
      expect(groups).toHaveLength(expected.size);
      for (const { x, z, items } of groups) {
        const key = chunk(x, z);
        const indices = expected.get(key);
        expect(items).toEqual(indices);
        expect(points[items[0] as number]).toEqual({ x, z });
        expected.delete(key);
      }
      expect(expected.size).toBe(0);
      expect(pending.chunkCount).toBe(0);
      expect(pending.takeAll()).toEqual([]);
    }),
    {
      examples: [
        [
          [
            { x: -1, z: -16 },
            { x: 0, z: -16 },
            { x: -16, z: -1 },
            { x: -17, z: -16 },
          ],
        ],
      ],
    },
  );
});

it("restores a whole group without rebuilding its items", () => {
  const pending = new PendingByChunk<number>();
  pending.add(-1, 0, 1);
  pending.add(-2, 1, 2);
  for (const group of pending.takeAll()) {
    pending.restore(group);
    pending.add(-16, 15, 3);
    expect(pending.chunkCount).toBe(1);
    expect(pending.takeAll()[0]).toBe(group);
    expect(group.items).toEqual([1, 2, 3]);
  }
});
