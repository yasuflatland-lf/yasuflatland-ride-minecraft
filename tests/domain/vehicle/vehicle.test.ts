import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId, asVehicleId } from "../../../src/domain/shared/ids";
import { soundId } from "../../../src/domain/shared/soundId";
import {
  dot,
  forward,
  leftOf,
  rightOf,
  type Vec2,
  type Vec3,
} from "../../../src/domain/shared/vec";
import { BOOST_CONTROL } from "../../../src/domain/vehicle/boost";
import type { NearbyEntity } from "../../../src/domain/vehicle/contact";
import type { Drive } from "../../../src/domain/vehicle/drive";
import type { RawInput } from "../../../src/domain/vehicle/driveInput";
import { HINTS } from "../../../src/domain/vehicle/hints";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import { CAMPER_PROFILE } from "../../../src/domain/vehicle/kinds/camper/profile";
import {
  CAMPER_ROOM,
  createVehicle,
  profileOf,
  rebuildVehicle,
} from "../../../src/domain/vehicle/kinds/index";
import { SPORTSBOAT_PROFILE } from "../../../src/domain/vehicle/kinds/sportsboat/profile";
import { SuvDrive } from "../../../src/domain/vehicle/kinds/suv/drive";
import { doorCommands } from "../../../src/domain/vehicle/kinds/suv/entity";
import { SUV_PROFILE } from "../../../src/domain/vehicle/kinds/suv/profile";
import {
  SUV_SPEC,
  SUV_TRANSFORMING,
} from "../../../src/domain/vehicle/kinds/suv/spec";
import { headlightCells } from "../../../src/domain/vehicle/lighting/headlights";
import { MOTION } from "../../../src/domain/vehicle/motion/constants";

import type { VehicleProfile } from "../../../src/domain/vehicle/profile";
import { RamSensor } from "../../../src/domain/vehicle/ram";
import { Seating } from "../../../src/domain/vehicle/seating";
import {
  engineSlot,
  type SeatIndex,
  seatIndex,
} from "../../../src/domain/vehicle/seats";
import { SPEC } from "../../../src/domain/vehicle/spec";
import {
  type RiderView,
  Vehicle,
  type VehicleTickInput,
} from "../../../src/domain/vehicle/vehicle";
import { cell, position, yaw } from "../../support/arbitraries";
import { decorItemId, decorSlotId } from "../../support/decorIds";
import { defined } from "../../support/defined";
import { propertyValue } from "../../support/engineCommands";
import { engineStep } from "../../support/engineModel";
import { riderView } from "../../support/riders";
import { waterSensors } from "../../support/waterDepth";

const FORWARD: RawInput = { moveX: 0, moveY: 1, jump: false };
const IDLE: RawInput = { moveX: 0, moveY: 0, jump: false };
const GROUND_FRICTION = 0.688;
/**
 * From standstill the look-ahead first reaches a step 8 blocks ahead on this
 * tick, and the car is still short of it, so a probe can only find the step
 * by looking ahead, not by standing inside it.
 */
const STEP_REACH_TICKS = 19;

function seatOffset(yaw: number, seat: SeatIndex): Vec2 {
  const f = forward(yaw);
  const l = leftOf(f);
  const s = defined(SUV_PROFILE.seats.positions[seat], `seat ${seat}`);
  return { x: l.x * s.x + f.x * s.z, z: l.z * s.x + f.z * s.z };
}

/** Signed difference a - b wrapped into [-180, 180). */
function yawDiff(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/**
 * A step `height` blocks tall, 3 deep and 3 wide, centered on the line along
 * `yaw` from the origin and starting `distance` blocks ahead. `p` is in world
 * space, y from the feet of the vehicle. The narrow width makes a probe that
 * maps vehicle axes to the wrong world axes miss the step.
 */
function stepAhead(yaw: number, distance: number, height: number) {
  const f = forward(yaw);
  return (p: Vec3) => {
    const ahead = dot({ x: p.x, z: p.z }, f);
    const side = dot({ x: p.x, z: p.z }, leftOf(f));
    return (
      ahead >= distance &&
      ahead < distance + 3 &&
      Math.abs(side) <= 1.5 &&
      p.y >= 0 &&
      p.y < height
    );
  };
}

/**
 * A step `height` blocks tall and 3 deep, starting `distance` blocks ahead
 * along `yaw`, but only 0.8 blocks wide around the look-ahead lane `lane`
 * (positive is the vehicle's right), so the other two lanes miss it.
 */
function stepOnLane(
  yaw: number,
  distance: number,
  height: number,
  lane: number,
) {
  const f = forward(yaw);
  return (p: Vec3) => {
    const ahead = dot({ x: p.x, z: p.z }, f);
    const side = dot({ x: p.x, z: p.z }, rightOf(f));
    return (
      ahead >= distance &&
      ahead < distance + 3 &&
      Math.abs(side - lane) <= 0.4 &&
      p.y >= 0 &&
      p.y < height
    );
  };
}

/** A world with one vehicle, driven by the simplified engine model. */
class Sim {
  pos: Vec2 = { x: 0, z: 0 };
  vel: Vec2 = { x: 0, z: 0 };
  yaw = 0;
  riders: { id: string; seat: SeatIndex; yaw: number; raw: RawInput }[] = [];
  testInput: RawInput | undefined;
  nearby: NearbyEntity[] = [];
  hits: string[] = [];
  events: string[] = [];
  impulseY: number[] = [];
  /** Whether the world point is solid (world axes, y from the vehicle's feet). */
  solid: (p: Vec3) => boolean = () => false;

  run(v: Vehicle, ticks: number, from = 0) {
    for (let t = from; t < from + ticks; t++) {
      const riders: RiderView[] = this.riders.map((r) =>
        riderView(r.id, {
          seat: r.seat,
          offset: seatOffset(this.yaw, r.seat),
          yaw: r.yaw,
          raw: r.raw,
        }),
      );
      const ctx: VehicleTickInput = {
        headlights: false,
        deckSeatInputs: [],
        tick: t,
        riders,
        testInput: this.testInput,
        velocity: { ...this.vel, y: 0 },
        onGround: true,
        ...waterSensors(),
        blockTypes: () => [],
        solidAt: (o) =>
          this.solid({ x: this.pos.x + o.x, y: o.y, z: this.pos.z + o.z }),
        nearby: () => this.nearby,
      };
      const out = v.tick(ctx);
      const r = engineStep(
        { pos: this.pos, vel: this.vel },
        { x: out.impulse.x, z: out.impulse.z },
        { mu: GROUND_FRICTION },
      );
      this.pos = r.body.pos;
      this.vel = r.body.vel;
      this.yaw = out.yaw;
      this.impulseY.push(out.impulse.y);
      this.hits.push(...out.hits.map((h) => h.id));
      this.events.push(
        ...out.finalCommands
          .filter((c) => c.type === "playAnimation")
          .map(
            (c) =>
              `vacated:${SUV_PROFILE.seats.positions.findIndex((_, seat) => doorCommands(seatIndex(seat)).some((command) => command.type === "playAnimation" && command.name === c.name))}:${c.name}`,
          ),
      );
    }
  }
}

describe("Vehicle (aggregate)", () => {
  it("reports the seat 0 rider as driverId", async () => {
    await fc.assert(
      fc.property(fc.string(), (driver) => {
        const sim = new Sim();
        const vehicle = createVehicle("suv", asVehicleId("car"), 0);
        expect(vehicle.driverId).toBeUndefined();
        sim.riders = [
          { id: driver, seat: seatIndex(0), yaw: 0, raw: IDLE },
          { id: "passenger", seat: seatIndex(1), yaw: 0, raw: IDLE },
        ];
        sim.run(vehicle, 1);
        expect(vehicle.driverId).toBe(driver);
      }),
    );
  });

  it("lists settled riders in seat order and forgets riders who leave", async () => {
    const seats = fc.shuffledSubarray([0, 1, 2, 3].map(seatIndex));
    const players = ["sam", "lee", "jo", "kai"].map(asPlayerId);
    const playerAt = (seat: SeatIndex) =>
      defined(players[seat], "seat occupant");
    await fc.assert(
      fc.property(seats, seats, (before, after) => {
        const vehicle = createVehicle("suv", asVehicleId("car"), 0);
        const sim = new Sim();
        const seating = new Seating(SUV_PROFILE.seats.positions);
        for (const [tick, occupied] of [before, after].entries()) {
          sim.riders = occupied.map((seat) => ({
            id: playerAt(seat),
            seat,
            yaw: 0,
            raw: IDLE,
          }));
          seating.update(
            sim.riders.map(({ id, seat }) => riderView(id, { seat })),
            forward(sim.yaw),
          );
          sim.run(vehicle, 1, tick);
          const ids = vehicle.riderIds;
          expect(ids.length).toBe(seating.taken().size);
          expect(ids).toEqual(
            [...occupied].sort((a, b) => a - b).map(playerAt),
          );
          for (const id of players) {
            expect(vehicle.isRider(id)).toBe(ids.includes(id));
          }
          if (vehicle.driverId !== undefined)
            expect(vehicle.isRider(vehicle.driverId)).toBe(true);
        }
      }),
    );
  });

  it("has no driverId when only a passenger rides", () => {
    const sim = new Sim();
    const vehicle = createVehicle("suv", asVehicleId("car"), 0);
    sim.riders = [{ id: "passenger", seat: seatIndex(1), yaw: 0, raw: IDLE }];
    sim.run(vehicle, 1);
    expect(vehicle.driverId).toBeUndefined();
  });

  it("moves forward when the rider in the driver's seat presses the accelerator", () => {
    const sim = new Sim();
    sim.riders = [{ id: "d", seat: seatIndex(0), yaw: 0, raw: FORWARD }];
    sim.run(createVehicle("suv", asVehicleId("car"), 0), 40);
    expect(sim.pos.z).toBeGreaterThan(5);
  });

  it("uses the driver's input ahead of conflicting test input", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.5, max: 1, noNaN: true }), (throttle) => {
        const vehicle = createVehicle("suv", asVehicleId("car"), 0);
        const out = vehicle.tick({
          headlights: false,
          deckSeatInputs: [],
          tick: 0,
          riders: [
            riderView("driver", {
              offset: defined(SUV_PROFILE.seats.positions[0], "driver seat"),
              raw: { ...FORWARD, moveY: throttle },
            }),
          ],
          testInput: { ...IDLE, moveY: -1 },
          velocity: { x: 0, y: 0, z: 0 },
          onGround: true,
          ...waterSensors(),
          blockTypes: () => [],
          solidAt: () => false,
          nearby: () => [],
        });
        expect(out.driverId).toBe("driver");
        expect(vehicle.speed).toBeGreaterThan(0);
        expect(out.impulse.z).toBeGreaterThan(0);
      }),
    );
  });

  it("cannot be driven by a passenger alone", () => {
    const sim = new Sim();
    sim.riders = [{ id: "p", seat: seatIndex(1), yaw: 0, raw: FORWARD }];
    sim.run(createVehicle("suv", asVehicleId("car"), 0), 40);
    expect(Math.hypot(sim.pos.x, sim.pos.z)).toBeLessThan(0.01);
  });

  it("turns to a boarding driver's view only below mountAlignSpeed, forward or reversing (ADR 0019)", async () => {
    // One tick of this throttle from a standstill gives exactly mountAlignSpeed.
    const creep =
      (MOTION.mountAlignSpeed / SUV_SPEC.accel) * SPEC.throttleFullAt;
    const run = fc.oneof(
      fc.record({
        throttle: fc.constantFrom(0, creep, creep * 0.99, -creep),
        ticks: fc.constant(1),
      }),
      fc.record({
        throttle: fc.constantFrom(1, -1),
        ticks: fc.integer({ min: 1, max: 40 }),
      }),
    );
    // At least 10 degrees either way from the starting heading of 0, so a
    // wrong alignment is visible.
    const view = fc
      .integer({ min: 1_000, max: 35_000 })
      .map((c) => (c < 18_000 ? c : c - 36_000) / 100);
    await fc.assert(
      fc.property(run, view, ({ throttle, ticks }, viewYaw) => {
        const sim = new Sim();
        const v = createVehicle("suv", asVehicleId("car"), 0);
        sim.testInput = { moveX: 0, moveY: throttle, jump: false };
        sim.run(v, ticks);
        const speed = v.speed;
        if (throttle === creep) expect(speed).toBe(MOTION.mountAlignSpeed);
        const yaw = v.yaw;
        sim.riders = [{ id: "d", seat: seatIndex(0), yaw: viewYaw, raw: IDLE }];
        sim.run(v, 1, ticks);
        if (Math.abs(speed) < MOTION.mountAlignSpeed)
          expect(yawDiff(v.yaw, viewYaw)).toBeCloseTo(0);
        else expect(v.yaw).toBe(yaw);
      }),
    );
  });

  it("keeps the heading when a seated driver looks around while stopped", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc.array(yaw, {
          minLength: 1,
          maxLength: 5,
        }),
        (boardYaw, laterYaws) => {
          const sim = new Sim();
          const v = createVehicle("suv", asVehicleId("car"), 0);
          sim.riders = [
            { id: "d", seat: seatIndex(0), yaw: boardYaw, raw: IDLE },
          ];
          sim.run(v, 1);
          laterYaws.forEach((yaw, i) => {
            sim.riders = [{ id: "d", seat: seatIndex(0), yaw, raw: IDLE }];
            sim.run(v, 1, i + 1);
          });
          expect(yawDiff(v.yaw, boardYaw)).toBeCloseTo(0);
        },
      ),
    );
  });

  it("jumps up a one- or two-block step ahead in any heading, but never at a three-block wall", async () => {
    await fc.assert(
      fc.property(yaw, (yaw) => {
        const stepDistance = 8;
        const drive = (height: number) => {
          const sim = new Sim();
          sim.yaw = yaw;
          sim.solid = stepAhead(yaw, stepDistance, height);
          sim.riders = [{ id: "d", seat: seatIndex(0), yaw, raw: FORWARD }];
          sim.run(
            createVehicle("suv", asVehicleId("car"), yaw),
            STEP_REACH_TICKS,
          );
          expect(dot(sim.pos, forward(yaw))).toBeLessThan(
            stepDistance - SUV_SPEC.hitboxFront,
          );
          return sim.impulseY;
        };
        expect(drive(2)).toContain(MOTION.stepVelocity);
        expect(drive(1)).toContain(MOTION.oneStepVelocity);
        expect(drive(3).every((y) => y === 0)).toBe(true);
      }),
    );
  });

  it("jumps up a step that only one look-ahead lane reaches, in any heading (ADR 0004)", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc
          .integer({ min: -1, max: 1 })
          .map((side) => side * SUV_TRANSFORMING.stepLaneOffset),
        (yaw, lane) => {
          const sim = new Sim();
          sim.yaw = yaw;
          sim.solid = stepOnLane(yaw, 8, 2, lane);
          sim.riders = [{ id: "d", seat: seatIndex(0), yaw, raw: FORWARD }];
          sim.run(
            createVehicle("suv", asVehicleId("car"), yaw),
            STEP_REACH_TICKS,
          );
          expect(dot(sim.pos, forward(yaw))).toBeLessThan(
            8 - SUV_SPEC.hitboxFront,
          );
          expect(sim.impulseY).toContain(MOTION.stepVelocity);
        },
      ),
    );
  });

  it("never jumps up a step while a ceiling hangs right above the roof, in any heading", async () => {
    await fc.assert(
      fc.property(yaw, (yaw) => {
        const stepDistance = 8;
        const f = forward(yaw);
        const step = stepAhead(yaw, stepDistance, 2);
        const sim = new Sim();
        sim.yaw = yaw;
        // The scaled SUV needs a third block above the approach; the ceiling blocks a jump.
        sim.solid = (p) => {
          const ahead = dot({ x: p.x, z: p.z }, f);
          const side = dot({ x: p.x, z: p.z }, leftOf(f));
          const ceiling =
            ahead > -10 &&
            ahead < stepDistance &&
            Math.abs(side) <= 2 &&
            p.y >= 3 &&
            p.y < 4;
          return ceiling || step(p);
        };
        sim.riders = [{ id: "d", seat: seatIndex(0), yaw, raw: FORWARD }];
        sim.run(
          createVehicle("suv", asVehicleId("car"), yaw),
          STEP_REACH_TICKS,
        );
        expect(sim.impulseY.every((y) => y === 0)).toBe(true);
      }),
    );
  });

  it("shares one nearby query between two consumers per tick", () => {
    const vehicle = createVehicle("suv", asVehicleId("car"), 0);
    const nearby = vi.fn(() => []);
    const hits = vi
      .spyOn(RamSensor.prototype, "hits")
      .mockImplementation((_tick, _speed, read) => {
        const first = read();
        expect(read()).toBe(first);
        return [];
      });
    try {
      for (const tick of [1, 2]) {
        vehicle.tick({
          headlights: false,
          tick,
          riders: [],
          deckSeatInputs: [],
          velocity: { x: 0, y: 0, z: 0 },
          onGround: true,
          ...waterSensors(),
          blockTypes: () => [],
          solidAt: () => false,
          nearby,
        });
        expect(nearby).toHaveBeenCalledTimes(tick);
      }
    } finally {
      hits.mockRestore();
    }
  });

  it("does not query nearby targets at exactly ramMinSpeed, as when creeping up a step (ADR 0006)", () => {
    // A step jump raises a slower vehicle to stepMinSpeed, which equals
    // ramMinSpeed, so creeping up a step reaches the threshold exactly.
    const v = createVehicle("suv", asVehicleId("car"), 0);
    let vel: Vec2 = { x: 0, z: 0 };
    let pos: Vec2 = { x: 0, z: 0 };
    const step = stepAhead(0, 3, 1);
    for (let tick = 0; tick < 40; tick++) {
      let queried = false;
      const at = pos;
      const out = v.tick({
        headlights: false,
        tick,
        riders: [],
        deckSeatInputs: [],
        testInput: { moveX: 0, moveY: 0.2, jump: false },
        velocity: { ...vel, y: 0 },
        onGround: true,
        ...waterSensors(),
        blockTypes: () => [],
        solidAt: (o) => step({ x: at.x + o.x, y: o.y, z: at.z + o.z }),
        nearby: () => {
          queried = true;
          return [];
        },
      });
      if (out.impulse.y > 0) {
        expect(v.speed).toBe(SPEC.ramMinSpeed);
        expect(queried).toBe(false);
        return;
      }
      const r = engineStep(
        { pos, vel },
        { x: out.impulse.x, z: out.impulse.z },
        { mu: GROUND_FRICTION },
      );
      pos = r.body.pos;
      vel = r.body.vel;
    }
    expect.unreachable("the vehicle never jumped the step");
  });

  it("with repelling disabled, queries nearby targets only while faster than ramMinSpeed (ADR 0006)", async () => {
    await fc.assert(
      fc.property(
        // Each throttle is held for a while, so runs reach both sides of
        // ramMinSpeed, forward and in reverse.
        fc.array(
          fc.record({
            moveY: fc.oneof(
              fc.constantFrom(-1, 1),
              fc.double({ min: -1, max: 1, noNaN: true }),
            ),
            ticks: fc.integer({ min: 1, max: 30 }),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        (phases) => {
          const moveYs = phases.flatMap((p) =>
            Array<number>(p.ticks).fill(p.moveY),
          );
          const v = new Vehicle(
            asVehicleId("car"),
            { ...SUV_PROFILE, repelsHostiles: false },
            new SuvDrive(0, {}),
          );
          let vel: Vec2 = { x: 0, z: 0 };
          let pos: Vec2 = { x: 0, z: 0 };
          moveYs.forEach((moveY, tick) => {
            let queried = false;
            const out = v.tick({
              headlights: false,
              tick,
              riders: [],
              deckSeatInputs: [],
              testInput: { moveX: 0, moveY, jump: false },
              velocity: { ...vel, y: 0 },
              onGround: true,
              ...waterSensors(),
              blockTypes: () => [],
              solidAt: () => false,
              nearby: () => {
                queried = true;
                return [];
              },
            });
            const r = engineStep(
              { pos, vel },
              { x: out.impulse.x, z: out.impulse.z },
              { mu: GROUND_FRICTION },
            );
            pos = r.body.pos;
            vel = r.body.vel;
            expect(queried).toBe(Math.abs(v.speed) > SPEC.ramMinSpeed);
          });
        },
      ),
    );
  });

  it("makes the passenger who moved up to the driver's seat the driver once the driver leaves", () => {
    const sim = new Sim();
    const v = createVehicle("suv", asVehicleId("car"), 0);
    sim.riders = [
      { id: "d", seat: seatIndex(0), yaw: 0, raw: IDLE },
      { id: "p", seat: seatIndex(1), yaw: 0, raw: IDLE },
    ];
    sim.run(v, 5);
    expect(v.driverId).toBe("d");
    sim.riders = [{ id: "p", seat: seatIndex(0), yaw: 0, raw: IDLE }];
    sim.run(v, 1, 5);
    expect(v.driverId).toBe("p");
    expect(v.switchHeadlights(asPlayerId("p"), 100)).toBe("on");
  });

  it("when the driver disappears (e.g. disconnects), emits the driver's door event once and the vehicle coasts to a stop", () => {
    const sim = new Sim();
    const v = createVehicle("suv", asVehicleId("car"), 0);
    sim.riders = [{ id: "d", seat: seatIndex(0), yaw: 0, raw: FORWARD }];
    sim.run(v, 40);
    sim.riders = [];
    sim.run(v, 200, 40);
    expect(sim.events).toEqual(["vacated:0:door_fr"]);
    expect(Math.hypot(sim.vel.x, sim.vel.z)).toBeLessThan(0.01);
  });

  it("moves on the test input when there is no driver", () => {
    const sim = new Sim();
    sim.testInput = FORWARD;
    sim.run(createVehicle("suv", asVehicleId("car"), 0), 40);
    expect(sim.pos.z).toBeGreaterThan(5);
  });

  it("rams a target ahead, and does not hit the same target again within 10 ticks", () => {
    const sim = new Sim();
    sim.riders = [{ id: "d", seat: seatIndex(0), yaw: 0, raw: FORWARD }];
    sim.nearby = [{ id: "cow", offset: { x: 0, y: 0, z: 1.5 } }];
    sim.run(createVehicle("suv", asVehicleId("car"), 0), 40);
    expect(sim.hits.length).toBeGreaterThan(0);
    expect(sim.hits.length).toBeLessThanOrEqual(4);
  });

  it("allows take-back when empty", () => {
    const vehicle = createVehicle("suv", asVehicleId("a"), 0);
    expect(vehicle.takeBackRefusal()).toBeUndefined();
  });

  it("a rebuilt vehicle keeps its heading and emits no seat events on its first tick with riders already seated", async () => {
    await fc.assert(
      fc.property(
        yaw,
        yaw,
        fc.subarray([1, 2, 3].map(seatIndex)),
        (yaw, viewYaw, passengerSeats) => {
          const sim = new Sim();
          sim.yaw = yaw;
          sim.riders = [
            { id: "d", seat: seatIndex(0), yaw: viewYaw, raw: IDLE },
            ...passengerSeats.map((seat) => ({
              id: `p${seat}`,
              seat,
              yaw: viewYaw,
              raw: IDLE,
            })),
          ];
          const riders: RiderView[] = sim.riders.map((r) =>
            riderView(r.id, {
              seat: r.seat,
              offset: seatOffset(yaw, r.seat),
              yaw: r.yaw,
              raw: r.raw,
            }),
          );
          const v = rebuildVehicle("suv", asVehicleId("car"), yaw, riders, {});
          sim.run(v, 1);
          const turned = ((((v.yaw - yaw) % 360) + 540) % 360) - 180;
          expect(turned).toBeCloseTo(0);
          expect(sim.events).toEqual([]);
        },
      ),
    );
  });
});

describe("Vehicle booster switch", () => {
  it("toggles only for the driver after an idle cooldown independent of headlights", async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 20 })), (gaps) => {
        const driver = riderView("driver");
        const passenger = riderView("passenger", { seat: seatIndex(1) });
        const vehicle = rebuildVehicle(
          "suv",
          asVehicleId("v"),
          0,
          [driver, passenger],
          {},
        );
        const boost = defined(vehicle.capability(BOOST_CONTROL), "boost");
        expect(vehicle.switchBoost(passenger.id, 0)).toBe("denied");
        expect(vehicle.switchBoost(asPlayerId("outside"), 0)).toBe("denied");
        vehicle.tick(lightInput(false, [driver, passenger]));
        expect(vehicle.switchHeadlights(driver.id, 0)).toBe("on");
        expect(vehicle.switchBoost(driver.id, 0)).toBe("on");
        let tick = 0;
        let on = true;
        for (const gap of gaps) {
          tick += gap;
          const ready = gap >= SPEC.boosterSwitchCooldown;
          if (ready) on = !on;
          expect(vehicle.switchBoost(driver.id, tick)).toBe(
            ready ? (on ? "on" : "off") : "denied",
          );
          expect(boost.isOn()).toBe(on);
        }
      }),
    );
  });

  it("clears boost on departure and starts the next driver with boost off", () => {
    const sim = new Sim();
    const vehicle = createVehicle("suv", asVehicleId("v"), 0);
    sim.riders = [
      { id: "driver", seat: seatIndex(0), yaw: 0, raw: IDLE },
      { id: "passenger", seat: seatIndex(1), yaw: 0, raw: IDLE },
    ];
    sim.run(vehicle, 1);
    expect(vehicle.switchBoost(asPlayerId("driver"), 0)).toBe("on");
    sim.riders = [{ id: "passenger", seat: seatIndex(1), yaw: 0, raw: IDLE }];
    sim.run(vehicle, 1, 1);
    expect(vehicle.capability(BOOST_CONTROL)?.isOn()).toBe(false);
    expect(vehicle.switchBoost(asPlayerId("passenger"), 1)).toBe("denied");
    sim.riders = [{ id: "passenger", seat: seatIndex(0), yaw: 0, raw: IDLE }];
    sim.run(vehicle, 1, 2);
    expect(vehicle.capability(BOOST_CONTROL)?.isOn()).toBe(false);
    expect(
      vehicle.switchBoost(asPlayerId("passenger"), SPEC.boosterSwitchCooldown),
    ).toBe("on");
    sim.riders = [];
    sim.run(vehicle, 1, SPEC.boosterSwitchCooldown + 1);
    expect(vehicle.capability(BOOST_CONTROL)?.isOn()).toBe(false);
  });
});

function lightInput(
  headlights: boolean,
  riders: readonly RiderView[] = [],
): VehicleTickInput {
  return {
    tick: 0,
    headlights,
    riders,
    deckSeatInputs: [],
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    ...waterSensors(),
    blockTypes: () => [],
    solidAt: () => false,
    nearby: () => [],
  };
}

describe("Vehicle headlight switch (ADR 0020)", () => {
  const driver: RiderView = riderView("d", {
    offset: seatOffset(0, seatIndex(0)),
  });

  it("routes each player by wheel occupancy and accepts only the wheel rider after a snapshot", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom("d", "p", "outside"),
        (on, id) => {
          const riders = [driver, riderView("p", { seat: seatIndex(1) })];
          const v = rebuildVehicle("suv", asVehicleId("v"), 0, riders, {});
          expect(v.switchHeadlights(driver.id, 0)).toBeUndefined();
          v.tick(lightInput(on, riders));
          const player = asPlayerId(id);
          expect(v.lightSwitchOf(player) === "headlights").toBe(
            v.atTheWheel(player),
          );
          expect(v.switchHeadlights(player, 0)).toBe(
            id === "d" ? (on ? "off" : "on") : undefined,
          );
        },
      ),
    );
  });

  it("alternates accepted presses without changing state on a press inside the cooldown", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.nat(1000),
        fc.integer({ min: 0, max: SPEC.headlightSwitchCooldown - 1 }),
        (on, start, gap) => {
          const v = createVehicle("suv", asVehicleId("v"), 0);
          v.tick(lightInput(on, [driver]));
          expect(v.switchHeadlights(driver.id, start)).toBe(on ? "off" : "on");
          expect(v.switchHeadlights(driver.id, start + gap)).toBeUndefined();
          expect(
            v.switchHeadlights(
              driver.id,
              start + gap + SPEC.headlightSwitchCooldown,
            ),
          ).toBe(on ? "on" : "off");
        },
      ),
    );
  });

  it("flips only on a use that follows a cooldown of idle switch", async () => {
    await fc.assert(
      fc.property(
        fc
          .uniqueArray(fc.integer({ min: 0, max: 200 }))
          .map((t) => t.sort((a, b) => a - b)),
        (ticks) => {
          const v = rebuildVehicle("suv", asVehicleId("v"), 0, [driver], {});
          v.tick(lightInput(false, [driver]));
          ticks.forEach((t, i) => {
            const idle =
              i === 0 ||
              t - defined(ticks[i - 1], "previous use") >=
                SPEC.headlightSwitchCooldown;
            expect(v.switchHeadlights(driver.id, t) !== undefined).toBe(idle);
          });
        },
      ),
    );
  });
});

describe("Vehicle headlight cells and chase camera (ADR 0020, 0071)", () => {
  const kind = fc.constantFrom(...VEHICLE_KINDS);
  const heading = yaw;
  const location = position;

  it("returns no cells exactly when the snapshot turns the headlights off", () => {
    fc.assert(
      fc.property(kind, heading, location, fc.boolean(), (k, h, at, on) => {
        const v = createVehicle(k, asVehicleId("v"), h);
        for (const state of [on, !on]) {
          const out = v.tick({ ...lightInput(state), location: at });
          expect(out.headlights.length === 0).toBe(!state);
        }
      }),
    );
  });

  it("lights the cells of its kind's beam pattern along its own heading", async () => {
    await fc.assert(
      fc.property(kind, heading, location, (k, h, at) => {
        const v = createVehicle(k, asVehicleId("v"), h);
        const out = v.tick({ ...lightInput(true), location: at });
        expect(out.headlights).toEqual(
          headlightCells(at, v.yaw, profileOf(k).beams),
        );
      }),
    );
  });

  it("lights along the heading set by the drive step", async () => {
    await fc.assert(
      fc.property(heading, heading, location, (before, after, at) => {
        let currentYaw = before;
        const drive: Drive = {
          speed: 0,
          get yaw() {
            return currentYaw;
          },
          resync() {},
          onDriverMounted() {},
          onSeatVacated: () => [],
          step() {
            currentYaw = after;
            return {
              impulse: { x: 0, y: 0, z: 0 },
              forward: forward(after),
              commands: [],
              riders: { thirdPerson: false, underwater: false },
            };
          },
        };
        const v = new Vehicle(asVehicleId("v"), SUV_PROFILE, drive);
        const out = v.tick({ ...lightInput(true), location: at });
        expect(out.headlights).toEqual(
          headlightCells(at, after, SUV_PROFILE.beams),
        );
      }),
    );
  });

  it("lights along the heading the driver gave it on the tick", async () => {
    await fc.assert(
      fc.property(kind, heading, heading, location, (k, h, driverYaw, at) => {
        const v = createVehicle(k, asVehicleId("v"), h);
        const f = forward(h);
        const l = leftOf(f);
        const s = defined(profileOf(k).seats.positions[0], "driver seat");
        const out = v.tick({
          headlights: true,
          deckSeatInputs: [],
          tick: 0,
          riders: [
            riderView("d", {
              offset: { x: l.x * s.x + f.x * s.z, z: l.z * s.x + f.z * s.z },
              yaw: driverYaw,
            }),
          ],
          testInput: IDLE,
          velocity: { x: 0, y: 0, z: 0 },
          onGround: true,
          ...waterSensors(),
          location: at,
          blockTypes: () => [],
          solidAt: () => false,
          nearby: () => [],
        });
        expect(out.driverId).toBe("d");
        expect(out.headlights).toEqual(
          headlightCells(at, out.yaw, profileOf(k).beams),
        );
      }),
    );
  });

  it.each(VEHICLE_KINDS)("answers its kind's chase camera (%s)", (k) => {
    expect(createVehicle(k, asVehicleId("v"), 0).chaseCamera).toBe(
      profileOf(k).chaseCamera,
    );
  });
});

describe("Vehicle water depth context", () => {
  it("passes submerged depth to the form transition and emits it only once", async () => {
    await fc.assert(
      fc.property(
        fc.double({
          min: SUV_SPEC.carHeight,
          max: SUV_SPEC.carHeight + 1,
          noNaN: true,
        }),
        (waterDepth) => {
          const vehicle = createVehicle("suv", asVehicleId("car"), 0);
          const ctx: VehicleTickInput = {
            headlights: false,
            deckSeatInputs: [],
            tick: 0,
            riders: [],
            velocity: { x: 0, y: 0, z: 0 },
            onGround: true,
            ...waterSensors(waterDepth),
            blockTypes: () => [],
            solidAt: () => false,
            nearby: () => [],
          };
          const out = vehicle.tick(ctx);
          expect(propertyValue(out.stepCommands, "form")).toBe("submarine");
          expect(out.riders.underwater).toBe(true);
          expect(
            propertyValue(
              vehicle.tick({ ...ctx, tick: 1 }).stepCommands,
              "form",
            ),
          ).toBeUndefined();
        },
      ),
    );
  });

  it("treats dry cells as dry", () => {
    const vehicle = rebuildVehicle("suv", asVehicleId("car"), 0, [], {
      form: "submarine",
    });
    expect(
      propertyValue(
        vehicle.tick({
          headlights: false,
          deckSeatInputs: [],
          tick: 0,
          riders: [],
          velocity: { x: 0, y: 0, z: 0 },
          onGround: false,
          ...waterSensors(),
          blockTypes: () => [],
          solidAt: () => false,
          nearby: () => [],
        }).stepCommands,
        "form",
      ),
    ).toBe("car");
  });
});

it("passes cut columns and paving through unchanged, including when omitted (ADRs 0137, 0181)", async () => {
  await fc.assert(
    fc.property(
      fc.option(
        fc.array(
          fc.record(
            {
              x: fc.integer({ min: -100, max: 100 }),
              z: fc.integer({ min: -100, max: 100 }),
              bottom: fc.integer({ min: -64, max: 319 }),
              height: fc.integer({ min: 1, max: 3 }),
            },
            { requiredKeys: ["x", "z", "bottom"] },
          ),
          { maxLength: 20 },
        ),
        { nil: undefined },
      ),
      fc.option(
        fc.record({
          block: fc.constantFrom("minecraft:stone", "minecraft:dirt"),
          cells: fc.array(
            fc
              .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
              .map(cellOf),
            { minLength: 1, maxLength: 20 },
          ),
        }),
        { nil: undefined },
      ),
      (cut, pave) => {
        const drive: Drive = {
          speed: 0,
          yaw: 0,
          resync() {},
          onDriverMounted() {},
          onSeatVacated: () => [],
          step: () => ({
            cut,
            pave,
            impulse: { x: 0, y: 0, z: 0 },
            forward: { x: 0, z: 1 },
            commands: [],
            riders: { thirdPerson: false, underwater: false },
          }),
        };
        const outcome = new Vehicle(asVehicleId("v"), SUV_PROFILE, drive).tick({
          headlights: false,
          tick: 0,
          riders: [],
          deckSeatInputs: [],
          velocity: { x: 0, y: 0, z: 0 },
          onGround: true,
          ...waterSensors(),
          blockTypes: () => [],
          solidAt: () => false,
          nearby: () => [],
        });
        expect(outcome.cut).toEqual(cut ?? []);
        expect(outcome.pave).toEqual(pave);
      },
    ),
  );
});

it("blanks exactly the occupied dock seats in the outcome", async () => {
  const slots = SPORTSBOAT_PROFILE.seats.positions.map((_, i) => seatIndex(i));
  await fc.assert(
    fc.property(
      fc.array(cell, {
        minLength: slots.length,
        maxLength: slots.length,
      }),
      fc.subarray(slots, { minLength: 1 }),
      (seats, occupied) => {
        const drive: Drive = {
          speed: 0,
          yaw: 0,
          resync() {},
          onDriverMounted() {},
          onSeatVacated: () => [],
          step: () => ({
            impulse: { x: 0, y: 0, z: 0 },
            forward: { x: 0, z: 1 },
            commands: [],
            riders: { thirdPerson: false, underwater: false },
            dock: { hold: { x: 0, y: 0, z: 0, yaw: 0 }, cells: [], seats },
          }),
        };
        const outcome = new Vehicle(
          asVehicleId("v"),
          SPORTSBOAT_PROFILE,
          drive,
        ).tick({
          headlights: false,
          tick: 0,
          riders: occupied.map((seat) =>
            riderView(`r${seat}`, {
              seat,
              offset: defined(SPORTSBOAT_PROFILE.seats.positions[seat], "seat"),
            }),
          ),
          deckSeatInputs: [],
          velocity: { x: 0, y: 0, z: 0 },
          onGround: false,
          ...waterSensors(),
          blockTypes: () => [],
          solidAt: () => false,
          nearby: () => [],
        });
        expect(outcome.dock?.seats).toEqual(
          seats.map((pose, seat) =>
            occupied.includes(seatIndex(seat)) ? undefined : pose,
          ),
        );
      },
    ),
  );
});

describe("seat-taken hook", () => {
  function recordingDrive(log: string[], withHook: boolean): Drive {
    const suv = new SuvDrive(0, {});
    return {
      speed: 0,
      yaw: 0,
      resync() {},
      onDriverMounted() {
        log.push("mounted");
      },
      onSeatVacated(seat) {
        return suv.onSeatVacated(seat);
      },
      ...(withHook
        ? {
            onSeatTaken(seat: SeatIndex) {
              log.push(`taken:${seat}`);
              return [
                { type: "playSound" as const, name: soundId(`taken_${seat}`) },
              ];
            },
          }
        : {}),
      step() {
        log.push("step");
        return {
          impulse: { x: 0, y: 0, z: 0 },
          forward: { x: 0, z: 1 },
          commands: [],
          riders: { thirdPerson: false, underwater: false },
        };
      },
    };
  }

  const newVehicle = (log: string[], withHook: boolean) =>
    new Vehicle(asVehicleId("v"), SUV_PROFILE, recordingDrive(log, withHook));
  const at = (id: string, seat: SeatIndex) =>
    riderView(id, {
      seat,
      offset: defined(SUV_PROFILE.seats.positions[seat], "seat"),
    });
  const input = (
    tick: number,
    riders: readonly RiderView[],
  ): VehicleTickInput => ({
    headlights: false,
    tick,
    riders,
    deckSeatInputs: [],
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    ...waterSensors(),
    blockTypes: () => [],
    solidAt: () => false,
    nearby: () => [],
  });

  it("queues deck riders' chosen seats again when reboardDeckRiders is set", () => {
    const vehicle = new Vehicle(
      asVehicleId("v"),
      CAMPER_PROFILE,
      recordingDrive([], false),
    );
    const deckSeatRiders = [undefined, undefined, asPlayerId("rear")];
    expect(
      vehicle.tick({ ...input(0, []), deckSeatRiders }).seatLayout?.[
        seatIndex(2)
      ],
    ).toBeUndefined();
    const retry = vehicle.tick({
      ...input(1, []),
      deckSeatRiders,
      reboardDeckRiders: true,
    });
    expect(retry.seatLayout?.[seatIndex(2)]).toBe("rear");
    expect(retry.boardDeckRiders).toBe(false);
  });

  it("orders vacated and newly taken seat commands before mounting and stepping", async () => {
    const slots = SUV_PROFILE.seats.positions.map((_, i) => seatIndex(i));
    const assignments = fc
      .tuple(
        fc.shuffledSubarray(["a", "b", "c", "d", "e", "f"], {
          minLength: slots.length,
          maxLength: slots.length,
        }),
        fc.shuffledSubarray(slots),
      )
      .map(([ids, seats]) =>
        seats.map((seat, i) => [defined(ids[i], "rider"), seat] as const),
      );
    await fc.assert(
      fc.property(
        fc.array(assignments, { minLength: 2, maxLength: 12 }),
        (frames) => {
          for (const withHook of [false, true]) {
            const log: string[] = [];
            const vehicle = newVehicle(log, withHook);
            let previous = new Map<string, SeatIndex>();
            for (const [tick, frame] of frames.entries()) {
              log.length = 0;
              const current = new Map(frame);
              const vacated = slots.filter((seat) =>
                [...previous].some(
                  ([id, at]) => at === seat && !current.has(id),
                ),
              );
              const taken = withHook
                ? slots.filter((seat) =>
                    frame.some(([id, at]) => at === seat && !previous.has(id)),
                  )
                : [];
              const driver = frame.find(([, seat]) => seat === 0)?.[0];
              const mounted =
                driver !== undefined && previous.get(driver) !== 0;
              const outcome = vehicle.tick(
                input(
                  tick,
                  frame.map(([id, seat]) => at(id, seat)),
                ),
              );
              expect(outcome.finalCommands).toStrictEqual([
                ...vacated.flatMap(doorCommands),
                ...taken.map((seat) => ({
                  type: "playSound",
                  name: `taken_${seat}`,
                })),
              ]);
              expect(log).toEqual([
                ...taken.map((seat) => `taken:${seat}`),
                ...(mounted ? ["mounted"] : []),
                "step",
              ]);
              previous = current;
            }
          }
        },
      ),
    );
  });

  it("starts opening the bulldozer door on the tick the driver boards", () => {
    const vehicle = createVehicle("bulldozer", asVehicleId("v"), 0);
    const empty = vehicle.tick(input(0, []));
    const closed = propertyValue(empty.stepCommands, "door");
    expect(closed).toBe(0);
    const boarded = vehicle.tick(
      input(1, [riderView("a", { slot: engineSlot(0) })]),
    );
    expect(
      propertyValue(boarded.stepCommands, "door") ?? closed,
    ).toBeGreaterThan(0);
  });

  it("does not call the seat-taken hook for riders aboard when the vehicle is rebuilt", () => {
    const log: string[] = [];
    const vehicle = Vehicle.withRidersAboard(
      asVehicleId("v"),
      SUV_PROFILE,
      recordingDrive(log, true),
      [at("a", seatIndex(0))],
      0,
    );
    const outcome = vehicle.tick(input(0, [at("a", seatIndex(0))]));
    expect(log.some((entry) => entry.startsWith("taken:"))).toBe(false);
    expect(outcome.finalCommands).toEqual([]);
  });
});

describe("hints (ADR 0086)", () => {
  const SEAT0 = defined(CAMPER_PROFILE.seats.positions[0], "seat 0");
  const BUMPER = defined(CAMPER_PROFILE.hints?.bumper, "bumper zone");
  const YAW = 0;
  /** At yaw 0 a local point (x left, z ahead) is the same world offset. */
  const beside = { x: SEAT0.x, y: 1, z: SEAT0.z - 1 };

  function camper(docked: boolean) {
    const drive: Drive = {
      speed: 0,
      yaw: YAW,
      resync() {},
      onDriverMounted() {},
      onSeatVacated: () => [],
      step: () => ({
        impulse: { x: 0, y: 0, z: 0 },
        forward: forward(YAW),
        commands: [],
        riders: { thirdPerson: false, underwater: false },
        ...(docked && {
          dock: { hold: { x: 0, y: 0, z: 0, yaw: YAW }, cells: [], seats: [] },
        }),
      }),
    };
    return new Vehicle(asVehicleId("v"), CAMPER_PROFILE, drive);
  }

  function tick(
    vehicle: Vehicle,
    riders: RiderView[] = [],
    deckSeatInputs: (RawInput | undefined)[] = [],
  ) {
    vehicle.tick({
      headlights: false,
      tick: 0,
      riders,
      deckSeatInputs,
      velocity: { x: 0, y: 0, z: 0 },
      onGround: true,
      ...waterSensors(),
      blockTypes: () => [],
      solidAt: () => false,
      nearby: () => [],
    });
  }

  it("offers the driver's seat only while parked", () => {
    const parked = camper(true);
    tick(parked);
    expect(parked.hint(beside, "other", "mouse")).toEqual({
      name: HINTS.driveMouse,
    });
    const driving = camper(false);
    tick(driving);
    expect(driving.hint(beside, "other", "mouse")).toBeUndefined();
  });

  it("offers the driver's seat only while nobody sits in it or on its deck seat", () => {
    const onDeck = camper(true);
    tick(onDeck, [], [IDLE]);
    expect(onDeck.hint(beside, "other", "touch")).toBeUndefined();
    const aboard = camper(true);
    tick(aboard, [riderView("r", { offset: SEAT0, yaw: YAW })]);
    expect(aboard.hint(beside, "other", "touch")).toBeUndefined();
    const other = camper(true);
    tick(other, [], [undefined, IDLE]);
    expect(other.hint(beside, "other", "touch")).toEqual({
      name: HINTS.driveTouch,
    });
  });

  it("drops the camper bumper hint while a rider is aboard, even with a dye", () => {
    const vehicle = camper(false);
    tick(vehicle, [riderView("r", { offset: SEAT0, yaw: YAW })]);
    const front = { x: 0, y: 0, z: BUMPER.boxZ + BUMPER.boxHalf + 0.5 };
    expect(vehicle.hint(front, "other", "touch")).toBeUndefined();
    expect(vehicle.hint(front, "dye", "touch")).toBeUndefined();
    expect(vehicle.takeBackRefusal()).toBe("occupied");
  });

  it("keeps a shown bumper hint for a player who steps up to the margin into the body", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: SPEC.hintExitMargin - 0.01, noNaN: true }),
        (inside) => {
          const vehicle = camper(false);
          tick(vehicle);
          const at = { x: 0, y: 0, z: BUMPER.boxZ - inside };
          expect(vehicle.hint(at, "other", "touch")).toBeUndefined();
          expect(
            vehicle.hint(at, "other", "touch", HINTS.bumperTouch)?.name,
          ).toBe(HINTS.bumperTouch);
        },
      ),
    );
  });

  it("keeps a shown bumper hint beside the door side where the widened driver's seat zone reaches (issue #355)", () => {
    const vehicle = camper(true);
    tick(vehicle);
    const at = { x: -2.6, y: 1, z: 2.1 };
    expect(vehicle.hint(at, "dye", "touch")).toBeUndefined();
    expect(vehicle.hint(at, "dye", "touch", HINTS.bumperTouch)).toEqual({
      name: HINTS.bumperTouch,
      with: [{ number: SPEC.takeBack.hits }, { vehicle: "camper" }],
    });
  });

  it("keeps a shown hint up to the exit margin past its reach", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: SPEC.hintExitMargin - 0.01, noNaN: true }),
        (past) => {
          const vehicle = camper(false);
          tick(vehicle);
          const at = {
            x: 0,
            y: 0,
            z: BUMPER.boxZ + BUMPER.boxHalf + BUMPER.reach + past,
          };
          expect(vehicle.hint(at, "dye", "touch")).toBeUndefined();
          expect(vehicle.hint(at, "dye", "touch", HINTS.bumperTouch)).toEqual({
            name: HINTS.bumperTouch,
            with: [{ number: SPEC.takeBack.hits }, { vehicle: "camper" }],
          });
          // Another hint than the one shown does not get the margin.
          expect(vehicle.hint(at, "dye", "touch", HINTS.paint)).toBeUndefined();
          const beyond = { ...at, z: at.z + SPEC.hintExitMargin };
          expect(
            vehicle.hint(beyond, "dye", "touch", HINTS.bumperTouch),
          ).toBeUndefined();
        },
      ),
    );
  });
});

it("exposes a room only for kinds with the room capability", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...VEHICLE_KINDS),
      fc.integer(),
      (kind, yaw) => {
        const vehicle = createVehicle(kind, asVehicleId("a"), yaw);
        expect(vehicle.cargo()).toEqual([]);
        const room = vehicle.capability(CAMPER_ROOM);
        expect(room !== undefined).toBe(kind === "camper");
        if (room) {
          expect(Object.isFrozen(room)).toBe(true);
          expect(room.decor.decor()).toEqual([]);
          expect(
            room.decor.setDecor(
              decorSlotId("stove"),
              decorItemId("percolator"),
            ),
          ).toBe(true);
          expect(vehicle.capability(CAMPER_ROOM)).toBe(room);
          expect(vehicle.cargo()).toEqual(["percolator"]);
          expect(room.decor.decor()).toEqual([
            { slot: "stove", item: "percolator" },
          ]);
        }
      },
    ),
  );
});

it("K5 plays the front-right door after a lagged driver leaves", () => {
  const v = createVehicle("suv", asVehicleId("car"), 0);
  const d = riderView("d", {
    offset: seatOffset(0, seatIndex(0)),
    slot: engineSlot(0),
  });
  const p = riderView("p", {
    offset: seatOffset(0, seatIndex(2)),
    slot: engineSlot(2),
  });
  const tick = (riders: readonly RiderView[], t: number) =>
    v.tick({
      headlights: false,
      tick: t,
      riders,
      deckSeatInputs: [],
      velocity: { x: 0, y: 0, z: 0 },
      onGround: true,
      ...waterSensors(),
      blockTypes: () => [],
      solidAt: () => false,
      nearby: () => [],
    });
  tick([d, p], 0);
  tick([{ ...d, offset: seatOffset(0, seatIndex(2)) }, p], 1);
  const out = tick([p], 2);
  expect(out.finalCommands).toContainEqual({
    type: "playAnimation",
    name: "door_fr",
  });
});

describe("drive-reported ram half width", () => {
  function ramVehicle(profile: VehicleProfile) {
    let ramHalfWidth: number | undefined;
    const drive: Drive = {
      speed: SPEC.ramMinSpeed + 1,
      yaw: 0,
      resync() {},
      onDriverMounted() {},
      onSeatVacated: () => [],
      step: () => ({
        ramHalfWidth,
        impulse: { x: 0, y: 0, z: 0 },
        forward: { x: 0, z: 1 },
        commands: [],
        riders: { thirdPerson: false, underwater: false },
      }),
    };
    const vehicle = new Vehicle(asVehicleId("v"), profile, drive);
    return (reported: number | undefined, side: number, tick: number) => {
      ramHalfWidth = reported;
      return vehicle.tick({
        headlights: false,
        tick,
        riders: [],
        deckSeatInputs: [],
        velocity: { x: 0, y: 0, z: 0 },
        onGround: true,
        ...waterSensors(),
        blockTypes: () => [],
        solidAt: () => false,
        nearby: () => [
          {
            id: "target",
            offset: {
              x: side,
              y: (SPEC.ramMinDy + SPEC.ramMaxDy) / 2,
              z: profile.body.front / 2,
            },
          },
        ],
      }).hits;
    };
  }

  it("hits iff the lateral offset is within this tick's clamped width plus the target half width", async () => {
    const width = fc.integer({ min: 0, max: 80 }).map((n) => n / 4);
    await fc.assert(
      fc.property(
        width,
        fc.option(width, { nil: undefined }),
        fc.array(
          fc.option(fc.oneof(width, fc.constant(50)), { nil: undefined }),
          {
            minLength: 2,
            maxLength: 10,
          },
        ),
        width,
        (halfWidth, maxRamHalfWidth, reports, d) => {
          const profile = {
            ...SUV_PROFILE,
            body: { ...SUV_PROFILE.body, halfWidth },
            maxRamHalfWidth,
          };
          const hit = ramVehicle(profile);
          const limit = Math.max(halfWidth, maxRamHalfWidth ?? halfWidth);
          let tick = 0;
          for (const reported of reports) {
            const boundary =
              Math.min(reported ?? halfWidth, limit) + SPEC.targetHalfWidth;
            for (const side of [d, boundary, boundary + 0.01]) {
              for (const sign of [-1, 1]) {
                expect(hit(reported, sign * side, tick).length === 1).toBe(
                  side <= boundary,
                );
                tick += SPEC.ramCooldown;
              }
            }
          }
        },
      ),
    );
  });
});

it("shelters only a resting, occupied vehicle with a shelter profile", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("suv", "bulldozer"),
      fc.constantFrom("empty", "passenger", "test", "deck"),
      fc.boolean(),
      fc.boolean(),
      yaw,
      (kind, source, onGround, moving, yaw) => {
        const v = createVehicle(kind, asVehicleId("car"), yaw);
        const out = v.tick({
          headlights: false,
          ...waterSensors(),
          tick: 0,
          onGround,
          velocity: { x: 0, y: 0, z: 0 },
          riders:
            source === "passenger"
              ? [
                  riderView("passenger", {
                    seat: seatIndex(2),
                    offset: seatOffset(yaw, seatIndex(2)),
                    yaw,
                    raw: IDLE,
                  }),
                ]
              : [],
          deckSeatInputs: [],
          deckSeatRiders: source === "deck" ? [asPlayerId("deck")] : [],
          testInput: moving ? FORWARD : source === "test" ? IDLE : undefined,
          solidAt: () => false,
          blockTypes: () => [],
          nearby: () => [],
        });
        const expected =
          kind === "suv" &&
          onGround &&
          v.speed === 0 &&
          (moving || source !== "empty");
        expect(out.shelter.length > 0).toBe(expected);
        if (expected) expect(out.shelter).toContainEqual({ x: 0, y: 3, z: 0 });
      },
    ),
    { numRuns: 300 },
  );
});

describe("hostile mob contacts", () => {
  const mob = { id: "husk", hostile: true, offset: { x: 0, y: 0, z: 1 } };
  function stopped() {
    return {
      headlights: false,
      tick: SPEC.repelInterval,
      riders: [],
      deckSeatInputs: [],
      velocity: { x: 0, y: 0, z: 0 },
      onGround: true,
      ...waterSensors(),
      blockTypes: () => [],
      solidAt: () => false,
      nearby: vi.fn(() => [mob]),
    };
  }
  it.each(VEHICLE_KINDS)(
    "checks nearby only on occupied repel ticks for %s at rest",
    (kind) => {
      const v = createVehicle(kind, asVehicleId("car"), 0);
      const input = stopped();
      expect(v.tick(input).hits).toEqual([]);
      expect(input.nearby).not.toHaveBeenCalled();
      const enabled = ["suv", "camper", "bulldozer"].includes(kind);
      for (
        let tick = SPEC.repelInterval + 1;
        tick <= 2 * SPEC.repelInterval;
        tick++
      ) {
        const out = v.tick({ ...input, tick, testInput: IDLE });
        const expected = enabled && tick === 2 * SPEC.repelInterval;
        expect(input.nearby).toHaveBeenCalledTimes(expected ? 1 : 0);
        expect(out.hits.map((h) => h.id)).toEqual(expected ? ["husk"] : []);
      }
    },
  );
  it("extends the stopped bulldozer's reach to the active blade edge plus the margin", () => {
    const x = profileOf("bulldozer").maxRamHalfWidth;
    if (x === undefined) expect.unreachable();
    for (const wide of [false, true]) {
      const v = rebuildVehicle("bulldozer", asVehicleId("dozer"), 0, [], {
        wide_blade: wide,
      });
      const out = v.tick({
        ...stopped(),
        testInput: IDLE,
        nearby: () => [
          { ...mob, offset: { x: x + SPEC.repelMargin, y: 0, z: 0 } },
        ],
      });
      expect(out.hits).toHaveLength(wide ? 1 : 0);
    }
  });
  it("counts a passenger alone in either a direct or deck seat", () => {
    for (const seats of [
      { riders: [riderView("p", { seat: seatIndex(1) })] },
      { deckSeatRiders: [undefined, asPlayerId("p")] },
    ]) {
      const v = createVehicle("camper", asVehicleId("car"), 0);
      const out = v.tick({ ...stopped(), ...seats });
      expect(out.hits.map((h) => h.id)).toEqual(["husk"]);
      expect(out.driverId).toBeUndefined();
    }
  });
  function driveOnRepelTick(nearby: () => NearbyEntity[]) {
    const v = createVehicle("suv", asVehicleId("car"), 0);
    const sim = new Sim();
    sim.riders = [{ id: "d", seat: seatIndex(0), yaw: 0, raw: FORWARD }];
    const tick = 4 * SPEC.repelInterval;
    sim.run(v, tick);
    return v.tick({
      ...stopped(),
      tick,
      velocity: { ...sim.vel, y: 0 },
      riders: [riderView("d", { seat: seatIndex(0), raw: FORWARD })],
      nearby,
    });
  }
  it("a ram and a repel never hit one ID twice in a tick", async () => {
    const { halfWidth, front, rear } = SUV_PROFILE.body;
    const offsets = (min: number, max: number) =>
      fc.array(
        fc.record({
          x: fc.double({ min: -halfWidth, max: halfWidth, noNaN: true }),
          y: fc.constant(0),
          z: fc.double({ min, max, noNaN: true }),
        }),
        { minLength: 1, maxLength: 5 },
      );
    await fc.assert(
      fc.property(
        offsets(0.1, front),
        offsets(-rear, -0.1),
        (ahead, behind) => {
          const targets = [...ahead, ...behind].map((offset, i) => ({
            ...mob,
            id: `mob-${i}`,
            offset,
          }));
          const { hits } = driveOnRepelTick(() => targets);
          const pushById = new Map(hits.map((hit) => [hit.id, hit.pushUp]));
          expect(pushById.size).toBe(hits.length);
          for (const { id, offset } of targets) {
            expect(pushById.get(id)).toBe(
              offset.z > 0 ? SPEC.ramPushUp : SPEC.repelPushUp,
            );
          }
        },
      ),
    );
  });
  it("shares a query and credits the driver with a ram ahead and a repel behind", () => {
    const nearby = vi.fn(() => [
      mob,
      { ...mob, id: "behind", offset: { x: 0, y: 0, z: -1 } },
    ]);
    const out = driveOnRepelTick(nearby);
    expect(nearby).toHaveBeenCalledTimes(1);
    expect(out.driverId).toBe(asPlayerId("d"));
    expect(out.hits.map((h) => [h.id, h.pushUp])).toEqual([
      ["husk", SPEC.ramPushUp],
      ["behind", SPEC.repelPushUp],
    ]);
  });
});
