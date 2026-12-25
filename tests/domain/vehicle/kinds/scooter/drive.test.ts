import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { TickContext } from "../../../../../src/domain/vehicle/drive";
import type { RawInput } from "../../../../../src/domain/vehicle/driveInput";
import { ScooterDrive } from "../../../../../src/domain/vehicle/kinds/scooter/drive";
import {
  rollLevel,
  stepLean,
} from "../../../../../src/domain/vehicle/kinds/scooter/lean";
import { SCOOTER_SPEC } from "../../../../../src/domain/vehicle/kinds/scooter/spec";
import { standDown } from "../../../../../src/domain/vehicle/kinds/scooter/stand";
import { steerAngle } from "../../../../../src/domain/vehicle/kinds/scooter/steer";
import { MOTION } from "../../../../../src/domain/vehicle/motion/constants";
import { FORMS } from "../../../../../src/domain/vehicle/motion/forms";
import { recordSteps } from "../../../../support/engineCommands";
import { engineStep } from "../../../../support/engineModel";
import { waterSensors } from "../../../../support/waterDepth";

const idle: RawInput = { moveX: 0, moveY: 0, jump: false };
function context(depth = 0): TickContext {
  return {
    tick: 0,
    deckSeatInputs: [],
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    ...waterSensors(depth),
    solidAt: () => false,
    blockTypes: () => [],
  };
}
const axis = fc.double({ min: -1, max: 1, noNaN: true });
const samples = fc.array(
  fc.record({
    raw: fc.option(
      fc.record({ moveX: axis, moveY: axis, jump: fc.boolean() }),
      { nil: undefined },
    ),
    depth: fc.integer({ min: 0, max: 600 }).map((n) => n / 100),
    onGround: fc.boolean(),
    awaitingDriver: fc.boolean(),
    velocity: fc.record({ x: axis, y: axis, z: axis }),
  }),
  { minLength: 1, maxLength: 80 },
);

it("never dives and sends visual properties only when their values change", async () => {
  await fc.assert(
    fc.property(samples, fc.constantFrom(...FORMS), (ticks, form) => {
      const drive = new ScooterDrive(0, { form });
      const log = recordSteps(drive);
      const sent = new Map<string, unknown>();
      let lean = 0;
      ticks.forEach(
        ({ raw, depth, onGround, awaitingDriver, velocity }, tick) => {
          const out = drive.step(raw, {
            ...context(depth),
            tick,
            onGround,
            awaitingDriver,
            velocity,
          });
          expect(drive.form).not.toBe("submarine");
          const state = {
            lean: log.number("lean"),
            steer: log.number("steer"),
            stand: log.value("stand"),
          };
          const steer = drive.form === "takeoff" ? 0 : (raw?.moveX ?? 0);
          expect(state.steer).toBe(steerAngle(steer, SCOOTER_SPEC));
          expect(state.lean).toBe(
            stepLean({ angle: lean }, steer, drive.speed, SCOOTER_SPEC).angle,
          );
          expect(state.stand).toBe(
            drive.form === "car" &&
              standDown(
                raw !== undefined || awaitingDriver,
                drive.speed,
                depth > 0,
              ),
          );
          expect(out.riderLean).toBe(
            rollLevel(
              state.lean - log.number("bank"),
              SCOOTER_SPEC.rollLevelAngles,
            ),
          );
          for (const [name, value] of [
            ["lean", state.lean],
            ["steer", state.steer],
            ["stand", state.stand],
          ] as const) {
            const commands = out.commands.filter(
              (c) => c.type === "setProperty" && c.name === name,
            );
            expect(commands).toEqual(
              sent.get(name) === value
                ? []
                : [{ type: "setProperty", name, value }],
            );
            sent.set(name, value);
          }
          if (
            raw !== undefined ||
            awaitingDriver ||
            depth > 0 ||
            drive.form !== "car"
          )
            expect(state.stand).toBe(false);
          expect(Math.abs(state.lean)).toBeLessThanOrEqual(
            SCOOTER_SPEC.maxLean,
          );
          expect(Math.abs(state.lean - lean)).toBeLessThanOrEqual(
            SCOOTER_SPEC.leanRate + 1e-12,
          );
          if (
            drive.form === "takeoff" ||
            raw === undefined ||
            drive.speed === 0
          )
            expect(Math.abs(state.lean)).toBeLessThanOrEqual(Math.abs(lean));
          lean = state.lean;
        },
      );
    }),
  );
});
it("lowers the stand once at rest and raises it when a driver appears", () => {
  const drive = new ScooterDrive(0, {});
  const first = drive.step(undefined, context());
  const second = drive.step(undefined, { ...context(), tick: 1 });
  expect(first.commands).toContainEqual({
    type: "setProperty",
    name: "stand",
    value: true,
  });
  expect(
    second.commands.filter((c) => ["lean", "steer", "stand"].includes(c.name)),
  ).toEqual([]);
  expect(drive.step(idle, { ...context(), tick: 2 }).commands).toContainEqual({
    type: "setProperty",
    name: "stand",
    value: false,
  });
});
it("resends both inherited and scooter properties after resync", () => {
  const drive = new ScooterDrive(0, {});
  drive.step(undefined, context());
  drive.resync();
  const out = drive.step(undefined, context());
  for (const name of ["form", "bank", "gear_down", "lean", "steer", "stand"])
    expect(
      out.commands.some((c) => c.type === "setProperty" && c.name === name),
    ).toBe(true);
});
it("leans into hover and landing turns with the ground sign", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("hover", "landing"),
      fc.constantFrom(-1, 1),
      (form, steer) => {
        for (const initialForm of ["car", form] as const) {
          const drive = new ScooterDrive(0, { form: initialForm });
          const log = recordSteps(drive);
          let riderLean = 0;
          let body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
          for (let tick = 0; tick < 30; tick++) {
            const out = drive.step(
              { ...idle, moveX: steer, moveY: 1 },
              {
                ...context(),
                tick,
                onGround: initialForm === "car",
                velocity: { ...body.vel, y: 0 },
              },
            );
            body = engineStep(
              body,
              out.impulse,
              { mu: 0.688 },
              initialForm === "car",
            ).body;
            riderLean = out.riderLean ?? 0;
          }
          expect(drive.form).toBe(initialForm);
          expect(Math.sign(drive.yaw)).toBe(-steer);
          expect(Math.sign(log.number("lean"))).toBe(steer);
          if (initialForm !== "car") {
            expect(log.number("lean")).toBe(steer * SCOOTER_SPEC.maxLean);
            const lean = log.number("lean");
            const bank = log.number("bank");
            expect(riderLean).toBe(
              rollLevel(lean - bank, SCOOTER_SPEC.rollLevelAngles),
            );
            expect(Math.sign(riderLean)).toBe(steer);
            // Bank adds to lean in flight turns, so the rider follows the whole body roll.
            if (form === "hover")
              expect(Math.abs(lean - bank)).toBeGreaterThan(Math.abs(lean));
            else expect(bank).toBe(0);
          }
          expect(log.number("steer")).toBe(steer * SCOOTER_SPEC.maxSteer);
        }
      },
    ),
  );
});
it("bounds flight lean by maxLean and each tick's change by leanRate", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("hover", "landing"),
      fc.array(axis, { minLength: 20, maxLength: 80 }),
      (form, turns) => {
        const drive = new ScooterDrive(0, { form });
        const log = recordSteps(drive);
        let previous = 0;
        let body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        turns.forEach((moveX, tick) => {
          const out = drive.step(
            { ...idle, moveX, moveY: 1 },
            {
              ...context(),
              tick,
              onGround: false,
              velocity: { ...body.vel, y: 0 },
            },
          );
          body = engineStep(body, out.impulse, { mu: 0.688 }, false).body;
          expect(drive.form).toBe(form);
          const lean = log.number("lean");
          expect(Math.abs(lean)).toBeLessThanOrEqual(SCOOTER_SPEC.maxLean);
          expect(Math.abs(lean - previous)).toBeLessThanOrEqual(
            SCOOTER_SPEC.leanRate + 1e-12,
          );
          previous = lean;
        });
      },
    ),
  );
});
it("eases flight lean upright when steering is released or the driver leaves", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("hover", "landing"),
      fc.constantFrom(-1, 1),
      fc.boolean(),
      (form, steer, driverLeaves) => {
        const drive = new ScooterDrive(0, { form });
        const log = recordSteps(drive);
        let body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        for (let tick = 0; tick < 60; tick++) {
          const out = drive.step(
            { ...idle, moveX: steer, moveY: 1 },
            {
              ...context(),
              tick,
              onGround: false,
              velocity: { ...body.vel, y: 0 },
            },
          );
          body = engineStep(body, out.impulse, { mu: 0.688 }, false).body;
        }
        expect(log.number("lean")).toBe(steer * SCOOTER_SPEC.maxLean);
        let riderLean = 0;
        for (
          let tick = 0;
          tick < SCOOTER_SPEC.maxLean / SCOOTER_SPEC.leanRate;
          tick++
        ) {
          const previous = log.number("lean");
          const out = drive.step(
            driverLeaves ? undefined : { ...idle, moveY: 1 },
            {
              ...context(),
              tick: 60 + tick,
              onGround: false,
            },
          );
          expect(log.number("lean")).toBe(
            previous - steer * SCOOTER_SPEC.leanRate,
          );
          riderLean = out.riderLean ?? 0;
        }
        expect(log.number("lean")).toBe(0);
        expect(riderLean).toBe(0);
      },
    ),
  );
});
it("eases upright during take-off even while steering is held", () => {
  const drive = new ScooterDrive(0, {});
  const log = recordSteps(drive);
  const turn = { ...idle, moveX: 1, moveY: 1 };
  let body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
  const stepGround = (raw: RawInput, tick: number) => {
    const out = drive.step(raw, {
      ...context(),
      tick,
      velocity: { ...body.vel, y: 0 },
    });
    body = engineStep(body, out.impulse, { mu: 0.688 }).body;
  };
  for (let tick = 0; tick < 60; tick++) stepGround(turn, tick);
  stepGround({ ...turn, jump: true }, 60);
  stepGround(turn, 61);
  const previous = log.number("lean");
  expect(previous).toBe(SCOOTER_SPEC.maxLean);
  stepGround({ ...turn, jump: true }, 62);
  expect(drive.form).toBe("takeoff");
  expect(log.value("stand")).toBe(false);
  expect(log.number("lean")).toBe(previous - SCOOTER_SPEC.leanRate);
  for (
    let tick = 63;
    tick < 63 + SCOOTER_SPEC.maxLean / SCOOTER_SPEC.leanRate;
    tick++
  ) {
    const previous = log.number("lean");
    const out = drive.step(turn, { ...context(), tick, onGround: false });
    expect(drive.form).toBe("takeoff");
    expect(log.number("lean")).toBe(
      Math.max(0, previous - SCOOTER_SPEC.leanRate),
    );
    if (log.number("lean") === 0) expect(out.riderLean).toBe(0);
  }
  expect(log.number("lean")).toBe(0);
});
it("floats level without a driver and corrects depth toward the surface", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 500 }).map((n) => n / 100),
      (depth) => {
        const drive = new ScooterDrive(0, {});
        const log = recordSteps(drive);
        const out = drive.step(undefined, {
          ...context(depth),
          onGround: false,
        });
        expect(drive.speed).toBe(0);
        expect({
          bank: log.number("bank"),
          lean: log.number("lean"),
          steer: log.number("steer"),
          stand: log.value("stand"),
        }).toEqual({
          bank: 0,
          lean: 0,
          steer: 0,
          stand: false,
        });
        if (depth > SCOOTER_SPEC.floatDraft)
          expect(out.impulse.y).toBeGreaterThan(0);
        else if (depth < SCOOTER_SPEC.floatDraft) expect(out.impulse.y).toBe(0);
      },
    ),
  );
});

it("reports upright straight driving and signed rider lean in sustained turns", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(-1, 1),
      fc.integer({ min: 40, max: 100 }),
      (steer, duration) => {
        const drive = new ScooterDrive(0, {});
        let body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        const step = (moveX: number) => {
          const out = drive.step(
            { ...idle, moveX, moveY: 1 },
            { ...context(), velocity: { ...body.vel, y: 0 } },
          );
          body = engineStep(body, out.impulse, { mu: 0.688 }).body;
          return out;
        };
        for (let tick = 0; tick < duration; tick++)
          expect(step(0).riderLean).toBe(0);
        expect(drive.speed).toBeCloseTo(SCOOTER_SPEC.maxSpeed);
        for (let tick = 0; tick < duration; tick++) {
          const out = step(steer);
          if (tick >= SCOOTER_SPEC.maxLean / SCOOTER_SPEC.leanRate)
            expect(out.riderLean).toBe(steer * 3);
        }
      },
    ),
  );
});

function surfaceTakeoff(roof: number) {
  const drive = new ScooterDrive(0, {});
  const bed = -1;
  const ceiling = roof - SCOOTER_SPEC.carHeight;
  let body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
  let y = bed;
  let vy = 0;
  let tick = 0;
  function step(raw: RawInput) {
    const { impulse } = drive.step(raw, {
      ...context(),
      tick: tick++,
      location: { ...body.pos, y },
      velocity: { ...body.vel, y: vy },
      onGround: y === bed,
      solidAt: (offset) => y + offset.y < bed || y + offset.y >= roof,
      waterAt: (offset) => Math.floor(y + offset.y) === bed,
    });
    body = engineStep(body, impulse, { mu: 0.688 }).body;
    vy += impulse.y;
    y = Math.max(bed, Math.min(ceiling, y + vy));
    if (y === bed || y === ceiling) vy = 0;
    if (drive.form === "car") vy -= 0.08;
  }
  for (let i = 0; i < 20; i++) step(idle);
  step({ ...idle, jump: true });
  step(idle);
  step({ ...idle, jump: true });
  return { drive, throttle: () => step({ ...idle, moveY: 1 }) };
}

it("returns to floating when a low ceiling keeps the takeoff wet", () => {
  const { drive, throttle } = surfaceTakeoff(1);
  for (let i = 0; i < SCOOTER_SPEC.wetTakeoffLimitTicks; i++) {
    expect(drive.form).toBe("takeoff");
    throttle();
  }
  expect(drive.form).toBe("car");
  for (let i = 0; i < 5; i++) throttle();
  expect(drive.speed).toBeGreaterThan(0);
});

it("reaches hover when the roof leaves room to clear the water", () => {
  const { drive, throttle } = surfaceTakeoff(2);
  for (let i = 0; i < SCOOTER_SPEC.takeoffTicks; i++) {
    expect(drive.form).toBe("takeoff");
    throttle();
  }
  expect(drive.form).toBe("hover");
});

it("lowers the wheels on approach to deep water and returns to car on touchdown", () => {
  const drive = new ScooterDrive(0, { form: "landing" });
  const log = recordSteps(drive);
  const bed = -10;
  let y = 10;
  let vy = 0;
  const ticksToWater = Math.ceil(y / SCOOTER_SPEC.landingSink);
  for (let tick = 0; tick <= ticksToWater; tick++) {
    const { impulse } = drive.step(idle, {
      ...context(),
      tick,
      onGround: false,
      location: { x: 0, y, z: 0 },
      velocity: { x: 0, y: vy, z: 0 },
      solidAt: (o) => y + o.y < bed,
      waterAt: (o) => y + o.y >= bed && y + o.y < 0,
    });
    if (y < 0) {
      expect(drive.form).toBe("car");
      return;
    }
    expect(drive.form).toBe("landing");
    expect(log.value("gear_down")).toBe(y < SCOOTER_SPEC.gearDownHeight);
    vy += impulse.y;
    y += vy;
  }
  throw new Error("Scooter did not reach the water");
});

it("keeps the stand up on the jump from the float line to a level shore", () => {
  const drive = new ScooterDrive(0, {});
  const depth = SCOOTER_SPEC.floatDraft;
  const edge = SCOOTER_SPEC.hitboxFront + 0.1;
  const out = drive.step(
    { ...idle, moveY: 1 },
    {
      ...context(depth),
      onGround: false,
      waterAt: (o) => o.z < edge && o.y < depth,
      solidAt: (o) => o.z >= edge && o.y < depth,
    },
  );
  expect(out.impulse.y).toBe(MOTION.oneStepVelocity);
  expect(out.commands).toContainEqual({
    type: "setProperty",
    name: "stand",
    value: false,
  });
});
