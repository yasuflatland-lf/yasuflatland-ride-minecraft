import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asVehicleId } from "../../../src/domain/shared/ids";
import {
  dot,
  forward,
  length,
  type Vec3,
} from "../../../src/domain/shared/vec";
import type { NearbyEntity } from "../../../src/domain/vehicle/contact";
import type { RawInput } from "../../../src/domain/vehicle/driveInput";
import {
  createVehicle,
  rebuildVehicle,
} from "../../../src/domain/vehicle/kinds/index";
import { SuvDrive } from "../../../src/domain/vehicle/kinds/suv/drive";
import {
  SUV_MOTION,
  SUV_PROFILE,
  SUV_TYRES,
} from "../../../src/domain/vehicle/kinds/suv/profile";
import {
  SUV_SPEC,
  SUV_TRANSFORMING,
} from "../../../src/domain/vehicle/kinds/suv/spec";
import { stepBank } from "../../../src/domain/vehicle/motion/bank";
import { MOTION } from "../../../src/domain/vehicle/motion/constants";
import {
  type Form,
  verticalImpulse,
} from "../../../src/domain/vehicle/motion/forms";
import type { GroundInput } from "../../../src/domain/vehicle/motion/motion";
import {
  initialMotion,
  stepMediumMotion,
} from "../../../src/domain/vehicle/motion/motion";
import { turnFraction } from "../../../src/domain/vehicle/motion/turn";
import { type TickOutcome, Vehicle } from "../../../src/domain/vehicle/vehicle";
import { yaw } from "../../support/arbitraries";
import { propertyValue, recordSteps } from "../../support/engineCommands";
import {
  type Body,
  engineStep,
  GRAVITY,
  VERTICAL_DRAG,
  WATER_DRAG,
  WATER_VERTICAL_DRAG,
} from "../../support/engineModel";
import { testSubmergePolicy } from "../../support/transforming";
import { waterSensors } from "../../support/waterDepth";

const AIR = SUV_TRANSFORMING.air;
const WATER = testSubmergePolicy().water;

const IDLE: RawInput = { moveX: 0, moveY: 0, jump: false };
const FORWARD: RawInput = { ...IDLE, moveY: 1 };
const FULL_THROTTLE: GroundInput = {
  throttle: 1,
  steer: 0,
  handbrake: false,
  creep: false,
};
const depth = fc.double({ min: SUV_SPEC.carHeight, max: 10, noNaN: true });
const shallowDepth = fc
  .double({ min: 0, max: SUV_SPEC.carHeight, noNaN: true })
  .filter((d) => d < SUV_SPEC.carHeight);
const rawInput = fc.record({
  moveX: fc.double({ min: -1, max: 1, noNaN: true }),
  moveY: fc.double({ min: -1, max: 1, noNaN: true }),
  jump: fc.boolean(),
});

function stepAhead(height: number): (offset: Vec3) => boolean {
  return (offset) =>
    offset.z >= SUV_SPEC.hitboxFront && offset.y >= 0 && offset.y < height;
}

class DiveSim {
  form: Form;
  gravity: boolean;
  bankAngle = 0;
  wheelsDown = true;
  tick = 0;
  y = 0;
  vy = 0;
  body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
  readonly changes: Form[] = [];
  obstacle: (offset: Vec3) => boolean = () => false;
  nearby: () => readonly NearbyEntity[] = () => [];

  constructor(
    readonly surface: number,
    readonly vehicle = createVehicle("suv", asVehicleId("vehicle"), 0),
    form: Form = "car",
  ) {
    this.form = form;
    this.gravity = form === "car";
  }

  get waterDepth(): number {
    return Math.max(0, this.surface - this.y);
  }

  step(input: RawInput | undefined): TickOutcome {
    const out = this.vehicle.tick({
      tick: this.tick++,
      riders: [],
      deckSeatInputs: [],
      testInput: input,
      velocity: { ...this.body.vel, y: this.vy },
      onGround: this.y <= 0,
      ...waterSensors(this.waterDepth),
      blockTypes: () => [],
      solidAt: (offset) => this.y + offset.y < 0 || this.obstacle(offset),
      nearby: this.nearby,
    });
    const form = propertyValue(out.stepCommands, "form") as Form | undefined;
    if (form) {
      this.changes.push(form);
      this.form = form;
    }
    const gear = propertyValue(out.stepCommands, "gear_down");
    if (typeof gear === "boolean") this.wheelsDown = gear;
    const bank = propertyValue(out.stepCommands, "bank");
    if (typeof bank === "number") this.bankAngle = bank;
    for (const command of out.stepCommands)
      if (command.type === "triggerEvent")
        this.gravity = command.name === "gravity_on";
    const underwater = this.form === "submarine";
    this.body = engineStep(
      this.body,
      { x: out.impulse.x, z: out.impulse.z },
      { mu: MOTION.defaultFriction, drag: underwater ? WATER_DRAG : undefined },
      this.y <= 0,
    ).body;
    const gravity = this.gravity ? GRAVITY : 0;
    let vy = this.vy + out.impulse.y - gravity;
    this.y += vy;
    if (this.y <= 0) {
      this.y = 0;
      vy = 0;
    }
    this.vy = vy * (underwater ? WATER_VERTICAL_DRAG : VERTICAL_DRAG);
    return out;
  }

  run(input: RawInput | undefined, ticks: number): void {
    for (let i = 0; i < ticks; i++) this.step(input);
  }
}

describe("Vehicle as a submarine", () => {
  it("enters submarine once and holds depth on a submerged floor without ping-pong", async () => {
    await fc.assert(
      fc.property(depth, yaw, (d, heading) => {
        const sim = new DiveSim(
          d,
          createVehicle("suv", asVehicleId("vehicle"), heading),
        );
        sim.run(IDLE, 300);
        expect(sim.changes).toEqual(["submarine"]);
        expect(sim.form).toBe("submarine");
        expect(sim.y).toBe(0);
      }),
    );
  });

  it("keeps a car in water shallower than its roof", async () => {
    await fc.assert(
      fc.property(shallowDepth, (d) => {
        const sim = new DiveSim(d);
        sim.run(IDLE, 100);
        expect(sim.changes).toEqual([]);
        expect(sim.form).toBe("car");
      }),
    );
  });

  it("levels off at water speed and coasts without reversing when the stick is pulled back", async () => {
    await fc.assert(
      fc.property(yaw, (heading) => {
        const sim = new DiveSim(
          100,
          createVehicle("suv", asVehicleId("vehicle"), heading),
        );
        sim.y = 50;
        sim.run(FORWARD, 100);
        expect(length(sim.body.vel)).toBeCloseTo(SUV_SPEC.maxWaterSpeed, 6);
        for (let i = 0; i < 100; i++) {
          sim.step({ ...IDLE, moveY: -1 });
          expect(
            dot(sim.body.vel, forward(sim.vehicle.yaw)),
          ).toBeGreaterThanOrEqual(-1e-9);
          expect(length(sim.body.vel)).toBeLessThanOrEqual(
            SUV_SPEC.maxWaterSpeed + 1e-9,
          );
        }
        expect(length(sim.body.vel)).toBeCloseTo(0, 6);
      }),
    );
  });

  it("holds depth with idle input, rises with Jump, and sinks with the stick", async () => {
    await fc.assert(
      fc.property(depth, (d) => {
        const sim = new DiveSim(
          100,
          rebuildVehicle("suv", asVehicleId("vehicle"), 0, [], {
            form: "submarine",
          }),
          "submarine",
        );
        sim.y = 100 - d;
        sim.vy = -0.1;
        sim.run(IDLE, 50);
        expect(sim.waterDepth).toBeCloseTo(d, 6);
        sim.step({ ...IDLE, jump: true });
        expect(sim.vy).toBeCloseTo(SUV_SPEC.maxClimb, 6);
        sim.step({ ...IDLE, moveY: -1 });
        expect(sim.vy).toBeCloseTo(-SUV_SPEC.maxClimb, 6);
      }),
    );
  });

  it("rises without a driver and settles at the float line without becoming hover or car", async () => {
    await fc.assert(
      fc.property(depth, (d) => {
        const sim = new DiveSim(d);
        const first = sim.step(undefined);
        expect(first.impulse.y).toBeGreaterThan(0);
        sim.run(undefined, 400);
        expect(sim.waterDepth).toBeCloseTo(SUV_SPEC.floatDraft, 6);
        expect(sim.vy).toBeCloseTo(0, 6);
        expect(sim.changes).toEqual(["submarine"]);
        expect(sim.y).toBeGreaterThan(0);
      }),
    );
  });

  it("rises for a clear one- or two-block step only while throttling forward", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(1, 2), fc.boolean(), (height, ground) => {
        const sim = new DiveSim(100);
        sim.y = ground ? 0 : 50;
        sim.obstacle = stepAhead(height);
        sim.step(IDLE);
        expect(sim.vy).toBe(0);
        const rising = sim.step(FORWARD);
        expect(sim.vy).toBeCloseTo(SUV_SPEC.maxClimb, 6);
        expect(rising.impulse.y).toBeGreaterThan(0);
        sim.obstacle = () => false;
        sim.vy = 0;
        sim.step(FORWARD);
        expect(sim.vy).toBe(0);
        sim.obstacle = stepAhead(height);
        sim.y = 50;
        sim.step({ ...IDLE, moveY: -1 });
        expect(sim.vy).toBeCloseTo(-SUV_SPEC.maxClimb, 6);
      }),
    );
  });

  it("rises for a step that stands less than half a block above its floating feet", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 0.49, noNaN: true }),
        (stepTop) => {
          const sim = new DiveSim(100);
          sim.y = 50;
          sim.obstacle = (offset) =>
            offset.z >= SUV_SPEC.hitboxFront && offset.y < stepTop;
          sim.step(IDLE);
          sim.step(FORWARD);
          expect(sim.vy).toBeCloseTo(SUV_SPEC.maxClimb, 6);
        },
      ),
    );
  });

  it("never rises at full throttle over a flat floor at or less than half a block below its feet", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.49, noNaN: true }),
        yaw,
        (gap, heading) => {
          const sim = new DiveSim(
            100,
            rebuildVehicle("suv", asVehicleId("vehicle"), heading, [], {
              form: "submarine",
            }),
            "submarine",
          );
          sim.y = gap;
          for (let i = 0; i < 60; i++) {
            sim.step(FORWARD);
            expect(sim.vy).toBeCloseTo(0, 12);
            expect(sim.y).toBeCloseTo(gap, 12);
          }
        },
      ),
    );
  });

  it("climbs a shore step fixed in the world from any fractional float height", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.05, max: 0.95, noNaN: true }), (below) => {
        const stepTop = 51;
        const sim = new DiveSim(100);
        sim.y = stepTop - below;
        sim.obstacle = (offset) =>
          offset.z >= SUV_SPEC.hitboxFront && sim.y + offset.y < stepTop;
        sim.run(FORWARD, 40);
        expect(sim.y).toBeGreaterThanOrEqual(stepTop);
      }),
    );
  });

  it("looks ahead at least stepMinSpeed's distance when rising from a near stop", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.4, max: 0.85, noNaN: true }), (face) => {
        const sim = new DiveSim(100);
        sim.y = 50;
        sim.obstacle = (offset) =>
          offset.z >= SUV_SPEC.hitboxFront + face &&
          offset.y >= 0 &&
          offset.y < 1;
        sim.step(IDLE);
        sim.step(FORWARD);
        expect(sim.vehicle.speed).toBeLessThan(MOTION.stepMinSpeed);
        expect(sim.vy).toBeCloseTo(SUV_SPEC.maxClimb, 6);
      }),
    );
  });

  it("does not rise for a step while still rolling backward from reverse", () => {
    const land = new DiveSim(0);
    land.run({ ...IDLE, moveY: -1 }, 30);
    expect(land.vehicle.speed).toBeLessThan(0);
    const sim = new DiveSim(100, land.vehicle);
    sim.body = land.body;
    sim.obstacle = stepAhead(1);
    let reversingTicks = 0;
    for (let i = 0; i < 100 && sim.vy === 0; i++) {
      sim.step(FORWARD);
      if (sim.vehicle.speed < 0) {
        reversingTicks++;
        expect(sim.vy).toBe(0);
      }
    }
    expect(reversingTicks).toBeGreaterThan(0);
    expect(sim.vehicle.speed).toBeGreaterThanOrEqual(0);
    expect(sim.vy).toBeCloseTo(SUV_SPEC.maxClimb, 6);
  });

  it("caps speed at water speed so a released throttle slows down at once", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), {
          minLength: 1,
          maxLength: 150,
        }),
        (throttles) => {
          const sim = new DiveSim(1000);
          sim.y = 500;
          for (const moveY of throttles) {
            sim.step({ ...IDLE, moveY });
            expect(sim.vehicle.speed).toBeLessThanOrEqual(
              SUV_SPEC.maxWaterSpeed,
            );
          }
          sim.run(FORWARD, 100);
          expect(sim.vehicle.speed).toBe(SUV_SPEC.maxWaterSpeed);
          let previous = length(sim.body.vel);
          for (let i = 0; i < 5; i++) {
            sim.step(IDLE);
            const now = length(sim.body.vel);
            expect(now).toBeLessThan(previous);
            previous = now;
          }
        },
      ),
    );
  });

  it("still rises while a shore step stops it, as a step jump does on the ground", () => {
    const sim = new DiveSim(100);
    sim.obstacle = stepAhead(1);
    sim.run(FORWARD, 30);
    sim.y = 0;
    sim.vy = 0;
    sim.body.vel = { x: 0, z: 0 };
    sim.step(FORWARD);
    expect(sim.vehicle.speed).toBeLessThan(MOTION.stepMinSpeed);
    expect(sim.vy).toBeCloseTo(SUV_SPEC.maxClimb, 6);
  });

  // The submarine rolls into turns like the hover form (ADR 0044), within the
  // same limit.
  it("keeps its bank within maxBank, gear down, and horizontal speed bounded throughout random dive controls", async () => {
    await fc.assert(
      fc.property(
        fc.array(rawInput, { minLength: 1, maxLength: 200 }),
        (inputs) => {
          const drive = new SuvDrive(0, {});
          const log = recordSteps(drive);
          const sim = new DiveSim(
            1000,
            new Vehicle(asVehicleId("vehicle"), SUV_PROFILE, drive),
          );
          sim.y = 500;
          let sent: number | undefined;
          let intermediateChanges = 0;
          const controls = [
            ...Array<RawInput>(40).fill(FORWARD),
            ...Array<RawInput>(12).fill({ ...FORWARD, moveX: 1 }),
            ...Array<RawInput>(12).fill(FORWARD),
            ...inputs,
          ];
          for (const input of controls) {
            const before = drive.yaw;
            const out = sim.step(input);
            const bankNow = log.number("bank");
            expect(bankNow).toBe(
              stepBank(
                sent ?? 0,
                turnFraction(before, drive.yaw, SUV_MOTION.turnRate),
                drive.form,
                SUV_TRANSFORMING.bank,
              ),
            );
            expect(Math.abs(bankNow)).toBeLessThanOrEqual(
              SUV_SPEC.maxBank + 1e-9,
            );
            expect(sim.wheelsDown).toBe(true);
            const bank = propertyValue(out.stepCommands, "bank");
            if (bankNow !== sent) {
              expect(bank).toBe(bankNow);
              if (Math.abs(bankNow) > 0 && Math.abs(bankNow) < SUV_SPEC.maxBank)
                intermediateChanges++;
            }
            if (typeof bank === "number") sent = bank;
            expect(
              propertyValue(out.stepCommands, "gear_down") === undefined ||
                propertyValue(out.stepCommands, "gear_down"),
            ).toBe(true);
            expect(length(sim.body.vel)).toBeLessThanOrEqual(
              SUV_SPEC.maxWaterSpeed + 1e-9,
            );
            expect(Math.abs(sim.vy)).toBeLessThanOrEqual(
              SUV_SPEC.maxClimb + 1e-9,
            );
          }
          expect(intermediateChanges).toBeGreaterThan(1);
        },
      ),
    );
  });

  // Unlike hover, a banked submarine does not sink: buoyancy and the climb
  // input set its vertical speed (ADR 0044).
  it("banks into a turn under water, keeps its depth, and levels out after", () => {
    const sim = new DiveSim(1000);
    sim.y = 500;
    sim.run(FORWARD, 40);
    expect(sim.form).toBe("submarine");
    const depth = sim.y;
    sim.run({ ...FORWARD, moveX: 1 }, 20);
    expect(sim.bankAngle).toBeLessThan(-SUV_SPEC.maxBank / 2);
    expect(Math.abs(sim.y - depth)).toBeLessThan(0.05);
    sim.run(FORWARD, 20);
    expect(sim.bankAngle).toBe(0);
  });

  it("breaches into hover with Jump held and becomes a car on a shallow shore", async () => {
    const sim = new DiveSim(5);
    sim.run({ ...IDLE, jump: true }, 30);
    expect(sim.changes).toEqual(["submarine", "hover"]);
    expect(sim.form).toBe("hover");

    await fc.assert(
      fc.property(shallowDepth, (d) => {
        const beached = new DiveSim(
          d,
          rebuildVehicle("suv", asVehicleId("vehicle"), 0, [], {
            form: "submarine",
          }),
          "submarine",
        );
        beached.step(IDLE);
        expect(beached.changes).toEqual(["car"]);
      }),
    );
  });

  it("keeps ram damage enabled and lowers speed when a wall stops it", () => {
    const sim = new DiveSim(100);
    sim.run(FORWARD, 60);
    sim.nearby = () => [{ id: "mob", offset: { x: 0, y: 0, z: 1.5 } }];
    expect(sim.step(FORWARD).hits).toHaveLength(1);
    sim.body.vel = { x: 0, z: 0 };
    const stopped = sim.step(FORWARD);
    expect(stopped.hits).toEqual([]);
    expect(sim.vehicle.speed).toBe(0);
  });
});

describe("Motion medium contract", () => {
  it("uses water drag for the per-axis wall threshold", async () => {
    await fc.assert(
      fc.property(fc.boolean(), (onX) => {
        const expected = onX ? { x: 1, z: 0 } : { x: 0, z: 1 };
        // Between the air and water wall thresholds, only air applies the wall speed.
        const kept = ((AIR.drag + WATER.drag) / 2) * MOTION.blockedRatio;
        const velocity = { x: expected.x * kept, z: expected.z * kept };
        const state = {
          ...initialMotion(onX ? -90 : 0),
          speed: SUV_SPEC.maxWaterSpeed,
          mediumExpected: expected,
        };
        const water = stepMediumMotion(
          state,
          FULL_THROTTLE,
          velocity,
          WATER,
          SUV_MOTION,
          SUV_TYRES.creepSpeed,
        );
        expect(water.state.speed).toBe(SUV_SPEC.maxWaterSpeed);
        expect(dot(water.impulse, water.forward)).toBeCloseTo(
          SUV_SPEC.maxWaterSpeed / WATER.drag - kept,
          12,
        );
        const air = stepMediumMotion(
          state,
          FULL_THROTTLE,
          velocity,
          AIR,
          SUV_MOTION,
          SUV_TYRES.creepSpeed,
        );
        expect(air.state.speed).toBeCloseTo(kept, 12);
        expect(dot(air.impulse, air.forward)).toBeCloseTo(
          kept / AIR.drag - kept,
          12,
        );

        const stopped = stepMediumMotion(
          state,
          FULL_THROTTLE,
          { x: 0, z: 0 },
          WATER,
          SUV_MOTION,
          SUV_TYRES.creepSpeed,
        );
        expect(stopped.state.speed).toBe(0);
        expect(Math.hypot(stopped.impulse.x, stopped.impulse.z)).toBe(0);
      }),
    );
  });

  it("pre-divides vertical impulses by the supplied water and air drag", async () => {
    await fc.assert(
      fc.property(
        fc.double({
          min: -SUV_SPEC.maxClimb,
          max: SUV_SPEC.maxClimb,
          noNaN: true,
        }),
        fc.double({ min: -1, max: 1, noNaN: true }),
        (target, observed) => {
          expect(
            (observed +
              verticalImpulse(target, observed, WATER_VERTICAL_DRAG)) *
              WATER_VERTICAL_DRAG,
          ).toBeCloseTo(target, 12);
          expect(
            (observed +
              verticalImpulse(target, observed, SUV_SPEC.flightVerticalDrag)) *
              SUV_SPEC.flightVerticalDrag,
          ).toBeCloseTo(target, 12);
        },
      ),
    );
  });
});
