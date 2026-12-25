import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asVehicleId } from "../../../src/domain/shared/ids";
import {
  dot,
  forward,
  leftOf,
  rightOf,
  type Vec2,
  type Vec3,
} from "../../../src/domain/shared/vec";
import type { RawInput } from "../../../src/domain/vehicle/driveInput";
import { CAMPER_SPEC } from "../../../src/domain/vehicle/kinds/camper/spec";
import {
  createVehicle,
  profileOf,
  rebuildVehicle,
} from "../../../src/domain/vehicle/kinds/index";
import { SuvDrive } from "../../../src/domain/vehicle/kinds/suv/drive";
import {
  SUV_MOTION,
  SUV_PROFILE,
} from "../../../src/domain/vehicle/kinds/suv/profile";
import {
  SUV_SPEC,
  SUV_TRANSFORMING,
} from "../../../src/domain/vehicle/kinds/suv/spec";
import { stepBank } from "../../../src/domain/vehicle/motion/bank";
import type { Form } from "../../../src/domain/vehicle/motion/forms";
import { turnFraction } from "../../../src/domain/vehicle/motion/turn";
import { seatIndex } from "../../../src/domain/vehicle/seats";
import { SPEC } from "../../../src/domain/vehicle/spec";
import {
  type RiderView,
  type TickOutcome,
  Vehicle,
} from "../../../src/domain/vehicle/vehicle";
import { defined } from "../../support/defined";
import { propertyValue, recordSteps } from "../../support/engineCommands";
import { AIR_DRAG, GRAVITY, VERTICAL_DRAG } from "../../support/engineModel";
import { riderView } from "../../support/riders";
import { waterSensors } from "../../support/waterDepth";

const GROUND_FRICTION = 0.688;
const IDLE: RawInput = { moveX: 0, moveY: 0, jump: false };
const FORWARD: RawInput = { moveX: 0, moveY: 1, jump: false };

function seatOffset(
  positions: readonly { x: number; z: number }[],
  yaw: number,
  seat: number,
): Vec2 {
  const f = forward(yaw);
  const l = leftOf(f);
  const s = defined(positions[seat], `seat ${seat}`);
  return { x: l.x * s.x + f.x * s.z, z: l.z * s.x + f.z * s.z };
}

/**
 * One vehicle driven by test input over flat ground at y = 0. Gravity follows
 * the form the vehicle reports, as the yasu_ride:weightless component group
 * does in game.
 */
class FlightSim {
  tick = 0;
  y = 0;
  vy = 0;
  vel: Vec2 = { x: 0, z: 0 };
  gravity: boolean;
  form: Form;
  wheelsDown = true;
  bankAngle = 0;
  readonly changes: Form[] = [];
  /** Each landing gear change with the height it happened at. */
  readonly gearYs: [boolean, number][] = [];
  /** Riders by seat; the seat-0 rider gets the step's input, the others idle. */
  riders: { id: string; seat: number; offset?: Vec2 }[] = [];

  constructor(
    readonly vehicle: Vehicle = createVehicle("suv", asVehicleId("car"), 0),
    form: Form = "car",
  ) {
    this.form = form;
    this.gravity = form === "car";
    this.wheelsDown = form === "car";
  }

  get onGround(): boolean {
    return this.y <= 0;
  }

  private horizontalDrag(): number {
    if (!this.gravity) return SUV_SPEC.flightDrag;
    return this.onGround ? GROUND_FRICTION : AIR_DRAG;
  }

  step(input: RawInput | undefined): TickOutcome {
    const yaw = this.vehicle.yaw;
    const seats = profileOf(this.vehicle.kind).seats.positions;
    const riders: RiderView[] = this.riders.map((r) =>
      riderView(r.id, {
        seat: seatIndex(r.seat),
        offset: r.offset ?? seatOffset(seats, yaw, r.seat),
        yaw,
        raw: r.seat === 0 ? (input ?? IDLE) : IDLE,
      }),
    );
    const out = this.vehicle.tick({
      deckSeatInputs: [],
      tick: this.tick++,
      riders,
      testInput: riders.length > 0 ? undefined : input,
      velocity: { ...this.vel, y: this.vy },
      onGround: this.onGround,
      ...waterSensors(),
      blockTypes: () => [],
      // The ground is solid below y = 0.
      solidAt: (offset) => this.y + offset.y < 0,
      nearby: () => [],
    });
    const gearDown = propertyValue(out.stepCommands, "gear_down");
    if (typeof gearDown === "boolean") {
      this.gearYs.push([gearDown, this.y]);
      this.wheelsDown = gearDown;
    }
    const bank = propertyValue(out.stepCommands, "bank");
    if (typeof bank === "number") this.bankAngle = bank;
    const form = propertyValue(out.stepCommands, "form") as Form | undefined;
    if (form) {
      this.changes.push(form);
      this.form = form;
    }
    for (const command of out.stepCommands)
      if (command.type === "triggerEvent")
        this.gravity = command.name === "gravity_on";
    const drag = this.horizontalDrag();
    this.vel = {
      x: (this.vel.x + out.impulse.x) * drag,
      z: (this.vel.z + out.impulse.z) * drag,
    };
    let vy = this.vy + out.impulse.y - (this.gravity ? GRAVITY : 0);
    this.y += vy;
    if (this.y <= 0) {
      this.y = 0;
      vy = 0;
    }
    this.vy = vy * VERTICAL_DRAG;
    return out;
  }

  run(input: RawInput | undefined, ticks: number): void {
    for (let i = 0; i < ticks; i++) this.step(input);
  }

  /** Two Jump presses two ticks apart. */
  doubleTap(base: RawInput = IDLE): void {
    const pressed = { ...base, jump: true };
    this.step(pressed);
    this.step(base);
    this.step(pressed);
    this.step(base);
  }
}

function flyingSim(): FlightSim {
  const sim = new FlightSim();
  sim.doubleTap();
  sim.run(IDLE, SUV_SPEC.takeoffTicks);
  expect(sim.form).toBe("hover");
  return sim;
}

describe("Vehicle in flight (ADR 0021)", () => {
  it("ignores the controls during takeoff", async () => {
    await fc.assert(
      fc.property(
        fc.record({
          moveX: fc.double({ min: -1, max: 1, noNaN: true }),
          moveY: fc.double({ min: -1, max: 1, noNaN: true }),
          jump: fc.boolean(),
        }),
        (input) => {
          const held = new FlightSim();
          const idle = new FlightSim();
          for (const sim of [held, idle]) {
            sim.run(FORWARD, 20);
            sim.doubleTap(FORWARD);
          }
          expect(held.form).toBe("takeoff");
          expect(held.vehicle.speed).toBeGreaterThan(0);
          let ticks = 0;
          for (; ticks <= SUV_SPEC.takeoffTicks; ticks++) {
            held.step(input);
            idle.step(IDLE);
            if (held.form !== "takeoff") break;
            expect(held.vehicle.speed).toBe(idle.vehicle.speed);
            expect(held.vehicle.yaw).toBe(idle.vehicle.yaw);
          }
          expect(ticks).toBeGreaterThan(0);
          expect(held.form).toBe("hover");
        },
      ),
    );
  });

  it("does not count driverless ticks as a Jump press", async () => {
    await fc.assert(
      fc.property(
        // The press comes within doubleTapTicks of every driverless tick, so
        // a driverless tick read as a Jump press would always pair with it.
        fc
          .integer({ min: 1, max: SUV_SPEC.doubleTapTicks - 1 })
          .chain((driverless) =>
            fc.tuple(
              fc.constant(driverless),
              fc.integer({ min: 1, max: SUV_SPEC.doubleTapTicks - driverless }),
            ),
          ),
        ([driverless, idle]) => {
          const sim = new FlightSim();
          sim.run(undefined, driverless);
          sim.run(IDLE, idle);
          sim.step({ ...IDLE, jump: true });
          sim.run(IDLE, SUV_SPEC.takeoffTicks);
          expect(sim.changes).toEqual([]);
          expect(sim.form).toBe("car");
        },
      ),
    );
  });

  it("takes off on a double tap and rises about 1.5 blocks before flying", () => {
    const sim = new FlightSim();
    sim.doubleTap();
    sim.run(IDLE, SUV_SPEC.takeoffTicks + 5);
    expect(sim.changes).toEqual(["takeoff", "hover"]);
    expect(sim.y).toBeGreaterThan(1.2);
    expect(sim.y).toBeLessThan(1.8);
  });

  it("holds altitude while cruising with a level view and reaches max speed", () => {
    const sim = flyingSim();
    const y0 = sim.y;
    sim.run(FORWARD, 100);
    expect(Math.abs(sim.y - y0)).toBeLessThan(1e-6);
    expect(Math.hypot(sim.vel.x, sim.vel.z)).toBeGreaterThan(
      SUV_SPEC.maxSpeed * 0.95,
    );
  });

  it("climbs while Jump is held and sinks while the stick is pulled back (ADR 0032)", () => {
    const sim = flyingSim();
    sim.run(FORWARD, 50);
    const y0 = sim.y;
    sim.run({ ...FORWARD, jump: true }, 20);
    expect(sim.y).toBeGreaterThan(y0 + 5);
    const y1 = sim.y;
    const v1 = sim.vehicle.speed;
    sim.run({ moveX: 0, moveY: -1, jump: false }, 10);
    expect(sim.y).toBeLessThan(y1 - 2);
    // The car coasts under drag alone; read as a brake, the pulled-back stick
    // would shed 10 * SUV_SPEC.brake instead.
    expect(v1 - sim.vehicle.speed).toBeCloseTo(10 * SUV_SPEC.drag, 6);
  });

  it("climbs on held Jump while hovering in place (ADR 0032)", () => {
    const sim = flyingSim();
    const y0 = sim.y;
    sim.run({ ...IDLE, jump: true }, 20);
    expect(sim.y).toBeGreaterThan(y0 + 5);
    expect(sim.form).toBe("hover");
  });

  it("lands on a second double tap and turns gravity back on when it touches down", () => {
    const sim = flyingSim();
    sim.doubleTap();
    expect(sim.changes.at(-1)).toBe("landing");
    sim.run(IDLE, 40);
    expect(sim.changes.slice(-2)).toEqual(["landing", "car"]);
    expect(sim.y).toBe(0);
    expect(sim.gravity).toBe(true);
  });

  it("lowers the wheels before touchdown when landing from high up (ADR 0033)", () => {
    const sim = flyingSim();
    sim.run({ ...IDLE, jump: true }, 30);
    sim.run(IDLE, 10);
    expect(sim.wheelsDown).toBe(false);
    sim.doubleTap();
    sim.run(IDLE, 100);
    expect(sim.form).toBe("car");
    expect(sim.gearYs.map(([down]) => down)).toEqual([true, false, true]);
    const [, y] = sim.gearYs.at(-1) ?? [true, 0];
    expect(y).toBeGreaterThan(SUV_SPEC.gearDownHeight - 1);
    expect(y).toBeLessThanOrEqual(SUV_SPEC.gearDownHeight);
  });

  it("returns to the ground when it sinks onto it in flight (ADR 0034)", () => {
    const sim = flyingSim();
    sim.run({ moveX: 0, moveY: -1, jump: false }, 20);
    expect(sim.changes.slice(-1)).toEqual(["car"]);
    expect(sim.changes).not.toContain("landing");
    expect(sim.gravity).toBe(true);
    expect(sim.y).toBe(0);
    expect(sim.wheelsDown).toBe(true);
    expect(sim.gearYs.at(-1)?.[0]).toBe(true);
  });

  it("keeps flying without reporting a change when rebuilt in flight", () => {
    const sim = new FlightSim(
      rebuildVehicle("suv", asVehicleId("car"), 0, [], { form: "hover" }),
      "hover",
    );
    sim.y = 5;
    sim.run(FORWARD, 20);
    expect(sim.changes).toEqual([]);
    expect(sim.y).toBeCloseTo(5, 6);
  });

  it("rams a target at most once when it flies into a wall with the throttle held", () => {
    const sim = flyingSim();
    sim.run(FORWARD, 60);
    const f = forward(sim.vehicle.yaw);
    let hits = 0;
    for (let i = 0; i < 40; i++) {
      const out = sim.vehicle.tick({
        deckSeatInputs: [],
        tick: sim.tick++,
        riders: [],
        testInput: FORWARD,
        velocity: { x: 0, y: 0, z: 0 },
        onGround: false,
        ...waterSensors(),
        blockTypes: () => [],
        solidAt: () => false,
        nearby: () => [
          {
            id: "mob",
            offset: { x: f.x * 1.5, y: 0, z: f.z * 1.5 },
          },
        ],
      });
      hits += out.hits.length;
      if (i > 0) expect(out.hits).toEqual([]);
    }
    expect(hits).toBeLessThanOrEqual(1);
    expect(Math.abs(sim.vehicle.speed)).toBeLessThanOrEqual(SPEC.ramMinSpeed);
  });
});

describe("Vehicle banking (ADR 0026)", () => {
  const rawInput = fc.record({
    moveX: fc.double({ min: -1, max: 1, noNaN: true }),
    moveY: fc.double({ min: -1, max: 1, noNaN: true }),
    jump: fc.boolean(),
  });

  it("sends every changed bank angle and bounds the drive bank throughout random hover controls", async () => {
    await fc.assert(
      fc.property(
        fc.array(rawInput, { minLength: 1, maxLength: 200 }),
        fc.constantFrom(-1, 1),
        (inputs, steer) => {
          const drive = new SuvDrive(0, { form: "hover" });
          const log = recordSteps(drive);
          const sim = new FlightSim(
            new Vehicle(asVehicleId("car"), SUV_PROFILE, drive),
            "hover",
          );
          sim.y = 1000;
          let sent: number | undefined;
          let intermediateChanges = 0;
          const controls = [
            ...Array<RawInput>(40).fill(FORWARD),
            ...Array<RawInput>(20).fill({ ...FORWARD, moveX: steer }),
            ...Array<RawInput>(20).fill(FORWARD),
            ...inputs,
          ];
          for (const [tick, input] of controls.entries()) {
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
            if (tick === 59) expect(Math.sign(bankNow)).toBe(-steer);
            if (tick === 79) expect(bankNow).toBe(0);
            expect(Math.abs(bankNow)).toBeLessThanOrEqual(
              SUV_SPEC.maxBank + 1e-9,
            );
            const bank = propertyValue(out.stepCommands, "bank");
            if (bankNow !== sent) {
              expect(bank).toBe(bankNow);
              if (Math.abs(bankNow) > 0 && Math.abs(bankNow) < SUV_SPEC.maxBank)
                intermediateChanges++;
            }
            if (typeof bank === "number") sent = bank;
          }
          expect(intermediateChanges).toBeGreaterThan(1);
        },
      ),
    );
  });

  function flying(): FlightSim {
    const sim = new FlightSim(
      rebuildVehicle("suv", asVehicleId("car"), 0, [], { form: "hover" }),
      "hover",
    );
    sim.y = 10;
    return sim;
  }

  function bankOver(sim: FlightSim, input: RawInput, ticks: number): number[] {
    const banks: number[] = [];
    for (let i = 0; i < ticks; i++) {
      sim.step(input);
      banks.push(sim.bankAngle);
    }
    return banks;
  }

  it("loses altitude while banked and holds it in level flight", () => {
    const sim = flying();
    bankOver(sim, FORWARD, 40);
    const level = sim.y;
    bankOver(sim, FORWARD, 40);
    expect(Math.abs(sim.y - level)).toBeLessThan(0.05);
    bankOver(sim, { ...FORWARD, moveX: 1 }, 40);
    expect(sim.y).toBeLessThan(level - 0.5);
  });

  it("stays level while steering on the ground", async () => {
    await fc.assert(
      fc.property(
        fc.array(rawInput, { minLength: 1, maxLength: 80 }),
        fc.constantFrom(-1, 1),
        (inputs, steer) => {
          const drive = new SuvDrive(0, {});
          const log = recordSteps(drive);
          const sim = new FlightSim(
            new Vehicle(asVehicleId("car"), SUV_PROFILE, drive),
          );
          sim.run(FORWARD, 20);
          const before = drive.yaw;
          expect(log.number("bank")).toBe(0);
          const controls = [
            ...Array<RawInput>(20).fill({ ...FORWARD, moveX: steer }),
            ...inputs.map((input) => ({ ...input, jump: false })),
          ];
          for (const [tick, input] of controls.entries()) {
            sim.step(input);
            if (tick === 19) expect(drive.yaw).not.toBe(before);
            expect(log.number("bank")).toBe(0);
            expect(sim.bankAngle).toBe(0);
          }
        },
      ),
    );
  });
});

describe("Vehicle landing gear (ADR 0033)", () => {
  /** One airborne tick of a vehicle rebuilt mid-landing. */
  function landOnce(yaw: number, solidAt: (offset: Vec3) => boolean) {
    const drive = new SuvDrive(yaw, { form: "landing" });
    const out = drive.step(undefined, {
      deckSeatInputs: [],
      tick: 0,
      velocity: { x: 0, y: 0, z: 0 },
      onGround: false,
      ...waterSensors(),
      blockTypes: () => [],
      solidAt,
    });
    return propertyValue(out.commands, "gear_down");
  }

  it("starts with the wheels down when placed", () => {
    const sim = new FlightSim(
      new Vehicle(asVehicleId("car"), SUV_PROFILE, new SuvDrive(0, {})),
    );
    expect(propertyValue(sim.step(IDLE).stepCommands, "gear_down")).toBe(true);
  });

  it("lowers the wheels while landing over ground within gearDownHeight under the center or any corner, and keeps them up over deeper ground, in any heading", async () => {
    const d = SUV_SPEC.gearProbeOffset;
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
        fc.option(fc.integer({ min: 1, max: SUV_SPEC.gearDownHeight + 1 }), {
          nil: undefined,
        }),
        (yaw, [ahead, side], depth) => {
          const f = forward(yaw);
          const r = rightOf(f);
          const gearDown = landOnce(
            yaw,
            // A one-block slab 0.4 blocks around one probe spot, `depth` blocks down.
            (o) =>
              depth !== undefined &&
              Math.abs(dot(o, f) - ahead) <= 0.4 &&
              Math.abs(dot(o, r) - side) <= 0.4 &&
              o.y <= -depth &&
              o.y > -depth - 1,
          );
          const near = depth !== undefined && depth <= SUV_SPEC.gearDownHeight;
          expect(gearDown).toBe(near);
        },
      ),
    );
  });
});

const TAKEOFF_TICKS: Record<"suv" | "camper", number> = {
  suv: SUV_SPEC.takeoffTicks,
  camper: CAMPER_SPEC.takeoffTicks,
};
const HOLD_JUMP: RawInput = { ...IDLE, jump: true };

function riddenFlyingSim(
  kind: "suv" | "camper",
  extra: { id: string; seat: number }[] = [],
  qSeat = 1,
): FlightSim {
  const sim = new FlightSim(createVehicle(kind, asVehicleId("car"), 0));
  sim.riders = [{ id: "P", seat: 0 }, { id: "Q", seat: qSeat }, ...extra];
  sim.doubleTap();
  sim.run(IDLE, TAKEOFF_TICKS[kind]);
  expect(sim.form).toBe("hover");
  return sim;
}

describe("Driver handover in flight (ADR 0078)", () => {
  it.each(["car", "hover"] as const)(
    "requires two taps by the new SUV driver in %s",
    (form) => {
      const sim = form === "car" ? new FlightSim() : flyingSim();
      sim.tick = 101;
      sim.riders = [
        { id: "P2", seat: 0 },
        { id: "P1", seat: 1 },
      ];
      sim.step(IDLE);
      sim.step(HOLD_JUMP);
      sim.riders = [{ id: "P1", seat: 1 }];
      sim.run(undefined, 3);
      sim.riders = [{ id: "P1", seat: 0 }];
      sim.step(HOLD_JUMP);
      expect(sim.form).toBe(form);
      sim.step(IDLE);
      sim.step(HOLD_JUMP);
      expect(sim.form).toBe(form === "car" ? "takeoff" : "landing");
    },
  );

  for (const kind of ["suv", "camper"] as const) {
    it(`keeps hovering while a passenger moves up within the handover ticks, and the new driver climbs (${kind})`, async () => {
      await fc.assert(
        fc.property(
          fc.integer({ min: 0, max: SPEC.driverHandoverTicks + 5 }),
          // A camper rider in seat 1 moves up at once (ADR 0120), so nobody
          // moves up only when the one who stays sits in the rear.
          kind === "camper" ? fc.constant(false) : fc.boolean(),
          (gap, movesUp) => {
            const stay = kind === "camper" ? 2 : 1;
            const sim = riddenFlyingSim(kind, [], stay);
            const before = sim.changes.length;
            sim.riders = [{ id: "Q", seat: stay }];
            const wait = SPEC.driverHandoverTicks;
            for (let tick = 1; tick <= gap; tick++) {
              sim.step(undefined);
              expect(sim.form).toBe(tick <= wait ? "hover" : "landing");
            }
            if (!movesUp || gap > wait) {
              if (gap <= wait) {
                sim.run(undefined, wait - gap);
                expect(sim.form).toBe("hover");
                sim.step(undefined);
                expect(sim.form).toBe("landing");
              }
              if (movesUp) {
                sim.riders = [{ id: "Q", seat: 0 }];
                sim.step(HOLD_JUMP);
                expect(sim.form).toBe("landing");
              }
              sim.run(undefined, 80);
              expect(sim.form).toBe("car");
              return;
            }
            sim.riders = [{ id: "Q", seat: 0 }];
            const y0 = sim.y;
            const first = sim.step(HOLD_JUMP);
            sim.run(HOLD_JUMP, 9);
            expect(first.impulse.y).toBeGreaterThan(0);
            expect(sim.changes.slice(before)).not.toContain("landing");
            expect(sim.form).toBe("hover");
            expect(sim.y).toBeGreaterThan(y0);
          },
        ),
      );
    });

    it(`starts landing on the tick after the handover ticks when nobody moves up (${kind})`, () => {
      const stay = kind === "camper" ? 2 : 1;
      const sim = riddenFlyingSim(kind, [], stay);
      const before = sim.changes.length;
      sim.riders = [{ id: "Q", seat: stay }];
      sim.run(undefined, SPEC.driverHandoverTicks);
      expect(sim.changes.slice(before)).not.toContain("landing");
      expect(sim.form).toBe("hover");
      sim.step(undefined);
      expect(sim.form).toBe("landing");
      sim.run(undefined, 80);
      expect(sim.form).toBe("car");
    });

    it(`starts landing at once when the last rider leaves (${kind})`, () => {
      const sim = riddenFlyingSim(kind);
      sim.riders = [];
      sim.step(undefined);
      expect(sim.changes.at(-1)).toBe("landing");
    });

    it(`restarts the handover ticks after a new driver has driven (${kind})`, () => {
      const sim = riddenFlyingSim(kind, [{ id: "R", seat: 2 }]);
      const before = sim.changes.length;
      sim.riders = [
        { id: "Q", seat: 1 },
        { id: "R", seat: 2 },
      ];
      sim.run(undefined, SPEC.driverHandoverTicks - 1);
      sim.riders = [
        { id: "Q", seat: 0 },
        { id: "R", seat: 2 },
      ];
      sim.step(IDLE);
      sim.riders = [{ id: "R", seat: 1 }];
      sim.run(undefined, SPEC.driverHandoverTicks);
      expect(sim.changes.slice(before)).not.toContain("landing");
      expect(sim.form).toBe("hover");
    });

    it(`gets no handover ticks when rebuilt in flight with nobody in the driver seat (${kind})`, () => {
      const q: RiderView = riderView("Q", {
        seat: seatIndex(1),
        offset: seatOffset(profileOf(kind).seats.positions, 0, 1),
      });
      const sim = new FlightSim(
        rebuildVehicle(kind, asVehicleId("car"), 0, [q], { form: "hover" }),
        "hover",
      );
      sim.y = 5;
      sim.riders = [{ id: "Q", seat: 1 }];
      sim.step(undefined);
      expect(sim.changes[0]).toBe("landing");
    });
  }
});
