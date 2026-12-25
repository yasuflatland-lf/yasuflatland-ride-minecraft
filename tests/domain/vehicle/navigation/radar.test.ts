import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  compassPoint,
  roundedDistance,
} from "../../../../src/domain/vehicle/navigation/compass";
import {
  clusterHits,
  type RadarCluster,
  RadarMemory,
} from "../../../../src/domain/vehicle/navigation/radar";
import { SPEC } from "../../../../src/domain/vehicle/spec";
import { blockCoordinate } from "../../../support/arbitraries";

const at = (x = 0, z = 0, y = 0) => ({ x, y, z });
const points = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;
const village = (x: number): RadarCluster => ({
  place: "village",
  center: at(x),
  hits: [at(x)],
});

it("uses eight 45-degree sectors centered on the Minecraft compass points", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 7 }),
      fc.integer({ min: -224, max: 224 }),
      (sector, offset) => {
        const radians = ((sector * 45 + offset / 10) * Math.PI) / 180;
        expect(
          compassPoint(
            at(10, 20),
            at(10 + Math.sin(radians), 20 - Math.cos(radians), 90),
          ),
        ).toBe(points[sector]);
      },
    ),
  );
});

it("reports a multiple of ten within five meters of the horizontal distance", async () => {
  const block = blockCoordinate();
  await fc.assert(
    fc.property(block, block, block, (x, z, y) => {
      const distance = roundedDistance(at(), at(x, z, y));
      expect(distance % 10).toBe(0);
      expect(Math.abs(distance - Math.sqrt(x * x + z * z))).toBeLessThanOrEqual(
        5,
      );
    }),
  );
});

it("groups a same-type disc while keeping other types separate", async () => {
  const offset = fc.integer({ min: -24, max: 24 });
  await fc.assert(
    fc.property(
      fc.array(fc.tuple(offset, offset), { minLength: 1 }),
      (offsets) => {
        const locations = [
          at(100, 100, 64),
          ...offsets.map(([x, z]) => at(100 + x, 100 + z, 64)),
        ];
        expect(
          clusterHits([
            ...locations.map((location) => ({
              place: "village" as const,
              location,
            })),
            { place: "witch_hut", location: at(100, 100, 64) },
          ]),
        ).toEqual([
          {
            place: "village",
            center: at(
              locations.reduce((sum, p) => sum + p.x, 0) / locations.length,
              locations.reduce((sum, p) => sum + p.z, 0) / locations.length,
              64,
            ),
            hits: [locations[0], ...locations.slice(1).reverse()],
          },
          {
            place: "witch_hut",
            center: at(100, 100, 64),
            hits: [at(100, 100, 64)],
          },
        ]);
      },
    ),
  );
});

it("links neighbors transitively even when the first and last mobs are too far apart", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 25, max: 48 }), (gap) => {
      expect(
        clusterHits(
          [0, 2 * gap, gap].map((x) => ({ place: "village", location: at(x) })),
        ),
      ).toEqual([{ ...village(gap), hits: [at(), at(gap), at(2 * gap)] }]);
    }),
  );
});

it("reports a place once even when its center shifts across a former cell edge", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 300 }),
      fc.integer({ min: 1, max: 24 }),
      (cell, shift) => {
        const edge = cell * SPEC.radarClusterRadius;
        const memory = new RadarMemory();
        memory.offer([village(edge - shift), village(edge + shift)]);
        expect(memory.next(at(edge))?.place).toBe("village");
        expect(memory.next(at(edge))).toBeUndefined();
        memory.offer([village(edge + shift)]);
        expect(memory.next(at(edge))).toBeUndefined();
      },
    ),
  );
});

it("reports a connected village once as more villagers come into range", async () => {
  await fc.assert(
    fc.property(
      fc
        .array(fc.integer({ min: 4, max: SPEC.radarClusterRadius }), {
          minLength: 1,
          maxLength: 6,
        })
        .filter(
          (gaps) => gaps.reduce((sum, gap) => sum + gap, 0) <= SPEC.radarRadius,
        ),
      fc.integer({ min: 4, max: 30 }),
      (gaps, step) => {
        const villagers = [0];
        let position = 0;
        for (const gap of gaps) {
          position += gap;
          villagers.push(position);
        }
        const memory = new RadarMemory();
        let reports = 0;
        for (let x = -200; x <= 0; x += step) {
          memory.offer(
            clusterHits(
              villagers
                .filter((v) => v - x <= SPEC.radarRadius)
                .map((v) => ({ place: "village", location: at(v) })),
            ),
          );
          if (memory.next(at(x))) reports++;
        }
        expect(reports).toBe(1);
      },
    ),
    { examples: [[[30, 27, 9, 22], 4]] },
  );
});

it("keeps a reported place reported when its center moves", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: SPEC.radarClusterRadius }),
      (shift) => {
        const memory = new RadarMemory();
        memory.offer([village(0)]);
        expect(memory.next(at())).toBeDefined();
        memory.offer([village(shift)]);
        expect(memory.next(at(shift))).toBeUndefined();
      },
    ),
  );
});

it("reports a pending place from its latest center", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: SPEC.radarClusterRadius }),
      (shift) => {
        const memory = new RadarMemory();
        memory.offer([village(0)]);
        memory.offer([village(shift)]);
        const from = at(shift / 4);
        expect(memory.next(from)).toEqual({
          place: "village",
          direction: "e",
          distance: roundedDistance(from, at(shift)),
        });
        expect(memory.next(from)).toBeUndefined();
      },
    ),
  );
});

it("matches a cluster through its hits even when its center is too far away", () => {
  const radius = SPEC.radarClusterRadius;
  const memory = new RadarMemory();
  memory.offer([village(0)]);
  expect(memory.next(at())).toBeDefined();
  memory.offer(
    clusterHits(
      [0, radius, 2 * radius, 3 * radius].map((x) => ({
        place: "village",
        location: at(x),
      })),
    ),
  );
  expect(memory.next(at(radius))).toBeUndefined();
});

it("updates the nearest remembered center when several places match", () => {
  const radius = SPEC.radarClusterRadius;
  const memory = new RadarMemory();
  memory.offer([village(0), village(2 * radius)]);
  expect(memory.next(at())?.distance).toBe(0);
  memory.offer(
    clusterHits(
      [0, radius, 2 * radius, 3 * radius].map((x) => ({
        place: "village",
        location: at(x),
      })),
    ),
  );
  expect(memory.next(at(radius))).toEqual({
    place: "village",
    direction: "e",
    distance: roundedDistance(at(radius), at(1.5 * radius)),
  });
  expect(memory.next(at(radius))).toBeUndefined();
});

it("keeps a copy of an offered center", () => {
  const center = at(10);
  const memory = new RadarMemory();
  memory.offer([{ place: "village", center, hits: [center] }]);
  center.x = 100;
  expect(memory.next(at())).toEqual({
    place: "village",
    direction: "e",
    distance: 10,
  });
});

it("picks the nearest report from the current position and measures it there", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 4 }), (step) => {
      const memory = new RadarMemory();
      memory.offer([village(0), village(100)]);
      expect(memory.next(at(100 - step * 10, 0, 200))).toEqual({
        place: "village",
        direction: "e",
        distance: step * 10,
      });
      expect(memory.next(at(100 - step * 10))?.direction).toBe("w");
    }),
  );
});

it("keeps an out-of-range place pending until it comes within range", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 1000 }), (overshoot) => {
      const memory = new RadarMemory();
      memory.offer([village(SPEC.radarRadius + overshoot)]);
      expect(memory.next(at())).toBeUndefined();
      expect(memory.next(at(overshoot))?.place).toBe("village");
    }),
  );
});
