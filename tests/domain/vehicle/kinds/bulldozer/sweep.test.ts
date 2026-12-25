import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asVehicleId } from "../../../../../src/domain/shared/ids";
import { forward, localPoint } from "../../../../../src/domain/shared/vec";
import type { TickContext } from "../../../../../src/domain/vehicle/drive";
import {
  BOOST_CONTROL,
  rebuildVehicle,
} from "../../../../../src/domain/vehicle/kinds";
import { BulldozerDrive } from "../../../../../src/domain/vehicle/kinds/bulldozer/drive";
import {
  BULLDOZER_SPEC,
  BULLDOZER_WIDE_BLADE,
} from "../../../../../src/domain/vehicle/kinds/bulldozer/spec";
import { MOTION } from "../../../../../src/domain/vehicle/motion/constants";
import { FORWARD } from "../../../../support/driveInputs";
import { type Body, engineStep } from "../../../../support/engineModel";

function flatGround(tick: number, b: Body): TickContext {
  return {
    tick,
    deckSeatInputs: [],
    location: { ...b.pos, y: 64 },
    velocity: { ...b.vel, y: 0 },
    onGround: true,
    solidAt: () => false,
    waterAt: () => false,
    blockTypes: () => [],
  };
}

it.each([false, true])(
  "covers everything the blade swept while driving forward (wide=%s)",
  async (wide) =>
    await fc.assert(
      fc.property(fc.double({ min: -180, max: 180, noNaN: true }), (yaw) => {
        const d = new BulldozerDrive(yaw, { blade: 0, wide_blade: wide });
        let b: Body = { pos: { x: 0.5, z: 0.5 }, vel: { x: 0, z: 0 } };
        let previous: ReturnType<typeof d.step> | undefined;
        let prev = b.pos;
        for (let tick = 0; tick < 80; tick++) {
          const out = d.step(FORWARD, flatGround(tick, b));
          if (previous?.cut?.length && out.cut?.length) {
            const keys = new Set(
              [...previous.cut, ...out.cut].map((c) => `${c.x},${c.z}`),
            );
            for (const t of [0, 0.25, 0.5, 0.75, 1])
              for (const a of [1, 1.95, 2.9])
                for (const s of [-1, 0, 1].map(
                  (side) =>
                    side *
                    (wide ? BULLDOZER_WIDE_BLADE : BULLDOZER_SPEC.blade)
                      .halfWidth,
                )) {
                  const p = localPoint(
                    {
                      x: prev.x + (b.pos.x - prev.x) * t,
                      z: prev.z + (b.pos.z - prev.z) * t,
                    },
                    forward(yaw),
                    a,
                    s,
                  );
                  expect(
                    keys.has(`${Math.floor(p.x)},${Math.floor(p.z)}`),
                  ).toBe(true);
                }
          }
          previous = out;
          prev = b.pos;
          b = engineStep(b, out.impulse, { mu: 0.69 }).body;
        }
        const reverse = new BulldozerDrive(yaw, { blade: 0, wide_blade: wide });
        b = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        for (let tick = 0; tick < 80; tick++) {
          const out = reverse.step(
            { ...FORWARD, moveY: -1 },
            flatGround(tick, b),
          );
          expect(out.cut ?? []).toEqual([]);
          b = engineStep(b, out.impulse, { mu: 0.69 }).body;
        }
      }),
    ),
);
it("cuts under server test input with no driver", () => {
  const v = rebuildVehicle("bulldozer", asVehicleId("b"), 0, [], {
    blade: 0,
  });
  let b: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
  for (let tick = 0; tick < 30; tick++) {
    const out = v.tick({
      headlights: false,
      tick,
      riders: [],
      testInput: FORWARD,
      deckSeatInputs: [],
      location: { ...b.pos, y: 64 },
      velocity: { ...b.vel, y: 0 },
      onGround: true,
      solidAt: () => false,
      waterAt: () => false,
      blockTypes: () => [],
      nearby: () => [],
    });
    expect(out.cut.length).toBeGreaterThan(0);
    b = engineStep(b, out.impulse, { mu: 0.69 }).body;
  }
});

it("clears the collision box throughout each move in flight, on ground and after landing", async () => {
  await fc.assert(
    fc.property(
      fc.double({ min: 0, max: 360, noNaN: true }),
      fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
      fc.boolean(),
      fc.constantFrom("hover", "ground", "landing"),
      fc.double({ min: MOTION.frictionMin, max: 1, noNaN: true }),
      (yaw, offset, boost, route, mu) => {
        const airTicks = route === "ground" ? 0 : 200;
        const ticks = route === "ground" ? 120 : route === "hover" ? 200 : 260;
        const d = new BulldozerDrive(yaw, {
          form: airTicks ? "hover" : "car",
          blade: 0,
        });
        if (boost) expect(d.capability(BOOST_CONTROL)?.toggle()).toBe(true);
        const cleared = new Set<string>();
        let b: Body = { pos: { x: offset, z: 0.5 }, vel: { x: 0, z: 0 } };
        const half = BULLDOZER_SPEC.hitboxFront;
        for (let x = Math.floor(b.pos.x - half); x < b.pos.x + half; x++)
          for (let z = Math.floor(b.pos.z - half); z < b.pos.z + half; z++)
            cleared.add(`${x},${z}`);
        for (let tick = 0; tick < ticks; tick++) {
          const onGround = tick >= airTicks;
          const out = d.step(FORWARD, { ...flatGround(tick, b), onGround });
          for (const c of out.cut ?? []) cleared.add(`${c.x},${c.z}`);
          const next = engineStep(b, out.impulse, { mu }, onGround).body;
          for (let i = 1; i <= 40; i++) {
            const cx = b.pos.x + ((next.pos.x - b.pos.x) * i) / 40;
            const cz = b.pos.z + ((next.pos.z - b.pos.z) * i) / 40;
            for (let x = Math.ceil(cx - half) - 1; x <= cx + half; x++)
              for (let z = Math.ceil(cz - half) - 1; z <= cz + half; z++)
                if (!cleared.has(`${x},${z}`))
                  throw new Error(
                    `Uncut cell ${x},${z} at tick ${tick}, sample ${i}`,
                  );
          }
          b = next;
        }
      },
    ),
    // One run simulates 120 to 260 ticks in about 14.7 ms. 24 runs take about 353 ms.
    {
      numRuns: 24,
      examples: [
        [60, 0.8, false, "ground", 0.69],
        [10, 0.3, false, "ground", 0.69],
        [30, 0.5, false, "ground", 0.69],
        [80, 0.0, false, "ground", 0.69],
        [45, 0.5, true, "hover", 0.69],
        [0, 0.5, false, "ground", 0.22],
        [45, 0.5, true, "landing", 0.22],
      ],
    },
  );
});
