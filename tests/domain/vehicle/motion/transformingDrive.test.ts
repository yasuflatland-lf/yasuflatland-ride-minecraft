import * as fc from "fast-check";
import { expect, it } from "vitest";
import { ticks } from "../../../../src/domain/shared/ticks";
import {
  clamp,
  forward,
  localOffset,
  type Vec3,
} from "../../../../src/domain/shared/vec";
import type { TickContext } from "../../../../src/domain/vehicle/drive";
import type { RawInput } from "../../../../src/domain/vehicle/driveInput";
import { BulldozerDrive } from "../../../../src/domain/vehicle/kinds/bulldozer/drive";
import { CamperDrive } from "../../../../src/domain/vehicle/kinds/camper/drive";
import {
  CAMPER_MOTION,
  CAMPER_TYRES,
} from "../../../../src/domain/vehicle/kinds/camper/profile";
import { CAMPER_TRANSFORMING } from "../../../../src/domain/vehicle/kinds/camper/spec";
import { ScooterDrive } from "../../../../src/domain/vehicle/kinds/scooter/drive";
import { SCOOTER_TRANSFORMING } from "../../../../src/domain/vehicle/kinds/scooter/spec";
import { SuvDrive } from "../../../../src/domain/vehicle/kinds/suv/drive";
import {
  SUV_MOTION,
  SUV_TYRES,
} from "../../../../src/domain/vehicle/kinds/suv/profile";
import {
  SUV_SPEC,
  SUV_TRANSFORMING,
} from "../../../../src/domain/vehicle/kinds/suv/spec";
import { bankSink, stepBank } from "../../../../src/domain/vehicle/motion/bank";
import { MOTION } from "../../../../src/domain/vehicle/motion/constants";
import {
  climbInput,
  FORMS,
  type Form,
  isForm,
  verticalImpulse,
  verticalSpeed,
} from "../../../../src/domain/vehicle/motion/forms";
import { nextGearDown } from "../../../../src/domain/vehicle/motion/landingGear";
import {
  initialMotion,
  type MotionResult,
  stepMotion,
} from "../../../../src/domain/vehicle/motion/motion";
import { submarineVerticalSpeed } from "../../../../src/domain/vehicle/motion/submarine";
import type { TransformingSpec } from "../../../../src/domain/vehicle/motion/transforming";
import {
  groundInputFor,
  type HorizontalStep,
  type HorizontalStepInput,
  type InputMapping,
  TransformingDrive,
  type TransformingOptions,
  transformingHorizontalStep,
} from "../../../../src/domain/vehicle/motion/transformingDrive";
import {
  bankCommand,
  formCommands,
  gearCommand,
} from "../../../../src/domain/vehicle/motion/transformingEntity";
import { turnFraction } from "../../../../src/domain/vehicle/motion/turn";
import {
  surfacePolicy,
  waterDepthAt,
} from "../../../../src/domain/vehicle/motion/water";
import { DRIVER_SEAT } from "../../../../src/domain/vehicle/seats";
import { recordSteps } from "../../../support/engineCommands";
import {
  type Body,
  engineStep,
  GRAVITY,
  VERTICAL_DRAG,
  WATER_DRAG,
  WATER_VERTICAL_DRAG,
} from "../../../support/engineModel";
import { testSubmergePolicy } from "../../../support/transforming";
import { waterSensors } from "../../../support/waterDepth";

const IDLE: RawInput = { moveX: 0, moveY: 0, jump: false };
const FORWARD: RawInput = { ...IDLE, moveY: 1 };

function context(depth = 0): TickContext {
  return {
    tick: 0,
    deckSeatInputs: [],
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    ...waterSensors(depth),
    blockTypes: () => [],
    solidAt: (offset) => offset.y < 0,
  };
}

it("restores valid forms and applies each transforming kind's water policy on its first tick", async () => {
  const saved = fc.option(fc.oneof(fc.constantFrom(...FORMS), fc.string()), {
    nil: undefined,
  });
  await fc.assert(
    fc.property(saved, (value) => {
      const restored = value === undefined ? {} : { form: value };
      const form = isForm(value) ? value : "car";
      for (const Drive of [
        SuvDrive,
        CamperDrive,
        BulldozerDrive,
        ScooterDrive,
      ]) {
        const drive = new Drive(0, restored);
        const expected =
          Drive === ScooterDrive && form === "submarine" ? "car" : form;
        if (expected === form) expect(drive.form).toBe(form);
        drive.step(IDLE, {
          ...context(form === "submarine" ? 8 : 0),
          onGround: false,
        });
        expect(drive.form).toBe(expected);
      }
    }),
    { examples: [...FORMS, undefined].map((value): [typeof value] => [value]) },
  );
});

it("keeps hovering under one or two cells of overhead water for either policy", async () => {
  await fc.assert(
    fc.property(fc.double({ min: 0.001, max: 0.999, noNaN: true }), (y) => {
      for (const Drive of [SuvDrive, ScooterDrive]) {
        for (const cells of [1, 2]) {
          const drive = new Drive(0, { form: "hover" });
          drive.step(IDLE, {
            ...context(),
            onGround: false,
            location: { x: 0, y, z: 0 },
            solidAt: () => false,
            waterAt: (o) => y + o.y >= 1 && y + o.y < cells + 1,
          });
          expect(drive.form).toBe("hover");
        }
      }
    }),
  );
});

it("keeps the scooter on the floor for 60 ticks in thin flow", async () => {
  await fc.assert(
    fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (moveY) => {
      for (let step: number = MOTION.thinFlowFromStep; step <= 7; step++) {
        const drive = new ScooterDrive(0, {});
        let body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        let y = 0;
        let vy = 0;
        for (let tick = 0; tick < 60; tick++) {
          const onGround = y === 0;
          const { impulse } = drive.step(
            { ...IDLE, moveY },
            {
              ...context(),
              tick,
              onGround,
              location: { ...body.pos, y },
              velocity: { ...body.vel, y: vy },
              waterAt: (o) => Math.floor(y + o.y) === 0,
              flowStepAt: (o) => (Math.floor(y + o.y) === 0 ? step : undefined),
              solidAt: (o) => y + o.y < 0,
            },
          );
          body = engineStep(
            body,
            impulse,
            { mu: MOTION.defaultFriction },
            onGround,
          ).body;
          vy += impulse.y;
          y = Math.max(0, y + vy);
          vy = y === 0 ? 0 : (vy - GRAVITY) * VERTICAL_DRAG;
          expect(y).toBeLessThanOrEqual(0.01);
        }
      }
    }),
  );
});

it("uses the supplied car height to decide whether the roof is submerged", () => {
  const tall = new TransformingDrive(
    0,
    {},
    { ...SUV_TRANSFORMING, carHeight: 4 },
    SUV_MOTION,
    SUV_TYRES,
  );
  const suv = new SuvDrive(0, {});
  tall.step(IDLE, context(3));
  suv.step(IDLE, context(3));
  expect(tall.form).toBe("car");
  expect(suv.form).toBe("submarine");
});

it("keeps car speed within the supplied limits throughout 300 forward ticks", async () => {
  await fc.assert(
    fc.property(fc.double({ min: 0.2, max: 1.5, noNaN: true }), (maxSpeed) => {
      const limits = { ...SUV_MOTION, maxSpeed };
      const drive = new TransformingDrive(
        0,
        {},
        SUV_TRANSFORMING,
        limits,
        SUV_TYRES,
      );
      let body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
      for (let tick = 0; tick < 300; tick++) {
        const out = drive.step(FORWARD, {
          ...context(),
          tick,
          velocity: { ...body.vel, y: 0 },
        });
        expect(drive.form).toBe("car");
        expect(drive.speed).toBeLessThanOrEqual(limits.maxSpeed);
        body = engineStep(body, out.impulse, {
          mu: MOTION.defaultFriction,
        }).body;
      }
      expect(drive.speed).toBeCloseTo(limits.maxSpeed, 9);
    }),
  );
});

it("keeps the SUV's door animation and sound when a seat is vacated", () => {
  expect(new SuvDrive(0, {}).onSeatVacated(DRIVER_SEAT)).toStrictEqual([
    { type: "playAnimation", name: "door_fr" },
    { type: "playSound", name: "random.door_open" },
  ]);
});

const resyncInput = fc.record({
  raw: fc.record({
    moveX: fc.integer({ min: -1, max: 1 }),
    moveY: fc.integer({ min: -1, max: 1 }),
    jump: fc.boolean(),
  }),
  onGround: fc.boolean(),
  depth: fc.constantFrom(0, 1, 3),
});

it("resync sends gravity and form first, then the current bank and gear", async () => {
  await fc.assert(
    fc.property(
      fc.array(resyncInput, { minLength: 1, maxLength: 80 }),
      fc.nat(),
      (inputs, index) => {
        const drive = new SuvDrive(0, {});
        const log = recordSteps(drive);
        const retry = index % inputs.length;
        inputs.forEach(({ raw, depth, onGround }, tick) => {
          const yaw = drive.yaw;
          const bank = tick === 0 ? 0 : log.number("bank");
          if (tick === retry) drive.resync();
          const out = drive.step(raw, { ...context(depth), onGround, tick });
          if (tick === retry) {
            const expectedBank = stepBank(
              bank,
              turnFraction(yaw, drive.yaw, SUV_MOTION.turnRate),
              drive.form,
              SUV_TRANSFORMING.bank,
            );
            // The fixture has solid ground immediately below each gear probe.
            const down = drive.form !== "hover" && drive.form !== "takeoff";
            expect(out.commands).toEqual([
              ...formCommands(drive.form),
              bankCommand(expectedBank),
              gearCommand(down),
            ]);
          }
        });
      },
    ),
  );
});

it("without resync sends form commands exactly when form changes", async () => {
  await fc.assert(
    fc.property(
      fc.array(resyncInput, { minLength: 1, maxLength: 80 }),
      (inputs) => {
        const drive = new SuvDrive(0, {});
        inputs.forEach(({ raw, depth, onGround }, tick) => {
          const before = drive.form;
          const out = drive.step(raw, { ...context(depth), onGround, tick });
          const form = out.commands.filter(
            (c) => c.type === "triggerEvent" || c.name === "form",
          );
          expect(form).toEqual(
            before === drive.form ? [] : formCommands(drive.form),
          );
        });
      },
    ),
  );
});

it("keeps the restored form primed on its first unchanged tick", async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...FORMS), fc.boolean(), (form, jump) => {
      const drive = new SuvDrive(0, { form });
      const out = drive.step(
        { ...IDLE, jump },
        {
          ...context(form === "submarine" ? 3 : 0),
          onGround: form === "car",
        },
      );
      expect(drive.form).toBe(form);
      expect(
        out.commands.filter(
          (c) => c.type === "triggerEvent" || c.name === "form",
        ),
      ).toEqual([]);
    }),
  );
});

const tickSample = fc.record({
  raw: fc.record({
    moveX: fc.double({ min: -1, max: 1, noNaN: true }),
    moveY: fc.double({ min: -1, max: 1, noNaN: true }),
    jump: fc.boolean(),
  }),
  velocity: fc.record({
    x: fc.double({ min: -2, max: 2, noNaN: true }),
    y: fc.double({ min: -2, max: 2, noNaN: true }),
    z: fc.double({ min: -2, max: 2, noNaN: true }),
  }),
  onGround: fc.boolean(),
  depth: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 3, noNaN: true })),
});
const tickSequence = fc.array(tickSample, { minLength: 1, maxLength: 80 });

it("exposes each step's mapped input, water depth and resulting bank to a kind", async () => {
  class RecordingDrive extends TransformingDrive {
    observed = this.readings;
    bankAfterStep = this.bankAngle;

    override step(raw: RawInput | undefined, ctx: TickContext) {
      const result = super.step(raw, ctx);
      this.observed = this.readings;
      this.bankAfterStep = this.bankAngle;
      return result;
    }
  }

  const inputFor: InputMapping = (raw, form) => ({
    ...groundInputFor(raw, form),
    steer: -(raw?.moveX ?? 0),
  });
  await fc.assert(
    fc.property(fc.constantFrom(...FORMS), tickSequence, (form, ticks) => {
      const drive = new RecordingDrive(
        0,
        { form },
        SUV_TRANSFORMING,
        SUV_MOTION,
        SUV_TYRES,
        { inputFor },
      );
      const log = recordSteps(drive);
      expect(drive.observed).toEqual({
        input: groundInputFor(undefined, "car"),
        waterDepth: 0,
      });
      ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
        const ctx = { ...context(depth), velocity, onGround, tick };
        drive.step(raw, ctx);
        expect(drive.observed).toEqual({
          input: inputFor(raw, drive.form),
          waterDepth: waterDepthAt(
            ctx.location,
            ctx,
            SUV_TRANSFORMING.carHeight,
          ),
        });
        expect(drive.bankAfterStep).toBe(log.number("bank"));
      });
    }),
  );
});

for (const [name, create] of [
  ["SUV", (form?: Form) => new SuvDrive(0, form ? { form } : {})],
  [
    "shared drive",
    (form?: Form) =>
      new TransformingDrive(
        0,
        form ? { form } : {},
        SUV_TRANSFORMING,
        SUV_MOTION,
        SUV_TYRES,
      ),
  ],
] as const) {
  it(`${name} has no vertical car impulse without a step ahead`, async () => {
    await fc.assert(
      fc.property(tickSequence, (ticks) => {
        const drive = create();
        ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
          const out = drive.step(raw, {
            ...context(depth),
            tick,
            velocity,
            onGround,
            solidAt: (offset) => offset.y <= -1,
          });
          if (drive.form === "car") expect(out.impulse.y).toBe(0);
        });
      }),
    );
  });

  it(`${name} uses the updated bank for every air impulse`, async () => {
    await fc.assert(
      fc.property(tickSequence, (ticks) => {
        for (const initial of [
          undefined,
          "takeoff",
          "hover",
          "landing",
        ] as const) {
          const drive = create(initial);
          const log = recordSteps(drive);
          ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
            const ctx = { ...context(depth), tick, velocity, onGround };
            const out = drive.step(raw, ctx);
            const form = drive.form;
            if (form === "car" || form === "submarine") return;
            const spec = SUV_TRANSFORMING;
            expect(out.impulse.y).toBe(
              verticalImpulse(
                clamp(
                  verticalSpeed(form, climbInput(raw), spec) -
                    bankSink(form, log.number("bank"), spec.bank),
                  -spec.maxClimb,
                  spec.maxClimb,
                ),
                ctx.velocity.y,
                spec.flightVerticalDrag,
              ),
            );
          });
        }
      }),
    );
  });

  it(`${name} needs forward throttle to probe a submarine shore step`, async () => {
    await fc.assert(
      fc.property(tickSequence, (ticks) => {
        const floor = create("submarine");
        const wall = create("submarine");
        ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
          const input = { ...raw, moveY: -Math.abs(raw.moveY) };
          const ctx = {
            ...context(SUV_TRANSFORMING.carHeight + depth),
            tick,
            velocity,
            onGround,
          };
          let floorProbes = 0;
          let wallProbes = 0;
          const a = floor.step(input, {
            ...ctx,
            solidAt: (offset) => {
              floorProbes++;
              return offset.y < 0;
            },
          });
          const b = wall.step(input, {
            ...ctx,
            solidAt: (offset) => {
              wallProbes++;
              return (
                offset.y < 0 || offset.y >= -SUV_SPEC.submarineStepProbeDrop
              );
            },
          });
          expect(floor.form).toBe("submarine");
          expect(wall.form).toBe("submarine");
          expect(a.impulse.y).toBe(b.impulse.y);
          expect(floorProbes).toBe(0);
          expect(wallProbes).toBe(0);
        });
      }),
    );
  });

  it(`${name} orders changed form commands before bank and gear`, async () => {
    await fc.assert(
      fc.property(tickSequence, (ticks) => {
        const drive = create();
        const log = recordSteps(drive);
        let sentBank: number | undefined;
        let sentGear: boolean | undefined;
        ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
          const previousForm = drive.form;
          const before = drive.yaw;
          const out = drive.step(raw, {
            ...context(depth),
            tick,
            velocity,
            onGround,
          });
          const bank = stepBank(
            sentBank ?? 0,
            turnFraction(before, drive.yaw, SUV_MOTION.turnRate),
            drive.form,
            SUV_TRANSFORMING.bank,
          );
          const wheelsDown = nextGearDown(
            sentGear ?? true,
            drive.form,
            () => true,
          );
          expect(log.number("bank")).toBe(bank);
          expect(log.value("gear_down")).toBe(wheelsDown);
          expect(out.commands).toEqual([
            ...(drive.form === previousForm ? [] : formCommands(drive.form)),
            ...(bank === sentBank ? [] : [bankCommand(bank)]),
            ...(wheelsDown === sentGear ? [] : [gearCommand(wheelsDown)]),
          ]);
          sentBank = bank;
          sentGear = wheelsDown;
        });
      }),
    );
  });

  it(`${name} sets rider flags from the resulting form on every tick`, async () => {
    await fc.assert(
      fc.property(tickSequence, (ticks) => {
        const drive = create();
        ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
          const out = drive.step(raw, {
            ...context(depth),
            tick,
            velocity,
            onGround,
          });
          expect(out.riders).toEqual({
            thirdPerson: drive.form !== "car",
            underwater: drive.form === "submarine",
          });
        });
      }),
    );
  });
}

it("flies with a finite climb and a level bank when the kind has no bank", async () => {
  const spec = { ...SUV_TRANSFORMING, bank: undefined };
  const turn = { moveX: 1, moveY: 1, jump: false };
  for (const profile of [spec, SUV_TRANSFORMING]) {
    const drive = new TransformingDrive(
      0,
      { form: "hover" },
      profile,
      SUV_MOTION,
      SUV_TYRES,
    );
    const log = recordSteps(drive);
    const step = drive.step(turn, { ...context(), onGround: false });
    expect(drive.yaw).not.toBe(0);
    if (profile === spec) {
      expect(log.number("bank")).toBe(0);
      expect(step.impulse.y).toBeCloseTo(0, 14);
    } else {
      expect(Math.abs(log.number("bank"))).toBeGreaterThan(0);
      expect(step.impulse.y).toBeLessThan(0);
    }
  }
  await fc.assert(
    fc.property(
      fc.constantFrom<Form>("takeoff", "hover", "landing", "submarine"),
      tickSequence,
      (initial, ticks) => {
        const drive = new TransformingDrive(
          0,
          { form: initial },
          spec,
          SUV_MOTION,
          SUV_TYRES,
        );
        const log = recordSteps(drive);
        ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
          const out = drive.step(raw, {
            ...context(depth),
            tick,
            velocity,
            onGround,
          });
          expect(Number.isFinite(out.impulse.y)).toBe(true);
          expect(log.number("bank")).toBe(0);
          for (const c of out.commands) {
            if (c.type === "setProperty" && c.name === "bank") {
              expect(c.value).toBe(0);
            }
          }
        });
      },
    ),
  );
});

const stepTerrain = fc.record({
  stepAt: fc.double({ min: 0.5, max: 4, noNaN: true }),
  stepRise: fc.integer({ min: 0, max: 3 }),
});

function terrainContext(
  { stepAt, stepRise }: { stepAt: number; stepRise: number },
  {
    depth,
    velocity,
    onGround,
  }: typeof tickSample extends fc.Arbitrary<infer T> ? T : never,
  tick: number,
): TickContext {
  return {
    ...context(depth),
    tick,
    velocity,
    onGround,
    solidAt: (o) => o.y < 0 || (o.x >= stepAt && o.y < stepRise),
  };
}

function suvDrive(
  options: TransformingOptions,
  restored: { form?: Form } = {},
): TransformingDrive {
  return new TransformingDrive(
    0,
    restored,
    SUV_TRANSFORMING,
    SUV_MOTION,
    SUV_TYRES,
    options,
  );
}

/** A horizontal step that records what it was handed and steps as the default does. */
function spyStep(): { step: HorizontalStep; seen: () => HorizontalStepInput } {
  let last: HorizontalStepInput | undefined;
  return {
    step: (h) => {
      last = h;
      return transformingHorizontalStep(h);
    },
    seen: () => {
      if (last === undefined) throw new Error("the step was not called");
      return last;
    },
  };
}

it("hands the kind's mapping of this tick's input and resulting form to the horizontal step", async () => {
  const inputFor: InputMapping = (raw, form) => ({
    throttle: form === "car" ? 0.5 : 0.25,
    steer: raw?.moveX ?? 0,
    handbrake: false,
    creep: false,
  });
  await fc.assert(
    fc.property(stepTerrain, tickSequence, (ground, ticks) => {
      const spy = spyStep();
      const drive = suvDrive({ inputFor, horizontal: spy.step });
      ticks.forEach((sample, tick) => {
        drive.step(sample.raw, terrainContext(ground, sample, tick));
        expect(spy.seen().form).toBe(drive.form);
        expect(spy.seen().input).toStrictEqual(
          inputFor(sample.raw, drive.form),
        );
      });
    }),
  );
});

const unit = fc.double({ min: -1, max: 1, noNaN: true });
const fixedResult: fc.Arbitrary<MotionResult> = fc.record({
  state: fc.record({
    speed: unit,
    yaw: fc.double({ min: -180, max: 180, maxExcluded: true, noNaN: true }),
    stepTicks: fc.constant(0),
  }),
  forward: fc.record({ x: unit, z: unit }),
  impulse: fc.record({ x: unit, z: unit }),
  jumpVelocity: fc.double({ min: 0, max: 1, noNaN: true }),
});

it("moves by the horizontal step's result", async () => {
  await fc.assert(
    fc.property(
      fixedResult,
      stepTerrain,
      tickSequence,
      (result, ground, ticks) => {
        const drive = suvDrive({ horizontal: () => result });
        ticks.forEach((sample, tick) => {
          const out = drive.step(
            sample.raw,
            terrainContext(ground, sample, tick),
          );
          expect(drive.speed).toBe(result.state.speed);
          expect(drive.yaw).toBe(result.state.yaw);
          expect(out.forward).toStrictEqual(result.forward);
          expect(out.impulse.x).toBe(result.impulse.x);
          expect(out.impulse.z).toBe(result.impulse.z);
          if (drive.form === "car")
            expect(out.impulse.y).toBe(result.jumpVelocity);
        });
      },
    ),
  );
});

it("applies the guard to a kind's horizontal step", async () => {
  await fc.assert(
    fc.property(stepTerrain, tickSequence, (ground, ticks) => {
      const drive = suvDrive({
        horizontal: transformingHorizontalStep,
        guard: (s) => ({ ...s, impulse: { x: 7, z: -7 } }),
      });
      ticks.forEach((sample, tick) => {
        const out = drive.step(
          sample.raw,
          terrainContext(ground, sample, tick),
        );
        expect(out.impulse.x).toBe(7);
        expect(out.impulse.z).toBe(-7);
      });
    }),
  );
});

it("reports a Jump tap only on the tick Jump goes down", async () => {
  const axis = fc.double({ min: -1, max: 1, noNaN: true });
  await fc.assert(
    fc.property(
      fc.array(
        fc.option(fc.record({ moveX: axis, moveY: axis, jump: fc.boolean() }), {
          nil: undefined,
        }),
      ),
      (raws) => {
        for (const restored of [{}, { form: "hover" as const }]) {
          const spy = spyStep();
          const drive = suvDrive({ horizontal: spy.step }, restored);
          raws.forEach((raw, i) => {
            drive.step(raw, { ...context(), tick: i });
            expect(spy.seen().jumpTapped).toBe(
              (raw?.jump ?? false) && !(raws[i - 1]?.jump ?? false),
            );
          });
        }
      },
    ),
  );
});

it("carries the horizontal step's state into the next tick", async () => {
  await fc.assert(
    fc.property(
      stepTerrain,
      tickSequence,
      fc.array(fc.integer({ min: 0, max: 5 }), {
        minLength: 80,
        maxLength: 80,
      }),
      (ground, ticks, stepTicks) => {
        let seen: HorizontalStepInput | undefined;
        let returned: MotionResult | undefined;
        const drive = suvDrive({
          horizontal: (h) => {
            seen = h;
            const moved = transformingHorizontalStep(h);
            returned = {
              ...moved,
              state: { ...moved.state, stepTicks: stepTicks[h.ctx.tick] ?? 0 },
            };
            return returned;
          },
        });
        ticks.forEach((sample, tick) => {
          const previous = returned;
          drive.step(sample.raw, terrainContext(ground, sample, tick));
          if (previous !== undefined)
            expect(seen?.state).toStrictEqual(previous.state);
        });
      },
    ),
  );
});

it.each([
  ["SUV", SUV_TRANSFORMING, SUV_MOTION, SUV_TYRES],
  ["camper", CAMPER_TRANSFORMING, CAMPER_MOTION, CAMPER_TYRES],
] as const)(
  "%s with step-up off drives into a one-block step without hopping",
  (_name, spec, limits, tyres) => {
    const ctx: TickContext = {
      ...context(),
      onGround: true,
      velocity: { x: 0, y: 0, z: 0 },
      solidAt: (o) => o.y < 0 || (o.z >= spec.hitboxFront + 0.1 && o.y < 1),
    };
    const hopping = new TransformingDrive(0, {}, spec, limits, tyres);
    const flat = new TransformingDrive(0, {}, spec, limits, tyres, {
      stepUp: false,
    });
    let hops = 0;
    for (let tick = 0; tick < 40; tick++) {
      if (
        hopping.step(FORWARD, { ...ctx, tick }).impulse.y ===
        MOTION.oneStepVelocity
      )
        hops++;
      expect(flat.step(FORWARD, { ...ctx, tick }).impulse.y).toBe(0);
    }
    expect(hops).toBeGreaterThan(0);
  },
);

it("with step-up off only the landing gear reads solidAt", async () => {
  await fc.assert(
    fc.property(stepTerrain, tickSequence, (ground, ticks) => {
      const drive = suvDrive({ stepUp: false });
      ticks.forEach((sample, tick) => {
        const terrain = terrainContext(ground, sample, tick);
        let calls = 0;
        const out = drive.step(sample.raw, {
          ...terrain,
          solidAt: (o) => {
            calls++;
            return terrain.solidAt(o);
          },
        });
        if (drive.form !== "landing") expect(calls).toBe(0);
        if (drive.form === "car") expect(out.impulse.y).toBe(0);
      });
    }),
  );
});

// A one-block shore step ahead of the bow, where the probe dropped by
// submarineStepProbeDrop finds it (ADR 0035). Terrain solid everywhere above
// the drop leaves no headroom, so stepHeight would never find a step there.
const shoreStep: TickContext["solidAt"] = (o) =>
  o.z >= SUV_TRANSFORMING.hitboxFront + 0.1 &&
  o.y >= -SUV_SPEC.submarineStepProbeDrop &&
  o.y < 1 - SUV_SPEC.submarineStepProbeDrop;

function submarineImpulseWithoutRise(raw: RawInput, ctx: TickContext): number {
  const waterDepth = waterDepthAt(
    ctx.location,
    ctx,
    SUV_TRANSFORMING.carHeight,
  );
  return verticalImpulse(
    submarineVerticalSpeed(
      { climb: climbInput(raw), controlled: true, rising: false, waterDepth },
      SUV_TRANSFORMING,
    ),
    ctx.velocity.y,
    SUV_TRANSFORMING.waterVerticalDrag,
  );
}

it("with step-up off a submarine rises only by climb and buoyancy", async () => {
  await fc.assert(
    fc.property(tickSequence, (ticks) => {
      const drive = suvDrive({ stepUp: false }, { form: "submarine" });
      ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
        const input = { ...raw, moveY: Math.abs(raw.moveY) };
        const ctx: TickContext = {
          ...context(SUV_TRANSFORMING.carHeight + depth),
          tick,
          velocity,
          onGround,
          solidAt: shoreStep,
        };
        const out = drive.step(input, ctx);
        if (drive.form !== "submarine") return;
        expect(out.impulse.y).toBe(submarineImpulseWithoutRise(input, ctx));
      });
    }),
  );
});

it("with step-up on a submarine rises at the same shore step", () => {
  const drive = suvDrive({}, { form: "submarine" });
  let rises = 0;
  for (let tick = 0; tick < 40; tick++) {
    const ctx: TickContext = {
      ...context(SUV_TRANSFORMING.carHeight + 1),
      tick,
      solidAt: shoreStep,
    };
    const out = drive.step(FORWARD, ctx);
    if (
      drive.form === "submarine" &&
      out.impulse.y !== submarineImpulseWithoutRise(FORWARD, ctx)
    )
      rises++;
  }
  expect(rises).toBeGreaterThan(0);
});

/** Flat ground with a one-block step just ahead of the front of the hitbox. */
function oneBlockStepAhead(spec: TransformingSpec): TickContext["solidAt"] {
  return (o) => o.y < 0 || (o.z >= spec.hitboxFront + 0.1 && o.y < 1);
}

/** A drive whose step-up follows a switch the test flips between ticks. */
class SwitchedStepUp extends TransformingDrive {
  stepUpOn = true;
  protected override stepUpEnabled(): boolean {
    return this.stepUpOn;
  }
}

function switched(
  options: TransformingOptions,
  restored: { form?: Form } = {},
): SwitchedStepUp {
  return new SwitchedStepUp(
    0,
    restored,
    SUV_TRANSFORMING,
    SUV_MOTION,
    SUV_TYRES,
    options,
  );
}

it("a hook that returns a fixed value steps exactly like the matching stepUp option", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      stepTerrain,
      tickSequence,
      (on, ground, ticks) => {
        const drive = switched({ stepUp: !on });
        drive.stepUpOn = on;
        const reference = suvDrive({ stepUp: on });
        ticks.forEach((sample, tick) => {
          const ctx = terrainContext(ground, sample, tick);
          expect(drive.step(sample.raw, ctx)).toStrictEqual(
            reference.step(sample.raw, ctx),
          );
        });
      },
    ),
  );
});

// Starting in submarine form at a shore step is what reaches the submarine
// rising probe; the car-form run above never finds a step there.
it("a hook that returns a fixed value rises at a shore step exactly like the matching stepUp option", async () => {
  await fc.assert(
    fc.property(fc.boolean(), tickSequence, (on, ticks) => {
      const drive = switched({ stepUp: !on }, { form: "submarine" });
      drive.stepUpOn = on;
      const reference = suvDrive({ stepUp: on }, { form: "submarine" });
      ticks.forEach(({ raw, depth, velocity, onGround }, tick) => {
        const input = { ...raw, moveY: Math.abs(raw.moveY) };
        const ctx: TickContext = {
          ...context(SUV_TRANSFORMING.carHeight + depth),
          tick,
          velocity,
          onGround,
          solidAt: shoreStep,
        };
        expect(drive.step(input, ctx)).toStrictEqual(
          reference.step(input, ctx),
        );
      });
    }),
  );
});

it("on a tick with the hook off, only the landing gear reads solidAt", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.record({ sample: tickSample, on: fc.boolean() }), {
        minLength: 1,
        maxLength: 80,
      }),
      stepTerrain,
      (ticks, ground) => {
        const drive = switched({});
        ticks.forEach(({ sample, on }, tick) => {
          drive.stepUpOn = on;
          const terrain = terrainContext(ground, sample, tick);
          let calls = 0;
          const out = drive.step(sample.raw, {
            ...terrain,
            solidAt: (o) => {
              calls++;
              return terrain.solidAt(o);
            },
          });
          if (!on) {
            if (drive.form !== "landing") expect(calls).toBe(0);
            if (drive.form === "car") expect(out.impulse.y).toBe(0);
          }
        });
      },
    ),
  );
});

it("switching the hook on mid-drive starts hopping a one-block step, and switching it off stops it", () => {
  const drive = switched({});
  const ctx: TickContext = {
    ...context(),
    solidAt: oneBlockStepAhead(SUV_TRANSFORMING),
  };
  let hops = 0;
  for (let tick = 0; tick < 100; tick++) {
    drive.stepUpOn = tick >= 40 && tick < 80;
    const out = drive.step(FORWARD, { ...ctx, tick });
    if (!drive.stepUpOn) expect(out.impulse.y).toBe(0);
    else if (out.impulse.y === MOTION.oneStepVelocity) hops++;
  }
  expect(hops).toBeGreaterThan(0);
});

it("switching the hook per tick turns the submarine rising probe on and off", () => {
  const drive = switched({}, { form: "submarine" });
  let rises = 0;
  for (let tick = 0; tick < 80; tick++) {
    drive.stepUpOn = tick % 2 === 1;
    const ctx: TickContext = {
      ...context(SUV_TRANSFORMING.carHeight + 1),
      tick,
      solidAt: shoreStep,
    };
    const out = drive.step(FORWARD, ctx);
    const withoutRise = submarineImpulseWithoutRise(FORWARD, ctx);
    if (!drive.stepUpOn) expect(out.impulse.y).toBe(withoutRise);
    else if (drive.form === "submarine" && out.impulse.y !== withoutRise)
      rises++;
  }
  expect(rises).toBeGreaterThan(0);
});

it("waits for subclass fields to initialize before reading the step-up hook", () => {
  class ReadyStepUp extends TransformingDrive {
    private readonly ready = true;
    protected override stepUpEnabled(): boolean {
      if (this.ready !== true) throw new Error("read before step");
      return true;
    }
  }
  const build = () =>
    new ReadyStepUp(0, {}, SUV_TRANSFORMING, SUV_MOTION, SUV_TYRES);
  expect(build).not.toThrow();
  expect(() => build().step(FORWARD, context())).not.toThrow();
});

const surfaceSpec: TransformingSpec = {
  ...SUV_TRANSFORMING,
  waterPolicy: surfacePolicy(ticks(45)),
};
function surfaceDrive(options: TransformingOptions = {}): TransformingDrive {
  return new TransformingDrive(
    0,
    {},
    surfaceSpec,
    SUV_MOTION,
    SUV_TYRES,
    options,
  );
}

it("pushes a submerged surface vehicle up without a driver", async () => {
  await fc.assert(
    fc.property(
      fc.double({
        min: surfaceSpec.carHeight,
        max: surfaceSpec.carHeight + 10,
        noNaN: true,
      }),
      (depth) => {
        const drive = surfaceDrive();
        const out = drive.step(undefined, {
          ...context(depth),
          onGround: false,
          solidAt: () => false,
        });
        expect(drive.form).toBe("car");
        expect(out.impulse.y).toBeCloseTo(
          surfaceSpec.surfaceRise / surfaceSpec.waterVerticalDrag,
        );
      },
    ),
  );
});

it("uses the ground step at full throttle on water and stops without a driver", async () => {
  await fc.assert(
    fc.property(
      fc.double({ min: 0.01, max: surfaceSpec.carHeight - 0.01, noNaN: true }),
      (depth) => {
        const drive = surfaceDrive();
        let state = initialMotion(0);
        let body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        for (let tick = 0; tick < 600; tick++) {
          const raw = tick < 300 ? FORWARD : undefined;
          const expected = stepMotion(
            state,
            groundInputFor(raw, "car"),
            { velocity: body.vel, onGround: true },
            () => 0,
            SUV_MOTION,
            SUV_TYRES,
          );
          const out = drive.step(raw, {
            ...context(depth),
            tick,
            onGround: false,
            velocity: { ...body.vel, y: 0 },
            solidAt: () => false,
          });
          expect(drive.form).toBe("car");
          expect(drive.speed).toBe(expected.state.speed);
          expect({ x: out.impulse.x, z: out.impulse.z }).toEqual(
            expected.impulse,
          );
          state = expected.state;
          body = engineStep(body, out.impulse, { mu: MOTION.airFriction }).body;
          if (tick === 299)
            expect(drive.speed).toBeCloseTo(SUV_MOTION.maxSpeed);
        }
        expect(drive.speed).toBe(0);
      },
    ),
  );
});

it("preserves shore step jumps for a floating surface vehicle", () => {
  const drive = surfaceDrive();
  let hops = 0;
  for (let tick = 0; tick < 40; tick++) {
    const out = drive.step(FORWARD, {
      ...context(SCOOTER_TRANSFORMING.floatDraft),
      tick,
      onGround: false,
      solidAt: (o) =>
        o.z >= surfaceSpec.hitboxFront + 0.1 &&
        o.y < SCOOTER_TRANSFORMING.floatDraft,
    });
    if (out.impulse.y === MOTION.oneStepVelocity) hops++;
  }
  expect(hops).toBeGreaterThan(0);
});

it("cancels sinking velocity at the float line and shares sensed depth with custom steps", async () => {
  await fc.assert(
    fc.property(fc.double({ min: -2, max: 2, noNaN: true }), (vy) => {
      const spy = spyStep();
      const drive = surfaceDrive({ horizontal: spy.step });
      const ctx = {
        ...context(surfaceSpec.floatDraft),
        onGround: false,
        velocity: { x: 0, y: vy, z: 0 },
        solidAt: () => false,
      };
      const out = drive.step(undefined, ctx);
      expect((vy + out.impulse.y) * surfaceSpec.waterVerticalDrag).toBeCloseTo(
        0,
      );
      expect(spy.seen().waterDepth).toBeCloseTo(surfaceSpec.floatDraft);
    }),
  );
});

it("takes off from the float line and stays in hover with dry feet", () => {
  const drive = surfaceDrive();
  // Feet height with the water surface at y = 0, so depth is -y below it.
  let y = -surfaceSpec.floatDraft;
  let vy = 0;
  let hoverSince: number | undefined;
  for (let tick = 0; tick < 200; tick++) {
    const jump = tick === 0 || tick === 2;
    const out = drive.step(
      { ...IDLE, jump },
      {
        ...context(Math.max(0, -y)),
        tick,
        onGround: false,
        velocity: { x: 0, y: vy, z: 0 },
        solidAt: () => false,
      },
    );
    const drag =
      y < 0 ? surfaceSpec.waterVerticalDrag : surfaceSpec.flightVerticalDrag;
    vy = (vy + out.impulse.y) * drag;
    y += vy;
    if (drive.form === "hover") hoverSince ??= tick;
    else expect(hoverSince).toBeUndefined();
  }
  expect(hoverSince).toBeDefined();
  expect(drive.form).toBe("hover");
  expect(y).toBeGreaterThanOrEqual(0);
});

it.each([
  ["forward", FORWARD],
  ["sideways", { ...IDLE, moveX: 1 }],
] as const)("never rests while holding %s against a wall", (_, raw) => {
  const drive = new SuvDrive(0, {});
  let stopped = false;
  for (let tick = 0; tick < 12; tick++) {
    expect(drive.step(raw, { ...context(), tick }).resting).toBe(false);
    stopped ||= drive.speed === 0;
  }
  expect(stopped).toBe(true);
});

it("never rests while braking through zero into reverse", () => {
  const drive = new SuvDrive(0, {});
  drive.step(FORWARD, context());
  expect(drive.speed).toBeGreaterThan(0);
  const reverse = { ...IDLE, moveY: -1 };
  for (let tick = 1; tick <= 2; tick++) {
    const velocity = { x: 0, y: 0, z: drive.speed };
    expect(drive.step(reverse, { ...context(), tick, velocity }).resting).toBe(
      false,
    );
    if (tick === 1) expect(drive.speed).toBe(0);
  }
  expect(drive.speed).toBeLessThan(0);
});

it("waits for a step hop to finish even when stopped on the ground", () => {
  const drive = new SuvDrive(0, {});
  const hop = drive.step(FORWARD, {
    ...context(),
    solidAt: (o) =>
      o.y < 0 || (o.z >= SUV_TRANSFORMING.hitboxFront + 0.1 && o.y < 1),
  });
  expect(hop.impulse.y).toBe(MOTION.oneStepVelocity);
  expect(hop.resting).toBe(false);
  for (let tick = 1; tick < MOTION.stepTicks; tick++) {
    const step = drive.step(IDLE, { ...context(), tick });
    expect(drive.speed).toBe(0);
    expect(step.resting).toBe(tick === MOTION.stepTicks - 1);
  }
});

it("rests under the handbrake only once the sideways slide settles", () => {
  const drive = new SuvDrive(0, {});
  let body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0.1, z: 0 } };
  for (let tick = 0; tick < 100; tick++) {
    const velocity = { ...body.vel, y: 0 };
    const step = drive.step(
      { ...IDLE, jump: true },
      { ...context(), tick, velocity },
    );
    expect(drive.speed).toBe(0);
    expect(step.resting).toBe(
      Math.hypot(velocity.x, velocity.z) < MOTION.restMaxSlide,
    );
    body = engineStep(body, step.impulse, { mu: MOTION.defaultFriction }).body;
  }
  expect(Math.hypot(body.vel.x, body.vel.z)).toBeLessThan(MOTION.restMaxSlide);
});

it("rests on flat ground only in car form without drive demand or movement", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...FORMS),
      fc.boolean(),
      fc.constantFrom(IDLE, FORWARD, { ...IDLE, moveY: -1 }),
      fc.constantFrom(0, 0.8 * MOTION.restMaxSlide, MOTION.restMaxSlide),
      fc.constantFrom(0, 0.8 * MOTION.restMaxSlide, MOTION.restMaxSlide),
      (form, onGround, raw, x, z) => {
        const drive = new SuvDrive(0, { form });
        const step = drive.step(raw, {
          ...context(),
          onGround,
          velocity: { x, y: 0, z },
        });
        const input = groundInputFor(raw, drive.form);
        expect(step.resting).toBe(
          drive.form === "car" &&
            onGround &&
            drive.speed === 0 &&
            input.throttle === 0 &&
            !input.creep &&
            Math.hypot(x, z) < MOTION.restMaxSlide,
        );
      },
    ),
    { examples: [["car", true, IDLE, MOTION.restMaxSlide, 0]] },
  );
});

it("a surface kind lowers its wheels while landing once water or a solid block lies within gearDownHeight below the center or any corner, in any heading", async () => {
  const { gearProbeOffset: d, gearDownHeight } = SCOOTER_TRANSFORMING;
  const spots = [
    [0, 0],
    [d, d],
    [d, -d],
    [-d, d],
    [-d, -d],
  ] as const;
  await fc.assert(
    fc.property(
      fc.integer({ min: -180, max: 179 }),
      fc.constantFrom(...spots),
      fc.integer({ min: 1, max: gearDownHeight }),
      fc.boolean(),
      (yaw, [ahead, side], depth, water) => {
        const spot = localOffset(forward(yaw), ahead, side);
        const hit = (o: Vec3) =>
          o.y === -depth &&
          Math.abs(o.x - spot.x) < 1e-9 &&
          Math.abs(o.z - spot.z) < 1e-9;
        const drive = new ScooterDrive(yaw, { form: "landing" });
        const log = recordSteps(drive);
        drive.step(IDLE, {
          ...context(),
          onGround: false,
          solidAt: () => false,
          waterAt: (o) => o.y < -gearDownHeight,
        });
        expect(log.value("gear_down")).toBe(false);
        drive.step(IDLE, {
          ...context(),
          tick: 1,
          onGround: false,
          solidAt: (o) => !water && hit(o),
          waterAt: (o) => water && hit(o),
        });
        expect(drive.form).toBe("landing");
        expect(log.value("gear_down")).toBe(true);
      },
    ),
  );
});

it("a submerge kind keeps its wheels up while landing over water alone within gearDownHeight", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: -180, max: 179 }),
      fc.integer({ min: 1, max: SUV_TRANSFORMING.gearDownHeight }),
      (yaw, depth) => {
        const drive = new SuvDrive(yaw, { form: "landing" });
        const log = recordSteps(drive);
        drive.step(IDLE, {
          ...context(),
          onGround: false,
          solidAt: () => false,
          waterAt: (o) => o.y <= -depth,
        });
        expect(drive.form).toBe("landing");
        expect(log.value("gear_down")).toBe(false);
      },
    ),
  );
});

const shoreWorld = fc.record({
  surface: fc.integer({ min: -58, max: 315 }),
  depth: fc.integer({ min: 1, max: 1000 }).map((mm) => mm / 1000),
});

function approachShore(
  drive: TransformingDrive,
  { surface, depth }: { surface: number; depth: number },
  rise: number,
  front: number,
) {
  const edge = 20;
  let reachedFaceBeforeJump = false;
  let crossingHeight: number | undefined;
  let jumped = false;
  let y = surface - depth;
  let peak = y;
  const wetRiseImpulses: number[] = [];
  const impulses: number[] = [];
  let body: Body = { pos: { x: 0.5, z: 0.5 }, vel: { x: 0, z: 0 } };
  let vy = 0;
  for (let tick = 0; tick < 160; tick++) {
    const { impulse } = drive.step(FORWARD, {
      ...context(),
      tick,
      location: { ...body.pos, y },
      velocity: { ...body.vel, y: vy },
      onGround: false,
      solidAt: (o) =>
        body.pos.z + o.z >= edge
          ? y + o.y < surface + rise
          : y + o.y < surface - 5,
      waterAt: (o) =>
        body.pos.z + o.z < edge && y + o.y >= surface - 5 && y + o.y < surface,
    });
    impulses.push(impulse.y);
    const wet = body.pos.z < edge && y < surface;
    if (wet) {
      if (vy > 0 && jumped) wetRiseImpulses.push(impulse.y);
      vy = (vy + impulse.y) * WATER_VERTICAL_DRAG;
      y += vy;
    } else {
      y += vy + impulse.y;
      vy = (vy + impulse.y - GRAVITY) * VERTICAL_DRAG;
    }
    if (impulse.y >= MOTION.oneStepVelocity) jumped = true;
    peak = Math.max(peak, y);
    body = engineStep(
      body,
      impulse,
      { mu: WATER_DRAG, drag: wet ? WATER_DRAG : undefined },
      false,
    ).body;
    if (body.pos.z + front >= edge && y < surface + rise) {
      if (!jumped) reachedFaceBeforeJump = true;
      body = { pos: { x: body.pos.x, z: edge - front }, vel: { x: 0, z: 0 } };
    }
    if (body.pos.z >= edge) {
      crossingHeight ??= y - surface;
      if (vy <= 0) break;
    }
  }
  return {
    impulses,
    wetRiseImpulses,
    reachedFaceBeforeJump,
    crossingHeight,
    peak: peak - surface,
  };
}

// Allow a full wet tick of overshoot above the surface, then an unbraked arc.
function levelShorePeakLimit() {
  let vy = MOTION.oneStepVelocity * WATER_VERTICAL_DRAG;
  let height = vy;
  while (vy > 0) {
    height += vy;
    vy = (vy - GRAVITY) * VERTICAL_DRAG;
  }
  return height;
}

it.each([
  [0, MOTION.oneStepVelocity],
  [1, MOTION.stepVelocity],
])("clears shore height +%i with one unbraked jump", async (rise, speed) => {
  await fc.assert(
    fc.property(shoreWorld, (world) => {
      const result = approachShore(
        new ScooterDrive(0, {}),
        world,
        rise,
        SCOOTER_TRANSFORMING.hitboxFront,
      );
      expect(result.reachedFaceBeforeJump).toBe(false);
      expect(
        result.impulses.filter((y) => y >= MOTION.oneStepVelocity),
      ).toEqual([speed]);
      expect(result.wetRiseImpulses.every((y) => y === 0)).toBe(true);
      expect(result.crossingHeight).toBeGreaterThan(rise);
      if (rise === 0)
        expect(result.peak).toBeLessThanOrEqual(levelShorePeakLimit() + 1e-9);
    }),
    { examples: [[{ surface: 63, depth: SCOOTER_TRANSFORMING.floatDraft }]] },
  );
});

it("retries a shore jump when the feet stay wet and stationary", () => {
  const drive = new ScooterDrive(0, {});
  const depth = SCOOTER_TRANSFORMING.floatDraft;
  const ctx: TickContext = {
    ...context(depth),
    onGround: false,
    solidAt: (o) =>
      o.z >= SCOOTER_TRANSFORMING.hitboxFront + 0.1 && o.y < depth,
  };
  for (const tick of [0, 1]) {
    expect(drive.step(FORWARD, { ...ctx, tick }).impulse.y).toBe(
      MOTION.oneStepVelocity,
    );
  }
});

it("holds an upward-moving scooter at the float line without a recent jump", () => {
  const drive = new ScooterDrive(0, {});
  const vy = MOTION.oneStepVelocity * WATER_VERTICAL_DRAG;
  const ctx = {
    ...context(SCOOTER_TRANSFORMING.floatDraft),
    onGround: false,
    velocity: { x: 0, y: vy, z: 0 },
    solidAt: () => false,
  };
  expect(drive.step(FORWARD, ctx).impulse.y).toBeCloseTo(-vy);

  const jump = drive.step(FORWARD, {
    ...ctx,
    tick: 1,
    velocity: { x: 0, y: 0, z: 0 },
    solidAt: (o) =>
      o.z >= SCOOTER_TRANSFORMING.hitboxFront + 0.1 &&
      o.y < SCOOTER_TRANSFORMING.floatDraft,
  });
  expect(jump.impulse.y).toBe(MOTION.oneStepVelocity);
  for (let age = 1; age <= MOTION.stepTicks; age++) {
    const { impulse } = drive.step(FORWARD, { ...ctx, tick: 1 + age });
    expect(impulse.y).toBeCloseTo(age < MOTION.stepTicks ? 0 : -vy);
  }
});

it("reaches a shore two blocks above water without jumping", async () => {
  await fc.assert(
    fc.property(shoreWorld, (world) => {
      const result = approachShore(
        new ScooterDrive(0, {}),
        world,
        2,
        SCOOTER_TRANSFORMING.hitboxFront,
      );
      expect(result.reachedFaceBeforeJump).toBe(true);
      expect(Math.max(...result.impulses)).toBeLessThan(MOTION.oneStepVelocity);
    }),
  );
});

it("keeps submerge car impulses unchanged at all three shores", async () => {
  await fc.assert(
    fc.property(shoreWorld, (world) => {
      for (const rise of [0, 1, 2]) {
        const reference = new TransformingDrive(
          0,
          {},
          { ...surfaceSpec, waterPolicy: testSubmergePolicy() },
          SUV_MOTION,
          SUV_TYRES,
        );
        const run = (drive: TransformingDrive) =>
          approachShore(drive, world, rise, SUV_TRANSFORMING.hitboxFront);
        const actual = run(new SuvDrive(0, {}));
        expect(actual).toEqual(run(reference));
        expect(actual.reachedFaceBeforeJump).toBe(true);
        expect(actual.impulses.every((y) => y === 0)).toBe(true);
      }
    }),
  );
});

it("keeps the ground probe when a submerge car wades toward a level shore", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 499 }), (mm) => {
      const depth = mm / 1000;
      const edge = SUV_TRANSFORMING.hitboxFront + 0.1;
      const drive = new SuvDrive(0, {});
      for (let tick = 0; tick < 40; tick++) {
        const { impulse } = drive.step(FORWARD, {
          ...context(depth),
          tick,
          onGround: true,
          waterAt: (o) => o.z < edge && o.y >= depth - 1 && o.y < depth,
          solidAt: (o) => o.y < (o.z >= edge ? depth : 0),
        });
        expect(impulse.y).not.toBe(MOTION.oneStepVelocity);
        expect(impulse.y).not.toBe(MOTION.stepVelocity);
      }
    }),
  );
});

it("rises without probing a shore more than one block underwater", () => {
  const drive = new ScooterDrive(0, {});
  const depth = 1.25;
  const out = drive.step(FORWARD, {
    ...context(depth),
    onGround: false,
    solidAt: (o) =>
      o.z >= SCOOTER_TRANSFORMING.hitboxFront + 0.1 && o.y < depth,
  });
  expect(out.impulse.y).toBeGreaterThan(0);
  expect(out.impulse.y).toBeLessThan(MOTION.oneStepVelocity);
});
