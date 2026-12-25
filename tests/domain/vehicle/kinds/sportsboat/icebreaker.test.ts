import * as fc from "fast-check";
import { expect, it } from "vitest";
import { forward, localPoint } from "../../../../../src/domain/shared/vec";
import { rectCells } from "../../../../../src/domain/vehicle/cutArea";
import { SportsboatDrive } from "../../../../../src/domain/vehicle/kinds/sportsboat/drive";
import {
  bowBlocked,
  hullFloorRow,
  icebreakerColumns,
  type LastCut,
  recutDue,
} from "../../../../../src/domain/vehicle/kinds/sportsboat/icebreaker";
import { SPORTSBOAT_SPEC as spec } from "../../../../../src/domain/vehicle/kinds/sportsboat/spec";
import { client, RP, read } from "../../../../packs/sportsboatFixtures";
import {
  blockCoordinate,
  feetY,
  position,
  WORLD_EDGE,
  yaw,
} from "../../../../support/arbitraries";
import { type Bone, worldCorners } from "../../../../support/geometry";

const number = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });
const pose = position;
const { hull, icebreaker: rule } = spec;
const strip = {
  near: rule.probeNear,
  far: hull.ramFront + rule.probeAhead,
  halfWidth: hull.ramHalfWidth,
};

it("keeps the original hull floor row near block tops", async () => {
  await fc.assert(
    fc.property(feetY, (y) => {
      expect(hullFloorRow(y)).toBe(Math.floor(y + 0.01));
    }),
  );
});

it("derives the bow probes from the hull collision box", () => {
  const { collisionWidth, collisionHeight } = hull;
  expect(rule.probeNear).toBe(collisionWidth / 2);
  expect(rule.probeHeights).toEqual([0.1, collisionHeight - 0.1]);
});

it("bounds the stern and radial footprint across every render pass, rounded up to a hundredth", () => {
  let stern = 0;
  let radius = 0;
  for (const identifier of Object.values<string>(client.geometry)) {
    const name = identifier.replace("geometry.yasu_ride.", "");
    const geometry = read(`${RP}/models/entity/yasu_ride/${name}.geo.json`)[
      "minecraft:geometry"
    ][0];
    const bones: Bone[] = geometry.bones;
    for (const bone of bones) {
      for (const cube of bone.cubes ?? []) {
        for (const [x, , z] of worldCorners(bones, bone, cube)) {
          stern = Math.max(stern, z / 16);
          radius = Math.max(radius, Math.hypot(x, z) / 16);
        }
      }
    }
  }
  expect(hull.sternReach).toBe(Math.ceil(stern * 100) / 100);
  expect(hull.footprint).toBe(Math.ceil(radius * 100) / 100);
});

it("covers the hull rectangle from the hull floor row up, with no extra stern margin", async () => {
  await fc.assert(
    fc.property(pose, yaw, (p, y) => {
      const columns = icebreakerColumns(p, y);
      const keys = new Set(columns.map((c) => `${c.x},${c.z}`));
      for (const c of rectCells(p, y, {
        near: -hull.sternReach,
        far: hull.ramFront,
        halfWidth: hull.ramHalfWidth,
      }))
        expect(keys.has(`${c.x},${c.z}`)).toBe(true);
      const f = forward(y);
      // At the world edge a touching column can round slightly outside the hull.
      const radius =
        (Math.abs(f.x) + Math.abs(f.z)) / 2 + 32 * WORLD_EDGE * Number.EPSILON;
      for (const c of columns) {
        expect(c.bottom).toBe(hullFloorRow(p.y));
        expect(c.height).toBe(
          Math.ceil(p.y + hull.collisionHeight + rule.margin) - c.bottom,
        );
        const ahead = (c.x + 0.5 - p.x) * f.x + (c.z + 0.5 - p.z) * f.z;
        expect(ahead).toBeGreaterThanOrEqual(-hull.sternReach - radius);
        expect(ahead).toBeLessThanOrEqual(hull.ramFront + rule.margin + radius);
      }
      for (const ahead of [-hull.sternReach, hull.ramFront + rule.margin])
        for (const side of [
          -hull.ramHalfWidth - rule.margin,
          hull.ramHalfWidth + rule.margin,
        ]) {
          const corner = localPoint(p, f, ahead, side);
          expect(
            keys.has(`${Math.floor(corner.x)},${Math.floor(corner.z)}`),
          ).toBe(true);
        }
    }),
  );
});

it("never lowers the surface under the hull", async () => {
  await fc.assert(
    fc.property(
      pose,
      yaw,
      fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
      (p, y, solid) => {
        const columns = icebreakerColumns(p, y);
        const floor = hullFloorRow(p.y);
        // solid[i] is the block in the row i + 1 below the hull floor row.
        const highestSolid = (cut: boolean) =>
          solid.findIndex((isSolid, i) => {
            const row = floor - 1 - i;
            return isSolid && !(cut && columns.some((c) => row >= c.bottom));
          });
        expect(highestSolid(true)).toBe(highestSolid(false));
      },
    ),
  );
});

it("detects every strip cell at either height using offsets to cell centers", async () => {
  await fc.assert(
    fc.property(pose, yaw, fc.nat(), (p, y, index) => {
      const cells = rectCells(p, y, strip);
      const cell = cells[index % cells.length];
      if (!cell) throw new Error("empty probe strip");
      for (const height of rule.probeHeights) {
        expect(
          bowBlocked(
            p,
            y,
            (offset) =>
              offset.x === cell.x + 0.5 - p.x &&
              offset.z === cell.z + 0.5 - p.z &&
              offset.y === height,
          ),
        ).toBe(true);
      }
      expect(bowBlocked(p, y, () => false)).toBe(false);
      for (const [ahead, side] of [
        [-hull.sternReach, 0],
        [hull.ramFront, hull.ramHalfWidth + 2],
      ] as const) {
        const point = localPoint(p, forward(y), ahead, side);
        expect(
          bowBlocked(
            p,
            y,
            (offset) =>
              Math.floor(p.x + offset.x) === Math.floor(point.x) &&
              Math.floor(p.z + offset.z) === Math.floor(point.z),
          ),
        ).toBe(false);
      }
    }),
  );
});

it("rotates a blocked cell and the strip together by a quarter turn", async () => {
  await fc.assert(
    fc.property(
      blockCoordinate(),
      blockCoordinate(),
      fc.integer({ min: -10, max: 10 }),
      fc.nat(),
      (x, z, turn, index) => {
        const p = { x: x + 0.5, y: 0, z: z + 0.5 };
        const y = turn * 90;
        const cells = rectCells(p, y, strip);
        const cell = cells[index % cells.length];
        if (!cell) throw new Error("empty probe strip");
        expect(
          bowBlocked(
            { x: -p.z, y: p.y, z: p.x },
            y + 90,
            (offset) =>
              Math.floor(-p.z + offset.x) === -cell.z - 1 &&
              Math.floor(p.x + offset.z) === cell.x,
          ),
        ).toBe(true);
      },
    ),
  );
});

it("starts probing at the collision box even before the bow reaches the obstacle", () => {
  const p = { x: 0.5, y: 0, z: 0.5 };
  expect(bowBlocked(p, 0, (offset) => Math.floor(p.z + offset.z) === 2)).toBe(
    true,
  );
});

const allMet = {
  on: true,
  driver: true,
  afloat: true,
  blocked: true,
  throttle: 1,
};

it.each([
  { name: "all conditions met", ...allMet, cuts: true },
  { name: "mode off", ...allMet, on: false, cuts: false },
  { name: "no driver", ...allMet, driver: false, cuts: false },
  { name: "beached", ...allMet, afloat: false, cuts: false },
  { name: "neutral throttle", ...allMet, throttle: 0, cuts: false },
  { name: "reverse", ...allMet, throttle: -1, cuts: false },
  { name: "clear bow", ...allMet, blocked: false, cuts: false },
])(
  "gates the cut on water and lava: $name",
  async ({ on, driver, afloat, blocked, throttle, cuts }) => {
    await fc.assert(
      fc.property(pose, yaw, (location, heading) => {
        for (const lava of [false, true]) {
          const drive = new SportsboatDrive(heading, { icebreaker: on });
          let probes = 0;
          const step = drive.step(
            driver ? { moveX: 0, moveY: throttle, jump: false } : undefined,
            {
              tick: 0,
              location,
              velocity: { x: 0, y: 0, z: 0 },
              onGround: !afloat,
              deckSeatInputs: [],
              blockTypes: () => [],
              waterAt: () => afloat && !lava,
              lavaAt: () => afloat && lava,
              solidAt: () => {
                probes++;
                return blocked;
              },
            },
          );
          if (cuts)
            expect(step.cut).toEqual(icebreakerColumns(location, drive.yaw));
          else expect(step.cut).toBeUndefined();
          if (!(on && driver && afloat && throttle > 0)) expect(probes).toBe(0);
        }
      }),
    );
  },
);

it("does not cut while creeping sideways even with a positive raw forward component", async () => {
  await fc.assert(
    fc.property(
      pose,
      yaw,
      fc.constantFrom(-1, 1),
      (location, heading, moveX) => {
        const step = new SportsboatDrive(heading, { icebreaker: true }).step(
          { moveX, moveY: 0.01, jump: false },
          {
            tick: 0,
            location,
            velocity: { x: 0, y: 0, z: 0 },
            onGround: false,
            deckSeatInputs: [],
            blockTypes: () => [],
            waterAt: () => true,
            solidAt: () => true,
          },
        );
        expect(step.cut).toBeUndefined();
      },
    ),
  );
});

it("cuts a still blocked bow again only after the boat moves or the recut delay passes", async () => {
  await fc.assert(
    fc.property(
      pose,
      fc.nat(1000),
      fc.nat(rule.recutTicks - 1),
      number(0, rule.recutDistance * 0.99),
      yaw,
      (location, tick, waited, drift, heading) => {
        const last = { tick, location };
        const step = forward(heading);
        const at = (d: number) => ({
          ...location,
          x: location.x + step.x * d,
          z: location.z + step.z * d,
        });
        expect(recutDue(undefined, tick, location)).toBe(true);
        expect(recutDue(last, tick + waited, at(drift))).toBe(false);
        expect(recutDue(last, tick + rule.recutTicks, at(drift))).toBe(true);
        // 1% over the threshold, so rounding at |x| = 1000 cannot land below it.
        expect(
          recutDue(last, tick + waited, at(rule.recutDistance * 1.01)),
        ).toBe(true);
      },
    ),
  );
});

it("recuts only after the bow clears, the boat moves, or the interval elapses", async () => {
  const step = fc.record({
    blocked: fc.boolean(),
    move: fc.constantFrom(0, rule.recutDistance / 2, rule.recutDistance),
  });
  await fc.assert(
    fc.property(
      fc.array(step, { minLength: 1, maxLength: rule.recutTicks * 4 }),
      (steps) => {
        const drive = new SportsboatDrive(0, { icebreaker: true });
        let z = 0.5;
        let last: LastCut | undefined;
        for (const [tick, { blocked, move }] of steps.entries()) {
          z -= move;
          const location = { x: 0.5, y: 64, z };
          const out = drive.step(
            { moveX: 0, moveY: 1, jump: false },
            {
              tick,
              location,
              velocity: { x: 0, y: 0, z: 0 },
              onGround: false,
              deckSeatInputs: [],
              blockTypes: () => [],
              waterAt: () => true,
              solidAt: () => blocked,
            },
          );
          const due = blocked && recutDue(last, tick, location);
          expect(out.cut !== undefined).toBe(due);
          if (due) last = { tick, location };
          if (!blocked) last = undefined;
        }
      },
    ),
    {
      examples: [
        [
          Array.from({ length: rule.recutTicks * 2 + 1 }, () => ({
            blocked: true,
            move: 0,
          })),
        ],
        [
          [
            { blocked: true, move: 0 },
            { blocked: false, move: 0 },
            { blocked: true, move: 0 },
          ],
        ],
        [
          Array.from({ length: 5 }, () => ({
            blocked: true,
            move: rule.recutDistance,
          })),
        ],
      ],
    },
  );
});
