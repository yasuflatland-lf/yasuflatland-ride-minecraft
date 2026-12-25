import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asPlayerId, asVehicleId } from "../../../../../src/domain/shared/ids";
import {
  dot,
  forward,
  leftOf,
  length,
  normalizeYaw,
  type Vec2,
  type Vec3,
} from "../../../../../src/domain/shared/vec";
import type { NearbyEntity } from "../../../../../src/domain/vehicle/contact";
import type { DeckSeatSpot } from "../../../../../src/domain/vehicle/dock/dock";
import type { HoldPose } from "../../../../../src/domain/vehicle/dock/floor";
import type {
  EngineCommand,
  RestoredValues,
} from "../../../../../src/domain/vehicle/drive";
import {
  type ControlInput,
  type RawInput,
  toDriveInput,
} from "../../../../../src/domain/vehicle/driveInput";
import type { VehicleKind } from "../../../../../src/domain/vehicle/kind";
import {
  createVehicle,
  rebuildVehicle,
} from "../../../../../src/domain/vehicle/kinds/index";
import {
  floorCells,
  holdHeight,
} from "../../../../../src/domain/vehicle/kinds/sportsboat/deck";
import {
  afloatInput,
  beachedInput,
  estimateWaterDrag,
  isAfloat,
  SPORTSBOAT_DRAG,
  SPORTSBOAT_WATER,
  SportsboatDrive,
} from "../../../../../src/domain/vehicle/kinds/sportsboat/drive";
import { SPORTSBOAT_ENTITY } from "../../../../../src/domain/vehicle/kinds/sportsboat/entity";
import {
  SPORTSBOAT_MOTION,
  SPORTSBOAT_PROFILE,
} from "../../../../../src/domain/vehicle/kinds/sportsboat/profile";
import { SPORTSBOAT_SPEC } from "../../../../../src/domain/vehicle/kinds/sportsboat/spec";
import { surfaceLift } from "../../../../../src/domain/vehicle/kinds/sportsboat/surfacing";
import { SUV_MOTION } from "../../../../../src/domain/vehicle/kinds/suv/profile";
import { MOTION } from "../../../../../src/domain/vehicle/motion/constants";
import { DOCK } from "../../../../../src/domain/vehicle/motion/dock";
import {
  dockCommands,
  dockedCommand,
  undockCommands,
} from "../../../../../src/domain/vehicle/motion/dockEntity";
import { FORMS } from "../../../../../src/domain/vehicle/motion/forms";
import {
  DRIVER_SEAT,
  deckSeatRise,
  engineSlot,
  seatIndex,
  seatWorldPositions,
} from "../../../../../src/domain/vehicle/seats";
import { SPEC } from "../../../../../src/domain/vehicle/spec";
import type {
  TickOutcome,
  Vehicle,
  VehicleTickInput,
} from "../../../../../src/domain/vehicle/vehicle";
import { yaw } from "../../../../support/arbitraries";
import { recordSteps } from "../../../../support/engineCommands";
import {
  type Body,
  driveTicks,
  engineStep,
} from "../../../../support/engineModel";
import { riderView } from "../../../../support/riders";
import { waterSensors } from "../../../../support/waterDepth";

const number = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });
const rawInput: fc.Arbitrary<RawInput> = fc.record({
  moveX: number(-1, 1),
  moveY: number(-1, 1),
  jump: fc.boolean(),
});
const FULL_THROTTLE: RawInput = { moveX: 0, moveY: 1, jump: false };
const steer = number(-1, 1);
/** A stick held sideways: beyond the deadzone and within SPEC.sidewaysAngle of horizontal (ADR 0018). */
const sideways: fc.Arbitrary<RawInput> = fc
  .tuple(number(0.2, 1), fc.constantFrom(-1, 1), number(-0.9, 0.9))
  .map(([x, sign, slope]) => ({
    moveX: sign * x,
    moveY: x * slope * Math.tan((SPEC.sidewaysAngle * Math.PI) / 180),
    jump: false,
  }));

/** Signed difference between two yaws, in (-180, 180]. */
const yawDelta = (from: number, to: number) => normalizeYaw(to - from);

interface Water {
  waterDepth?: number;
  waterBelow?: boolean;
}
const AFLOAT: Water = { waterDepth: 0.5 };
const BEACHED: Water = { waterDepth: 0, waterBelow: false };
/** The usual case for a floating hull: its feet sit above the water cell (ADR 0051). */
const WATER_BELOW: Water = { waterDepth: 0, waterBelow: true };
const waterDepth = number(0.01, 5);
const SURFACING_DEPTH = SPORTSBOAT_SPEC.icebreaker.surfacing.maxDepth;
const afloatWater: fc.Arbitrary<Water> = fc.oneof(
  waterDepth.map((d) => ({ waterDepth: d })),
  fc.constant(WATER_BELOW),
  waterDepth.map((d) => ({ waterDepth: d, waterBelow: true })),
);

/** Feeds a vehicle through the engine model: apply the impulse, then the medium's drag. */
class BoatSim {
  tick = 0;
  body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };

  constructor(
    readonly vehicle: Vehicle,
    private readonly drag: number,
  ) {}

  step(
    raw: RawInput | undefined,
    water: Water,
    nearby: () => readonly NearbyEntity[] = () => [],
  ): TickOutcome {
    const out = this.vehicle.tick(
      context(this.tick++, raw, this.body.vel, water, nearby),
    );
    this.body = engineStep(
      this.body,
      out.impulse,
      { mu: this.drag, drag: this.drag },
      true,
    ).body;
    return out;
  }
}

function context(
  tick: number,
  raw: RawInput | undefined,
  velocity: Vec2,
  water: Water,
  nearby: () => readonly NearbyEntity[] = () => [],
): VehicleTickInput {
  return {
    headlights: false,
    tick,
    riders: [],
    deckSeatInputs: [],
    testInput: raw,
    velocity: { ...velocity, y: 0 },
    onGround: true,
    ...waterSensors(water.waterDepth, water.waterBelow),
    blockTypes: () => [],
    solidAt: () => false,
    nearby,
  };
}

const LEVEL = [
  { type: "setProperty", name: "trim", value: 0 },
  { type: "setProperty", name: "roll", value: 0 },
];

function withoutDriver(
  seats: readonly (DeckSeatSpot | undefined)[],
): (Vec3 | undefined)[] {
  return seats.map((seat) => seat && { x: seat.x, y: seat.y, z: seat.z });
}

function expectedDockSeatPositions(pose: HoldPose): Vec3[] {
  return seatWorldPositions(pose, SPORTSBOAT_PROFILE.seats.positions).map(
    (seat) => ({
      ...seat,
      y: pose.y + deckSeatRise(SPORTSBOAT_SPEC.seatHeight),
    }),
  );
}

function boat(heading: number): Vehicle {
  return createVehicle("sportsboat", asVehicleId("boat"), heading);
}

describe("sports boat docking (ADR 0063)", () => {
  it("places docked deck seats at the hold height plus the boat's seat rise", () => {
    const drive = new SportsboatDrive(0, { docked: true });
    const ctx = context(0, undefined, { x: 0, z: 0 }, BEACHED);
    const { dock } = drive.step(undefined, ctx);
    if (!dock) throw new Error("missing dock hold");
    const expectedY = dock.hold.y + deckSeatRise(SPORTSBOAT_SPEC.seatHeight);
    expect(dock.seats.map((seat) => seat?.y)).toEqual(
      SPORTSBOAT_PROFILE.seats.positions.map(() => expectedY),
    );
  });

  it("returns a complete dock matching its hold on every tick", async () => {
    await fc.assert(
      fc.property(
        yaw,
        afloatWater,
        number(-100, 100),
        number(-100, 100),
        fc.array(fc.option(rawInput, { nil: undefined }), {
          minLength: 1,
          maxLength: 50,
        }),
        (heading, water, x, z, inputs) => {
          const drive = new SportsboatDrive(heading, {});
          const ctx = context(0, undefined, { x: 0, z: 0 }, water);
          ctx.location = { ...ctx.location, x, z };
          const sequence = [
            ...Array<undefined>(DOCK.ticks + 1).fill(undefined),
            FULL_THROTTLE,
            ...inputs,
          ];
          sequence.forEach((raw, tick) => {
            const step = drive.step(raw, { ...ctx, tick });
            if (step.dock === undefined) return;
            expect(step.dock.cells).toStrictEqual(floorCells(step.dock.hold));
            expect(withoutDriver(step.dock.seats)).toStrictEqual(
              expectedDockSeatPositions(step.dock.hold),
            );
            step.dock.seats.forEach((seat, i) => {
              expect(seat?.driver === true).toBe(i === DRIVER_SEAT);
            });
          });
        },
      ),
    );
  });

  it("docks exactly on the twentieth consecutive still tick with a water-relative hold and floor", async () => {
    await fc.assert(
      fc.property(
        yaw,
        afloatWater,
        number(-100, 100),
        number(-100, 100),
        (heading, water, x, z) => {
          const drive = new SportsboatDrive(heading, {});
          const ctx = context(0, undefined, { x: 0, z: 0 }, water);
          ctx.location = { ...ctx.location, x, z };
          for (let tick = 1; tick < DOCK.ticks; tick++) {
            const out = drive.step(undefined, ctx);
            expect(out.dock?.hold).toBeUndefined();
            expect(out.dock?.cells).toBeUndefined();
            expect(out.commands).toStrictEqual(tick === 1 ? LEVEL : []);
          }
          const out = drive.step(undefined, ctx);
          const hold = {
            x,
            y: holdHeight(ctx.location.y, (dy) =>
              ctx.waterAt({ x: 0, y: dy, z: 0 }),
            ),
            z,
            yaw: drive.yaw,
          };
          expect(drive.speed).toBe(0);
          expect(out.commands).toStrictEqual(dockCommands());
          expect(out.dock?.hold).toStrictEqual(hold);
          if (!out.dock) throw new Error("missing dock hold");
          expect(out.dock.cells).toStrictEqual(floorCells(out.dock.hold));
          expect(withoutDriver(out.dock.seats)).toStrictEqual(
            expectedDockSeatPositions(out.dock.hold),
          );
        },
      ),
    );
  });

  it("resets the still count for any input, so a driver never docks", async () => {
    await fc.assert(
      fc.property(yaw, rawInput, afloatWater, (heading, raw, water) => {
        const drive = new SportsboatDrive(heading, {});
        const ctx = context(0, undefined, { x: 0, z: 0 }, water);
        for (let tick = 1; tick < DOCK.ticks; tick++)
          drive.step(undefined, ctx);
        drive.step(raw, ctx);
        for (let tick = 1; tick < DOCK.ticks; tick++) {
          expect(drive.step(undefined, ctx).dock?.hold).toBeUndefined();
        }
        expect(drive.step(undefined, ctx).dock?.hold).toBeDefined();
        const centered = { moveX: 0, moveY: 0, jump: raw.jump };
        for (const input of [raw, centered]) {
          const occupied = new SportsboatDrive(heading, {});
          for (let tick = 0; tick < DOCK.ticks * 3; tick++) {
            const out = occupied.step(input, ctx);
            if (input === centered) expect(occupied.speed).toBe(0);
            expect(out.dock).toBeUndefined();
            expect(out.commands).not.toContainEqual(dockedCommand(true));
          }
        }
      }),
    );
  });

  it("holds the same pose and motion without impulses or attitude commands for absent or small input", async () => {
    const smallInput = fc.record({
      moveX: number(-DOCK.stick, DOCK.stick),
      moveY: number(-DOCK.stick, DOCK.stick),
      jump: fc.boolean(),
    });
    await fc.assert(
      fc.property(
        yaw,
        afloatWater,
        fc.array(fc.option(smallInput, { nil: undefined }), {
          minLength: 1,
          maxLength: 50,
        }),
        (heading, water, inputs) => {
          const drive = new SportsboatDrive(heading, {});
          const log = recordSteps(drive);
          const ctx = context(0, undefined, { x: 0, z: 0 }, water);
          let out = drive.step(undefined, ctx);
          for (let tick = 1; tick < DOCK.ticks; tick++)
            out = drive.step(undefined, ctx);
          const hold = out.dock?.hold;
          if (!hold) throw new Error("missing dock hold");
          for (const raw of [
            ...inputs,
            { moveX: DOCK.stick, moveY: -DOCK.stick, jump: true },
          ]) {
            out = drive.step(raw, {
              ...ctx,
              location: { x: 40, y: 30, z: -20 },
              velocity: { x: 1, y: 1, z: 1 },
              waterAt: () => false,
            });
            expect(out.dock?.hold).toBe(hold);
            expect(out.dock?.cells).toStrictEqual(floorCells(hold));
            expect(out.impulse).toStrictEqual({ x: 0, y: 0, z: 0 });
            expect(out.forward).toStrictEqual(forward(drive.yaw));
            expect(out.commands).toStrictEqual([]);
            expect(log.number("trim")).toBe(0);
            expect(log.number("roll")).toBe(0);
          }
        },
      ),
    );
  });

  it("undocks on either axis above the threshold and runs normal motion that same tick", async () => {
    await fc.assert(
      fc.property(
        yaw,
        afloatWater,
        fc.constantFrom("moveX", "moveY"),
        number(DOCK.stick, 1).filter((n) => n > DOCK.stick),
        fc.constantFrom(-1, 1),
        (heading, water, axis, magnitude, sign) => {
          const drive = new SportsboatDrive(heading, {});
          const normal = new SportsboatDrive(heading, {});
          const ctx = context(0, undefined, { x: 0, z: 0 }, water);
          for (let tick = 0; tick < DOCK.ticks; tick++) {
            drive.step(undefined, ctx);
            normal.step({ moveX: 0, moveY: 0, jump: false }, ctx);
          }
          const raw = {
            moveX: 0,
            moveY: 0,
            jump: false,
            [axis]: magnitude * sign,
          };
          const expected = normal.step(raw, ctx);
          const out = drive.step(raw, ctx);
          expect(out).toStrictEqual({
            ...expected,
            commands: [...undockCommands(), ...expected.commands],
            boardDeckRiders: true,
          });
          expect(out.dock?.hold).toBeUndefined();
          expect(out.dock?.cells).toBeUndefined();
          expect(out.dock?.seats ?? []).toStrictEqual([]);
          const next = drive.step(undefined, ctx);
          expect(next).toEqual(normal.step(undefined, ctx));
          expect(next.dock?.hold).toBeUndefined();
          for (let tick = 2; tick < DOCK.ticks; tick++)
            expect(drive.step(undefined, ctx).dock?.hold).toBeUndefined();
          expect(drive.step(undefined, ctx).dock?.hold).toBeDefined();
        },
      ),
    );
  });

  it("restores a docked boat at its first location without dock or attitude commands", async () => {
    await fc.assert(
      fc.property(
        yaw,
        number(-100, 100),
        number(-60, 300),
        number(-100, 100),
        (heading, x, y, z) => {
          const drive = new SportsboatDrive(heading, { docked: true });
          const ctx = {
            ...context(0, undefined, { x: 0, z: 0 }, BEACHED),
            location: { x, y, z },
          };
          const out = drive.step(undefined, ctx);
          expect(out.dock?.hold).toStrictEqual({
            x,
            y,
            z,
            yaw: normalizeYaw(heading),
          });
          if (!out.dock) throw new Error("missing dock hold");
          expect(out.dock.cells).toStrictEqual(floorCells(out.dock.hold));
          expect(withoutDriver(out.dock.seats)).toStrictEqual(
            expectedDockSeatPositions(out.dock.hold),
          );
          expect(out.commands).toStrictEqual([]);
          drive.resync();
          const restored = drive.step(undefined, {
            ...ctx,
            location: { x: 0, y: 0, z: 0 },
          });
          expect(restored.dock?.hold).toBe(out.dock?.hold);
          expect(restored.commands).toContainEqual(dockedCommand(true));
        },
      ),
    );
  });

  it("waits for consecutive still ticks below the speed threshold in either direction", async () => {
    await fc.assert(
      fc.property(
        yaw,
        afloatWater,
        fc.constantFrom(-1, 1),
        (heading, water, sign) => {
          const drive = new SportsboatDrive(heading, {});
          const ctx = context(0, undefined, { x: 0, z: 0 }, water);
          const raw = { ...FULL_THROTTLE, moveY: sign };
          // A wall clips the coasting speed to the exact boundary, which
          // subtracting the normal drag need not reach in floating point.
          const boundary = new SportsboatDrive(0, {});
          const approaching = driveTicks(
            boundary,
            raw,
            ctx,
            10,
            SPORTSBOAT_WATER.drag,
          );
          const hit = boundary.step(undefined, {
            ...approaching,
            velocity: { x: 0, y: 0, z: sign * SPEC.stoppedSpeed },
          });
          expect(boundary.speed).toBe(sign * SPEC.stoppedSpeed);
          expect(hit.dock).toBeUndefined();
          for (let i = 1; i < DOCK.ticks; i++)
            expect(boundary.step(undefined, ctx).dock).toBeUndefined();
          expect(boundary.step(undefined, ctx).commands).toContainEqual(
            dockedCommand(true),
          );
          let moving = driveTicks(
            drive,
            raw,
            ctx,
            2 * DOCK.ticks,
            SPORTSBOAT_WATER.drag,
          );
          expect(sign * drive.speed).toBeGreaterThan(SPEC.stoppedSpeed);
          let still = 0;
          for (let tick = 0; tick < 100; tick++) {
            const out = drive.step(undefined, moving);
            still = Math.abs(drive.speed) < SPEC.stoppedSpeed ? still + 1 : 0;
            if (still === DOCK.ticks) {
              expect(out.dock?.hold).toEqual({
                ...ctx.location,
                y: holdHeight(ctx.location.y, (dy) =>
                  ctx.waterAt({ x: 0, y: dy, z: 0 }),
                ),
                yaw: drive.yaw,
              });
              expect(out.commands).toContainEqual(dockedCommand(true));
              return;
            }
            expect(out.dock).toBeUndefined();
            const { velocity: v } = moving;
            moving = {
              ...moving,
              tick: moving.tick + 1,
              velocity: {
                x: (v.x + out.impulse.x) * SPORTSBOAT_WATER.drag,
                y: 0,
                z: (v.z + out.impulse.z) * SPORTSBOAT_WATER.drag,
              },
            };
          }
          throw new Error("Boat did not dock after coasting to rest");
        },
      ),
    );
  });

  it("waits for a water column before holding a boat sensed afloat only below its feet", async () => {
    await fc.assert(
      fc.property(yaw, (heading) => {
        const drive = new SportsboatDrive(heading, {});
        const ctx = {
          ...context(0, undefined, { x: 0, z: 0 }, BEACHED),
          waterAt: (o: Vec3) => o.y === -0.3,
        };
        for (let tick = 0; tick < DOCK.ticks * 2; tick++) {
          const out = drive.step(undefined, ctx);
          expect(out.dock).toBeUndefined();
          expect(out.commands).not.toContainEqual(dockedCommand(true));
        }
        expect(
          drive.step(undefined, context(0, undefined, { x: 0, z: 0 }, AFLOAT))
            .dock?.hold,
        ).toBeDefined();
      }),
    );
  });

  it("levels residual trim when docking and keeps it level afterward", async () => {
    await fc.assert(
      fc.property(yaw, afloatWater, (heading, water) => {
        const drive = new SportsboatDrive(heading, {});
        const log = recordSteps(drive);
        const ctx = context(0, undefined, { x: 0, z: 0 }, water);
        driveTicks(
          drive,
          FULL_THROTTLE,
          ctx,
          SPORTSBOAT_SPEC.attitude.maxTrim /
            SPORTSBOAT_SPEC.attitude.trimRiseRate,
          SPORTSBOAT_WATER.drag,
        );
        expect(log.number("trim")).toBe(SPORTSBOAT_SPEC.attitude.maxTrim);
        for (let tick = 1; tick < DOCK.ticks; tick++)
          expect(drive.step(undefined, ctx).dock?.hold).toBeUndefined();
        expect(log.number("trim")).toBeGreaterThan(0);
        const out = drive.step(undefined, ctx);
        expect(out.commands.slice(-3)).toStrictEqual([
          ...dockCommands(),
          { type: "setProperty", name: "trim", value: 0 },
        ]);
        expect(log.number("trim")).toBe(0);
        expect(drive.step(undefined, ctx).commands).toStrictEqual([]);
      }),
    );
  });

  it("never docks beached and resets the count when it leaves the water", async () => {
    await fc.assert(
      fc.property(yaw, afloatWater, (heading, water) => {
        const drive = new SportsboatDrive(heading, {});
        const ctx = context(0, undefined, { x: 0, z: 0 }, water);
        for (let tick = 1; tick < DOCK.ticks; tick++)
          drive.step(undefined, ctx);
        for (let tick = 0; tick < DOCK.ticks * 3; tick++) {
          const out = drive.step(
            undefined,
            context(tick, undefined, { x: 0, z: 0 }, BEACHED),
          );
          expect(out.dock?.hold).toBeUndefined();
          expect(out.commands).not.toContainEqual(dockedCommand(true));
        }
        for (let tick = 1; tick < DOCK.ticks; tick++)
          expect(drive.step(undefined, ctx).dock?.hold).toBeUndefined();
        expect(drive.step(undefined, ctx).dock?.hold).toBeDefined();
      }),
    );
  });
  it("keeps the hold yaw when a driver mounts a docked or restored docked boat", async () => {
    const smallStick = number(-DOCK.stick, DOCK.stick);
    await fc.assert(
      fc.property(
        yaw,
        yaw,
        afloatWater,
        smallStick,
        smallStick,
        fc.boolean(),
        (heading, driverYaw, water, moveX, moveY, restored) => {
          const vehicle = restored
            ? rebuildVehicle("sportsboat", asVehicleId("boat"), heading, [], {
                docked: true,
              })
            : boat(heading);
          if (!restored)
            for (let tick = 0; tick < DOCK.ticks; tick++)
              vehicle.tick(context(tick, undefined, { x: 0, z: 0 }, water));
          const seat = SPORTSBOAT_PROFILE.seats.positions[0];
          if (seat === undefined) throw new Error("no driver seat");
          const f = forward(heading);
          const left = leftOf(f);
          const driver = riderView("driver", {
            offset: {
              x: left.x * seat.x + f.x * seat.z,
              z: left.z * seat.x + f.z * seat.z,
            },
            yaw: driverYaw,
            raw: { moveX, moveY, jump: false },
          });
          let hold: HoldPose | undefined;
          for (let tick = 0; tick < DOCK.ticks; tick++) {
            const out = vehicle.tick({
              ...context(tick, undefined, { x: 0, z: 0 }, water),
              riders: [driver],
            });
            if (!out.dock) throw new Error("the boat undocked");
            hold ??= out.dock.hold;
            expect(out.dock.hold).toBe(hold);
            expect(out.yaw).toBe(hold.yaw);
            expect(out.yaw).toBe(normalizeYaw(heading));
            expect(out.driverId).toBe("driver");
          }
        },
      ),
    );
  });
});

const anyInput: fc.Arbitrary<ControlInput> = fc.record({
  throttle: number(-1, 1),
  steer: number(-1, 1),
  jump: fc.boolean(),
  sideways: fc.boolean(),
});

it("afloat keeps throttle and steering, maps sideways to creep, and ignores Jump (ADR 0089)", async () => {
  await fc.assert(
    fc.property(anyInput, (input) => {
      expect(afloatInput(input)).toEqual({
        throttle: input.throttle,
        steer: input.steer,
        creep: input.sideways,
      });
    }),
  );
});

describe("beachedInput (ADR 0080)", () => {
  it("keeps reverse throttle and steering and drops forward throttle, creep, and the handbrake", async () => {
    await fc.assert(
      fc.property(anyInput, (input) => {
        expect(beachedInput(input)).toStrictEqual({
          throttle: Math.min(0, input.throttle),
          steer: input.steer,
          handbrake: false,
          creep: false,
        });
      }),
    );
  });
});

describe("isAfloat (ADR 0051)", () => {
  it("is afloat with water at the feet or 0.3 blocks below them, and beached otherwise", async () => {
    await fc.assert(
      fc.property(number(-2, 10), fc.boolean(), (depth, below) => {
        let probes = 0;
        expect(
          isAfloat(depth, () => {
            probes++;
            return below;
          }),
        ).toBe(depth > 0 || below);
        expect(probes).toBe(depth <= 0 ? 1 : 0);
      }),
    );
  });
});

describe("estimateWaterDrag (ADR 0053)", () => {
  const estimate = number(SPORTSBOAT_DRAG.min, SPORTSBOAT_DRAG.max);
  const vector = fc.record({ x: number(-3, 3), z: number(-3, 3) });
  const given = fc.tuple(yaw, number(0.1, 3)).map(([heading, speed]) => {
    const f = forward(heading);
    return { x: f.x * speed, z: f.z * speed };
  });

  it("stays within the bounds for every sample and previous estimate", async () => {
    await fc.assert(
      fc.property(
        fc.option(number(-2, 2), { nil: undefined }),
        fc.option(vector, { nil: undefined }),
        vector,
        (prev, given, observed) => {
          const next = estimateWaterDrag(prev, given, observed);
          expect(next).toBeGreaterThanOrEqual(SPORTSBOAT_DRAG.min);
          expect(next).toBeLessThanOrEqual(SPORTSBOAT_DRAG.max);
        },
      ),
    );
  });

  it("converges to a constant true ratio at every heading", async () => {
    await fc.assert(
      fc.property(estimate, estimate, given, (prev, ratio, given) => {
        let drag = prev;
        const observed = { x: ratio * given.x, z: ratio * given.z };
        for (let t = 0; t < 60; t++)
          drag = estimateWaterDrag(drag, given, observed);
        expect(Math.abs(drag - ratio)).toBeLessThan(0.01);
      }),
    );
  });

  it("ignores a wall hit on either axis even when the other axis keeps its velocity", async () => {
    await fc.assert(
      fc.property(
        estimate,
        number(0.1, 3),
        number(0, 0.49),
        fc.boolean(),
        fc.boolean(),
        (prev, magnitude, kept, onX, reverse) => {
          const axis = reverse ? -magnitude : magnitude;
          const given = { x: axis, z: axis };
          const observed = onX
            ? { x: axis * prev * kept, z: axis * prev }
            : { x: axis * prev, z: axis * prev * kept };
          expect(estimateWaterDrag(prev, given, observed)).toBe(prev);
        },
      ),
    );
  });

  it("samples an axis that keeps just over half the estimate and skips one just under it, so the threshold follows the estimate", async () => {
    // Every ratio drawn here lies under the fixed 0.5 of MOTION.blockedRatio, so
    // a threshold that ignored the estimate would skip the sampled side too.
    await fc.assert(
      fc.property(
        number(SPORTSBOAT_DRAG.min, SPORTSBOAT_DRAG.max),
        number(0.1, 3),
        number(0.01, 0.99),
        fc.boolean(),
        fc.boolean(),
        (prev, magnitude, t, onX, reverse) => {
          const threshold = prev * MOTION.blockedRatio;
          const axis = reverse ? -magnitude : magnitude;
          const given = { x: axis, z: axis };
          // The other axis sets the sample to the bound farther from prev.
          const sample =
            prev < (SPORTSBOAT_DRAG.min + SPORTSBOAT_DRAG.max) / 2
              ? SPORTSBOAT_DRAG.max
              : SPORTSBOAT_DRAG.min;
          const at = (ratio: number) => {
            const other = 2 * sample - ratio;
            return onX
              ? { x: axis * ratio, z: axis * other }
              : { x: axis * other, z: axis * ratio };
          };
          const above = threshold + t * (MOTION.blockedRatio - threshold);
          const sampled = estimateWaterDrag(prev, given, at(above));
          expect(sampled).toBeCloseTo(prev * 0.9 + sample * 0.1, 12);
          expect(Math.abs(sampled - prev)).toBeGreaterThan(0.01);
          expect(estimateWaterDrag(prev, given, at(threshold * t))).toBe(prev);
        },
      ),
    );
  });

  it("keeps the estimate without a previous given velocity or below the sampling threshold", async () => {
    await fc.assert(
      fc.property(
        estimate,
        yaw,
        number(0, SPORTSBOAT_DRAG.minGiven * 0.99),
        vector,
        (prev, heading, speed, observed) => {
          const f = forward(heading);
          expect(estimateWaterDrag(prev, undefined, observed)).toBe(prev);
          expect(
            estimateWaterDrag(
              prev,
              { x: f.x * speed, z: f.z * speed },
              observed,
            ),
          ).toBe(prev);
        },
      ),
    );
    expect(estimateWaterDrag(undefined, undefined, { x: 0, z: 0 })).toBe(
      SPORTSBOAT_DRAG.initial,
    );
  });

  it("clamps the sample before averaging rather than only clamping the result", () => {
    expect(estimateWaterDrag(0.83, { x: 1, z: 0 }, { x: 2, z: 0 })).toBeCloseTo(
      0.842,
      12,
    );
    expect(
      estimateWaterDrag(0.83, { x: 1, z: 0 }, { x: 0.5, z: 0 }),
    ).toBeCloseTo(0.817, 12);
  });
});

describe("SportsboatDrive (ADR 0051)", () => {
  it("carries the water estimate afloat and beached, and a higher estimate gives less velocity for the same target", async () => {
    await fc.assert(
      fc.property(yaw, number(SPORTSBOAT_DRAG.min, 0.89), (heading, low) => {
        const ctx = context(0, FULL_THROTTLE, { x: 0, z: 0 }, AFLOAT);
        const drive = new SportsboatDrive(heading, {});
        const higher = new SportsboatDrive(heading, {});
        const ticks = 15;
        const a = driveTicks(drive, FULL_THROTTLE, ctx, ticks, low);
        const b = driveTicks(higher, FULL_THROTTLE, ctx, ticks, low + 0.04);
        const given = { x: a.velocity.x / low, z: a.velocity.z / low };
        const givenHigher = length(b.velocity) / (low + 0.04);
        expect(givenHigher).toBeLessThan(length(given));

        const sample = 0.9;
        const previous = (ticks * SPORTSBOAT_MOTION.accel) / length(given);
        const updated =
          previous + (sample - previous) * SPORTSBOAT_DRAG.smoothing;
        const observed = { x: given.x * sample, z: given.z * sample };
        const next = drive.step(FULL_THROTTLE, {
          ...a,
          velocity: { ...observed, y: 0 },
        });
        const speed = (ticks + 1) * SPORTSBOAT_MOTION.accel;
        expect(dot(next.impulse, next.forward) + length(observed)).toBeCloseTo(
          speed / updated,
          12,
        );

        drive.step(FULL_THROTTLE, {
          ...ctx,
          ...waterSensors(BEACHED.waterDepth, BEACHED.waterBelow),
        });
        const afloat = drive.step(FULL_THROTTLE, ctx);
        expect(dot(afloat.impulse, afloat.forward)).toBeCloseTo(
          (speed - SPORTSBOAT_MOTION.drag + SPORTSBOAT_MOTION.accel) / updated,
          12,
        );
      }),
    );
  });

  it("makes one wall decision per tick: a tick taken as a drag sample never lowers the speed, and a skipped one does", async () => {
    await fc.assert(
      fc.property(number(0.0001, 0.0005), (over) => {
        const drag = SPORTSBOAT_WATER.drag;
        const heading = -10;
        const ticks = 10;
        const ctx = context(0, FULL_THROTTLE, { x: 0, z: 0 }, AFLOAT);
        const run = (margin: number) => {
          const drive = new SportsboatDrive(heading, {});
          const moving = driveTicks(drive, FULL_THROTTLE, ctx, ticks, drag);
          const given = {
            x: moving.velocity.x / drag,
            z: moving.velocity.z / drag,
          };
          const velocity = {
            x: given.x * (drag * MOTION.blockedRatio + margin),
            y: 0,
            z: given.z * (drag + 0.03),
          };
          const step = drive.step(FULL_THROTTLE, { ...moving, velocity });
          return {
            forward: step.forward,
            given,
            target: {
              x: velocity.x + step.impulse.x,
              z: velocity.z + step.impulse.z,
            },
            velocity,
          };
        };
        const sampled = run(over);
        const sample =
          dot(sampled.given, sampled.velocity) /
          dot(sampled.given, sampled.given);
        const updated = drag + (sample - drag) * SPORTSBOAT_DRAG.smoothing;
        expect(updated * MOTION.blockedRatio).toBeGreaterThan(
          drag * MOTION.blockedRatio + over,
        );
        expect(dot(sampled.target, sampled.forward) * updated).toBeCloseTo(
          (ticks + 1) * SPORTSBOAT_MOTION.accel,
          12,
        );

        const skipped = run(-over);
        expect(skipped.target.z * drag).toBeCloseTo(skipped.velocity.z, 12);
      }),
    );
  });

  it("is the sports boat's drive and keeps no form, gear, or bank whatever form it is given", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...FORMS), yaw, (form, heading) => {
        // Widened on purpose: the boat must ignore a form it is not declared to restore
        const restored: RestoredValues = { form };
        const drive = new SportsboatDrive(heading, restored);
        const step = drive.step(
          undefined,
          context(0, undefined, { x: 0, z: 0 }, AFLOAT),
        );
        // At rest the first tick only levels the hull (ADR 0059)
        expect(step.commands).toStrictEqual(LEVEL);
        expect(step.riders).toStrictEqual({
          thirdPerson: false,
          underwater: false,
        });
        const rebuilt = rebuildVehicle(
          "sportsboat",
          asVehicleId("boat"),
          heading,
          [],
          {
            form,
          },
        );
        const out = rebuilt.tick(context(0, undefined, { x: 0, z: 0 }, AFLOAT));
        expect(out.stepCommands).toStrictEqual([
          ...LEVEL,
          { type: "setProperty", name: "monitor", value: 0 },
        ]);
        expect(out.riders).toStrictEqual({
          thirdPerson: false,
          underwater: false,
        });
      }),
    );
  });

  it("afloat at full throttle, rises to the boat's top speed above the SUV's and never exceeds it", async () => {
    await fc.assert(
      fc.property(yaw, fc.boolean(), afloatWater, (heading, jump, water) => {
        const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
        for (let i = 0; i < 120; i++) {
          sim.step({ ...FULL_THROTTLE, jump }, water);
          expect(length(sim.body.vel)).toBeLessThanOrEqual(
            SPORTSBOAT_MOTION.maxSpeed + 1e-9,
          );
        }
        expect(length(sim.body.vel)).toBeCloseTo(SPORTSBOAT_MOTION.maxSpeed, 9);
        expect(sim.vehicle.speed).toBe(SPORTSBOAT_MOTION.maxSpeed);
        expect(sim.vehicle.speed).toBeGreaterThan(SUV_MOTION.maxSpeed);
      }),
    );
  });

  it("with water only 0.3 blocks below the feet, drives exactly as with water at the feet", async () => {
    await fc.assert(
      fc.property(
        yaw,
        number(0.01, SURFACING_DEPTH),
        fc.array(fc.option(rawInput, { nil: undefined }), {
          minLength: 1,
          maxLength: 80,
        }),
        (heading, depth, inputs) => {
          const below = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          const atFeet = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          for (const raw of inputs) {
            expect(below.step(raw, WATER_BELOW)).toStrictEqual(
              atFeet.step(raw, { waterDepth: depth }),
            );
          }
        },
      ),
    );
  });

  it("afloat with the stick pulled back, reverses up to the boat's reverse limit", async () => {
    await fc.assert(
      fc.property(yaw, fc.integer({ min: 1, max: 80 }), (heading, ticks) => {
        const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
        for (let i = 0; i < ticks; i++) {
          sim.step({ moveX: 0, moveY: -1, jump: false }, AFLOAT);
          expect(sim.vehicle.speed).toBeLessThan(0);
          expect(sim.vehicle.speed).toBeGreaterThanOrEqual(
            -SPORTSBOAT_MOTION.maxReverse,
          );
        }
      }),
    );
  });

  it("afloat at speed, turns against the stick by the profile's turnRate, and the other way in reverse", async () => {
    await fc.assert(
      fc.property(
        yaw,
        steer,
        fc.constantFrom(1, -1),
        afloatWater,
        (heading, s, direction, water) => {
          const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          const stick = { moveX: 0, moveY: direction, jump: false };
          // 20 ticks take the boat past steerFullSpeed both ways.
          for (let i = 0; i < 20; i++) sim.step(stick, water);
          const before = sim.vehicle.yaw;
          sim.step({ ...stick, moveX: s }, water);
          expect(
            Math.abs(sim.vehicle.speed) / SPORTSBOAT_MOTION.steerFullSpeed,
          ).toBeGreaterThanOrEqual(1);
          expect(yawDelta(before, sim.vehicle.yaw)).toBeCloseTo(
            -direction * s * SPORTSBOAT_MOTION.turnRate,
            9,
          );
        },
      ),
    );
  });

  it("turns by the boat turn rate per tick while under way", async () => {
    await fc.assert(
      fc.property(
        yaw,
        steer,
        fc.integer({ min: 11, max: 22 }),
        afloatWater,
        (heading, s, throttleTicks, water) => {
          const drive = new SportsboatDrive(heading, {});
          const ctx = context(0, undefined, { x: 0, z: 0 }, water);
          const moving = driveTicks(
            drive,
            FULL_THROTTLE,
            ctx,
            throttleTicks,
            SPORTSBOAT_WATER.drag,
          );
          const out = drive.step({ ...FULL_THROTTLE, moveX: s }, moving);
          const turned = forward(heading - s * SPORTSBOAT_MOTION.turnRate);
          // Wrapping a large heading before converting to radians changes the last few bits.
          expect(out.forward.x).toBeCloseTo(turned.x, 9);
          expect(out.forward.z).toBeCloseTo(turned.z, 9);
        },
      ),
    );
  });

  it("caps afloat velocity on the first tick that would exceed top speed", () => {
    const drive = new SportsboatDrive(0, {});
    const ctx = context(0, undefined, { x: 0, z: 0 }, AFLOAT);
    const ticks =
      Math.floor(SPORTSBOAT_MOTION.maxSpeed / SPORTSBOAT_MOTION.accel) + 1;
    const moving = driveTicks(
      drive,
      FULL_THROTTLE,
      ctx,
      ticks,
      SPORTSBOAT_WATER.drag,
    );
    expect(drive.speed).toBe(SPORTSBOAT_MOTION.maxSpeed);
    expect(moving.velocity.z).toBeCloseTo(SPORTSBOAT_MOTION.maxSpeed, 12);
  });

  it("afloat with the stick held sideways, settles at creep speed from rest or from full speed and keeps turning", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc.integer({ min: 0, max: 120 }),
        sideways,
        afloatWater,
        (heading, throttleTicks, stick, water) => {
          const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          for (let i = 0; i < throttleTicks; i++)
            sim.step(FULL_THROTTLE, water);
          for (let i = 0; i < 100; i++) sim.step(stick, water);
          expect(sim.vehicle.speed).toBe(SPORTSBOAT_SPEC.creepSpeed);
          const before = sim.vehicle.yaw;
          sim.step(stick, water);
          expect(yawDelta(before, sim.vehicle.yaw)).toBeCloseTo(
            -stick.moveX * SPORTSBOAT_MOTION.turnRate,
            9,
          );
        },
      ),
    );
  });

  it("beached, never gains forward speed and never passes the reverse limit, whatever the input", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc.integer({ min: 0, max: 80 }),
        fc.array(fc.option(rawInput, { nil: undefined }), {
          minLength: 1,
          maxLength: 80,
        }),
        (heading, afloatTicks, inputs) => {
          const sim = new BoatSim(boat(heading), MOTION.defaultFriction);
          for (let i = 0; i < afloatTicks; i++) sim.step(FULL_THROTTLE, AFLOAT);
          for (const raw of inputs) {
            const before = sim.vehicle.speed;
            sim.step(raw, BEACHED);
            expect(sim.vehicle.speed).toBeLessThanOrEqual(Math.max(before, 0));
            expect(sim.vehicle.speed).toBeGreaterThanOrEqual(
              -SPORTSBOAT_MOTION.maxReverse,
            );
          }
        },
      ),
    );
  });

  it("beached without the stick pulled back, never gains speed and coasts to a stop", async () => {
    const notBack = fc
      .option(rawInput, { nil: undefined })
      .filter((raw) => raw === undefined || toDriveInput(raw).throttle >= 0);
    await fc.assert(
      fc.property(
        yaw,
        fc.integer({ min: 0, max: 80 }),
        fc.array(notBack, { minLength: 60, maxLength: 80 }),
        (heading, afloatTicks, inputs) => {
          const sim = new BoatSim(boat(heading), MOTION.defaultFriction);
          for (let i = 0; i < afloatTicks; i++) sim.step(FULL_THROTTLE, AFLOAT);
          let speed = Math.abs(sim.vehicle.speed);
          for (const raw of inputs) {
            sim.step(raw, BEACHED);
            expect(Math.abs(sim.vehicle.speed)).toBeLessThanOrEqual(speed);
            speed = Math.abs(sim.vehicle.speed);
          }
          expect(sim.vehicle.speed).toBe(0);
        },
      ),
    );
  });

  it("beached with the stick pulled back, reverses within the reverse limit and reaches it within 30 ticks at full reverse", async () => {
    await fc.assert(
      fc.property(yaw, number(-1, -0.25), (heading, moveY) => {
        const sim = new BoatSim(boat(heading), MOTION.defaultFriction);
        const stick = { moveX: 0, moveY, jump: false };
        for (let i = 0; i < 30; i++) {
          sim.step(stick, BEACHED);
          expect(sim.vehicle.speed).toBeLessThan(0);
          expect(sim.vehicle.speed).toBeGreaterThanOrEqual(
            -SPORTSBOAT_MOTION.maxReverse,
          );
        }
        if (moveY <= -SPEC.throttleFullAt)
          expect(sim.vehicle.speed).toBe(-SPORTSBOAT_MOTION.maxReverse);
      }),
    );
  });

  it("beached and reversing, turns the other way from the stick by the profile's turnRate", async () => {
    await fc.assert(
      fc.property(yaw, steer, (heading, s) => {
        const sim = new BoatSim(boat(heading), MOTION.defaultFriction);
        const stick = { moveX: 0, moveY: -1, jump: false };
        for (let i = 0; i < 20; i++) sim.step(stick, BEACHED);
        const before = sim.vehicle.yaw;
        sim.step({ ...stick, moveX: s }, BEACHED);
        expect(yawDelta(before, sim.vehicle.yaw)).toBeCloseTo(
          s * SPORTSBOAT_MOTION.turnRate,
          9,
        );
      }),
    );
  });

  it("lifts an afloat hull by surfaceLift when the water over the feet is too deep, and never when beached", async () => {
    const out = boat(0).tick(
      context(0, undefined, { x: 0, z: 0 }, { waterDepth: 2 }),
    );
    expect(out.impulse.y).toBe(surfaceLift(2));
    expect(out.impulse.y).toBeGreaterThan(0);
    await fc.assert(
      fc.property(
        yaw,
        number(
          SURFACING_DEPTH + 0.01,
          SPORTSBOAT_SPEC.hull.collisionHeight + 1,
        ),
        rawInput,
        (heading, depth, raw) => {
          const deep = boat(heading).tick(
            context(0, raw, { x: 0, z: 0 }, { waterDepth: depth }),
          );
          expect(deep.impulse.y).toBeCloseTo(surfaceLift(depth), 6);
          const beached = boat(heading).tick(
            context(0, raw, { x: 0, z: 0 }, {}),
          );
          expect(beached.impulse.y).toBe(0);
        },
      ),
    );
  });

  it("never pushes vertically at normal depth and sends only attitude, docking and monitor commands, never a form, bank, or gear, for any inputs and surroundings", async () => {
    const tick = fc.record({
      raw: fc.option(rawInput, { nil: undefined }),
      waterDepth: fc.option(number(0, SURFACING_DEPTH), { nil: undefined }),
      waterBelow: fc.option(fc.boolean(), { nil: undefined }),
      onGround: fc.boolean(),
      velocity: fc.record({ x: number(-2, 2), z: number(-2, 2) }),
      solid: fc.boolean(),
    });
    await fc.assert(
      fc.property(
        yaw,
        fc.array(tick, { minLength: 1, maxLength: 60 }),
        (heading, ticks) => {
          const vehicle = boat(heading);
          ticks.forEach((t, i) => {
            const out = vehicle.tick({
              ...context(i, t.raw, t.velocity, {
                waterDepth: t.waterDepth,
                waterBelow: t.waterBelow,
              }),
              onGround: t.onGround,
              solidAt: () => t.solid,
            });
            expect(out.impulse.y).toBe(0);
            for (const command of out.stepCommands) {
              if (
                command.type === "triggerEvent" ||
                (command.type === "setProperty" && command.name === "docked")
              ) {
                expect([...dockCommands(), ...undockCommands()]).toContainEqual(
                  command,
                );
                continue;
              }
              if (
                command.type === "setProperty" &&
                command.name === "monitor"
              ) {
                expect(command.value).toBe(0);
                continue;
              }
              expect(command).toMatchObject({ type: "setProperty" });
              const { name, value } = command as {
                name: "trim" | "roll";
                value: number;
              };
              const [min, max] = SPORTSBOAT_ENTITY.properties[name].range;
              expect(value).toBeGreaterThanOrEqual(min);
              expect(value).toBeLessThanOrEqual(max);
            }
            expect(out.riders).toStrictEqual({
              thirdPerson: false,
              underwater: false,
            });
          });
        },
      ),
    );
  });

  it("ignores jump afloat or beached (ADR 0089)", async () => {
    // The boat maps Jump to nothing (ADR 0089), so a held Jump changes no step.
    const water = fc.oneof(
      afloatWater,
      fc.constant(BEACHED),
      fc.constant<Water>({}),
    );
    await fc.assert(
      fc.property(
        yaw,
        fc.integer({ min: 0, max: 55 }),
        fc.constantFrom(-1, 1),
        fc.record({ x: number(-2, 2), z: number(-2, 2) }),
        water,
        fc.boolean(),
        rawInput,
        (heading, ticks, direction, velocity, w, onGround, raw) => {
          const ctx = { ...context(0, undefined, velocity, w), onGround };
          const run = (jump: boolean) => {
            const drive = new SportsboatDrive(heading, {});
            driveTicks(
              drive,
              { ...FULL_THROTTLE, moveY: direction },
              context(0, undefined, { x: 0, z: 0 }, AFLOAT),
              ticks,
              SPORTSBOAT_WATER.drag,
            );
            return [
              drive.step({ ...raw, jump }, ctx),
              drive.step(raw, { ...ctx, tick: ctx.tick + 1 }),
            ];
          };
          expect(run(true)).toStrictEqual(run(false));
        },
      ),
    );
  });

  it("keeps the water drag estimate and the along-wall speed while pressed against a shore at an angle (ADR 0053, 0081)", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 10, max: 80 }), (theta) => {
        const drive = new SportsboatDrive(-90 + theta, {});
        let vel: Vec2 = { x: 0, z: 0 };
        let drag: number | undefined;
        let given: Vec2 | undefined;
        let drag0: number | undefined;
        let impact = 0;
        for (let t = 0; t < 140; t++) {
          const out = drive.step(
            FULL_THROTTLE,
            context(t, FULL_THROTTLE, vel, AFLOAT),
          );
          drag = estimateWaterDrag(drag, given, vel);
          given = { x: vel.x + out.impulse.x, z: vel.z + out.impulse.z };

          expect(out.impulse.x).toBeCloseTo(
            (out.forward.x * drive.speed) / drag - vel.x,
            14,
          );
          expect(out.impulse.z).toBeCloseTo(
            (out.forward.z * drive.speed) / drag - vel.z,
            14,
          );
          const x = t >= 80 ? 0 : given.x;
          vel = { x: x * 0.85, z: given.z * 0.85 };
          if (t === 80) {
            drag0 = drag;
            impact = vel.z;
          }
          if (t > 80) {
            expect(drag).toBe(drag0);
            expect(Math.abs(vel.z - impact)).toBeLessThanOrEqual(1e-6);
            expect(drive.speed).toBeGreaterThan(0);
          }
        }
        expect(impact).toBeGreaterThan(0);
        const wall = context(140, FULL_THROTTLE, vel, AFLOAT);
        const before = drive.step(FULL_THROTTLE, wall);
        expect(before.impulse.x).toBeGreaterThan(0);
        const after = drive.step(FULL_THROTTLE, { ...wall, tick: 141 });
        expect(after.impulse).toEqual(before.impulse);
      }),
    );
  });
});

describe("a sports boat Vehicle (ADR 0051)", () => {
  it("rams a target 4.1 blocks ahead at speed and not one 4.4 ahead, while an SUV at the same speed rams neither", async () => {
    const drive = (kind: VehicleKind, heading: number, ticks: number) => {
      const vehicle = createVehicle(kind, asVehicleId(kind), heading);
      const afloat = kind === "sportsboat";
      const sim = new BoatSim(
        vehicle,
        afloat ? SPORTSBOAT_WATER.drag : MOTION.defaultFriction,
      );
      const water = afloat ? AFLOAT : BEACHED;
      for (let i = 0; i < ticks; i++) sim.step(FULL_THROTTLE, water);
      const f = forward(vehicle.yaw);
      const left = leftOf(f);
      const ahead = (id: string, blocks: number, lateral = 0): NearbyEntity => {
        const offset: Vec3 = {
          x: f.x * blocks + left.x * lateral,
          y: 0,
          z: f.z * blocks + left.z * lateral,
        };
        return { id, offset };
      };
      const out = sim.step(FULL_THROTTLE, water, () => [
        ahead("near", 4.1),
        ahead("far", 4.4),
        ahead("insideWidth", 4.1, 1.55),
        ahead("outsideWidth", 4.1, 1.7),
      ]);
      return { speed: vehicle.speed, hits: out.hits.map((h) => h.id) };
    };
    await fc.assert(
      fc.property(yaw, fc.integer({ min: 10, max: 35 }), (heading, ticks) => {
        const boatRun = drive("sportsboat", heading, ticks);
        const suvRun = drive("suv", heading, ticks);
        expect(boatRun.speed).toBeGreaterThan(SPEC.ramMinSpeed);
        expect(suvRun.speed).toBeCloseTo(boatRun.speed, 9);
        expect(boatRun.hits).toStrictEqual(["near", "insideWidth"]);
        expect(suvRun.hits).toStrictEqual([]);
      }),
    );
    expect(SPORTSBOAT_PROFILE.body.halfWidth).toBe(1.17);
  });

  it("seats riders by its own positions and emits no seat commands when one leaves", async () => {
    expect(SPORTSBOAT_PROFILE.seats.positions[0]).toStrictEqual({
      x: -0.6125,
      z: 0.15,
    });
    await fc.assert(
      fc.property(
        yaw,
        fc.integer({ min: 0, max: 3 }),
        rawInput,
        (heading, seat, raw) => {
          const vehicle = boat(heading);
          const local = SPORTSBOAT_PROFILE.seats.positions[seat];
          if (local === undefined) throw new Error(`no seat ${seat}`);
          const f = forward(heading);
          const left = leftOf(f);
          const rider = {
            id: asPlayerId("rider"),
            slot: engineSlot(seat),
            offset: {
              x: left.x * local.x + f.x * local.z,
              z: left.z * local.x + f.z * local.z,
            },
            yaw: heading,
            raw,
          };
          const seated = vehicle.tick({
            ...context(0, undefined, { x: 0, z: 0 }, AFLOAT),
            riders: [rider],
          });
          expect(seated.driverId).toBe(seat === 0 ? "rider" : undefined);
          const vacated = vehicle.tick(
            context(1, undefined, { x: 0, z: 0 }, AFLOAT),
          );
          expect(vacated.finalCommands).toStrictEqual([]);
        },
      ),
    );
  });
});

it("cannot accelerate forward with water only above an airborne boat", () => {
  const drive = new SportsboatDrive(0, {});
  drive.step(FULL_THROTTLE, {
    ...context(0, FULL_THROTTLE, { x: 0, z: 0 }, BEACHED),
    location: { x: 0, y: 0.5, z: 0 },
    onGround: false,
    solidAt: () => false,
    waterAt: (o) => Math.floor(0.5 + o.y) === 1,
  });
  expect(drive.speed).toBe(0);
});

it("queries below the boat only when its depth query is dry", async () => {
  await fc.assert(
    fc.property(fc.boolean(), fc.boolean(), (atFeet, below) => {
      const drive = new SportsboatDrive(0, {});
      const ctx = context(0, FULL_THROTTLE, { x: 0, z: 0 }, BEACHED);
      const probes: number[] = [];
      drive.step(FULL_THROTTLE, {
        ...ctx,
        waterAt: (o) => {
          probes.push(o.y);
          return o.y === -0.3 ? below : atFeet;
        },
      });
      expect(probes.filter((y) => y === -0.3)).toEqual(atFeet ? [] : [-0.3]);
    }),
  );
});

it("drives and docks on lava with the same surface sensing as water", () => {
  const drive = new SportsboatDrive(0, {});
  const ctx = context(0, FULL_THROTTLE, { x: 0, z: 0 }, BEACHED);
  const step = drive.step(FULL_THROTTLE, {
    ...ctx,
    lavaAt: (offset) => offset.y <= 0.5,
  });
  expect(step.impulse.z).toBeGreaterThan(0);
});

/** The trim and roll a vehicle last sent, starting level. */
class Attitude {
  trim = 0;
  roll = 0;

  read(out: TickOutcome): void {
    for (const command of out.stepCommands) {
      if (command.type !== "setProperty") continue;
      if (command.name === "trim") this.trim = command.value as number;
      if (command.name === "roll") this.roll = command.value as number;
    }
  }
}

describe("a sports boat's trim and roll (ADR 0059, ADR 0079)", () => {
  it("afloat at full throttle, lifts the bow fully while gaining speed and levels it at top speed", async () => {
    await fc.assert(
      fc.property(yaw, afloatWater, (heading, water) => {
        const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
        const attitude = new Attitude();
        let peak = 0;
        for (let i = 0; i < 40; i++) {
          attitude.read(sim.step(FULL_THROTTLE, water));
          peak = Math.max(peak, attitude.trim);
        }
        expect(peak).toBe(SPORTSBOAT_SPEC.attitude.maxTrim);
        for (let i = 0; i < 80; i++)
          attitude.read(sim.step(FULL_THROTTLE, water));
        expect(sim.vehicle.speed).toBe(SPORTSBOAT_MOTION.maxSpeed);
        expect(attitude.trim).toBe(0);
        expect(attitude.roll).toBe(0);
      }),
    );
  });

  it("beached, keeps the hull level whatever the input", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc.array(rawInput, { maxLength: 40 }),
        (heading, inputs) => {
          const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          const attitude = new Attitude();
          for (const raw of inputs) {
            attitude.read(sim.step(raw, BEACHED));
            expect(attitude.trim).toBe(0);
            expect(attitude.roll).toBe(0);
          }
        },
      ),
    );
  });

  it("at top speed, rolls into a full turn, right side down when the heading turns right, then levels after it", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc.constantFrom(1, -1),
        afloatWater,
        (heading, side, water) => {
          const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          const attitude = new Attitude();
          for (let i = 0; i < 120; i++)
            attitude.read(sim.step(FULL_THROTTLE, water));
          const turning = { ...FULL_THROTTLE, moveX: side };
          const before = sim.vehicle.yaw;
          attitude.read(sim.step(turning, water));
          const right = yawDelta(before, sim.vehicle.yaw) > 0;
          for (let i = 0; i < 20; i++) attitude.read(sim.step(turning, water));
          expect(Math.abs(attitude.roll)).toBeGreaterThan(
            SPORTSBOAT_SPEC.attitude.maxRoll * 0.8,
          );
          expect(attitude.roll > 0).toBe(right);
          for (let i = 0; i < 20; i++)
            attitude.read(sim.step(FULL_THROTTLE, water));
          expect(attitude.roll).toBe(0);
        },
      ),
    );
  });

  it("afloat and reversing with steer, rolls by the sign of speed times the heading change", async () => {
    await fc.assert(
      fc.property(
        yaw,
        fc.constantFrom(1, -1),
        afloatWater,
        (heading, side, water) => {
          const sim = new BoatSim(boat(heading), SPORTSBOAT_WATER.drag);
          const attitude = new Attitude();
          const stick = { moveX: 0.5 * side, moveY: -1, jump: false };
          let dyaw = 0;
          for (let i = 0; i < 20; i++) {
            const before = sim.vehicle.yaw;
            attitude.read(sim.step(stick, water));
            dyaw = yawDelta(before, sim.vehicle.yaw);
          }
          expect(sim.vehicle.speed).toBe(-SPORTSBOAT_MOTION.maxReverse);
          expect(Math.sign(attitude.roll)).toBe(
            Math.sign(sim.vehicle.speed * dyaw),
          );
          expect(attitude.roll).toBeCloseTo(
            -side *
              0.5 *
              (SPORTSBOAT_MOTION.maxReverse / SPORTSBOAT_MOTION.maxSpeed) *
              SPORTSBOAT_SPEC.attitude.maxRoll,
            9,
          );
        },
      ),
    );
  });

  it("sends trim and roll only when they change", () => {
    const sim = new BoatSim(boat(0), SPORTSBOAT_WATER.drag);
    expect(sim.step(undefined, AFLOAT).stepCommands).toStrictEqual([
      ...LEVEL,
      { type: "setProperty", name: "monitor", value: 0 },
    ]);
    for (let i = 0; i < 10; i++)
      expect(sim.step(undefined, AFLOAT).stepCommands).toStrictEqual([]);
  });
});

it("only the deck driver above the stick threshold requests boarding and keeps the hold", async () => {
  await fc.assert(
    fc.property(
      yaw,
      fc.array(fc.option(rawInput, { nil: undefined }), {
        minLength: 4,
        maxLength: 4,
      }),
      (heading, inputs) => {
        const drive = new SportsboatDrive(heading, { docked: true });
        const ctx = {
          ...context(0, undefined, { x: 0, z: 0 }, AFLOAT),
          deckSeatInputs: inputs,
        };
        const out = drive.step(undefined, ctx);
        const driver = inputs[0];
        expect(out.boardDeckRiders).toBe(
          driver !== undefined &&
            Math.max(Math.abs(driver.moveX), Math.abs(driver.moveY)) >
              DOCK.stick,
        );
        expect(out.dock?.hold).toEqual({
          ...ctx.location,
          yaw: normalizeYaw(heading),
        });
        expect(out.dock?.seats).toHaveLength(4);
        expect(out.commands).toEqual([]);
        drive.resync();
        const passengersOnly = drive.step(undefined, {
          ...ctx,
          deckSeatInputs: [undefined, ...inputs.slice(1)],
        });
        expect(passengersOnly.commands).toContainEqual(dockedCommand(true));
        expect(passengersOnly.boardDeckRiders).toBe(false);
        expect(passengersOnly.dock?.hold).toEqual(out.dock?.hold);
        for (const magnitude of [DOCK.stick, -DOCK.stick]) {
          expect(
            drive.step(undefined, {
              ...ctx,
              deckSeatInputs: [
                { moveX: magnitude, moveY: magnitude, jump: true },
              ],
            }).boardDeckRiders,
          ).toBe(false);
        }
      },
    ),
  );
});

it("keeps deck seats only at empty boat seats and ignores the deck driver while the boat has one", async () => {
  const pushes = (input: RawInput | undefined) =>
    input !== undefined &&
    Math.max(Math.abs(input.moveX), Math.abs(input.moveY)) > DOCK.stick;
  await fc.assert(
    fc.property(
      yaw,
      fc.subarray([0, 1, 2, 3]),
      fc.array(fc.option(rawInput, { nil: undefined }), {
        minLength: 4,
        maxLength: 4,
      }),
      (heading, taken, inputs) => {
        const vehicle = rebuildVehicle(
          "sportsboat",
          asVehicleId("boat"),
          heading,
          [],
          {
            docked: true,
          },
        );
        const f = forward(heading);
        const left = leftOf(f);
        const riders = taken.map((seat) => {
          const at = SPORTSBOAT_PROFILE.seats.positions[seat];
          if (at === undefined) throw new Error(`no seat ${seat}`);
          return riderView(`rider${seat}`, {
            seat: seatIndex(seat),
            offset: {
              x: left.x * at.x + f.x * at.z,
              z: left.z * at.x + f.z * at.z,
            },
            yaw: heading,
          });
        });
        const out = vehicle.tick({
          ...context(0, undefined, { x: 0, z: 0 }, AFLOAT),
          riders,
          deckSeatInputs: inputs,
        });
        expect(out.dock?.hold).toBeDefined();
        if (!out.dock) throw new Error("missing dock hold");
        expect(out.dock.seats).toHaveLength(4);
        for (const [seat, at] of out.dock.seats.entries())
          expect(at === undefined).toBe(taken.includes(seat));
        expect(out.boardDeckRiders).toBe(
          !taken.includes(0) && pushes(inputs[0]),
        );
      },
    ),
  );
});

it("resync resends unchanged trim and roll after any input sequence", async () => {
  const attitudeCommands = (commands: readonly EngineCommand[]) =>
    commands.filter(
      (c) =>
        c.type === "setProperty" && (c.name === "trim" || c.name === "roll"),
    );
  // An idle boat afloat levels out in at most maxTrim / trimSettleRate ticks;
  // the cap only stops a regression from looping forever.
  const maxSettleTicks = 1000;
  await fc.assert(
    fc.property(
      fc.array(rawInput, { minLength: 1, maxLength: 60 }),
      fc.boolean(),
      (inputs, hold) => {
        const drive = new SportsboatDrive(0, {});
        const log = recordSteps(drive);
        let tick = 0;
        const idleStep = () =>
          drive.step(
            undefined,
            context(tick++, undefined, { x: 0, z: 0 }, AFLOAT),
          );
        for (const raw of inputs) {
          drive.step(raw, context(tick++, raw, { x: 0, z: 0 }, AFLOAT));
        }
        let settled = false;
        for (let i = 0; i < maxSettleTicks && !settled; i++) {
          settled = attitudeCommands(idleStep().commands).length === 0;
        }
        expect(settled).toBe(true);
        // A held hull skips the attitude latches, so resync must reach them there too (ADR 0156).
        for (
          let i = 0;
          i < maxSettleTicks && hold && log.value("docked") !== true;
          i++
        )
          idleStep();
        if (hold) expect(log.value("docked")).toBe(true);
        // Without resync an unchanged attitude sends nothing, so the commands
        // after resync can only come from the reset latches.
        expect(attitudeCommands(idleStep().commands)).toEqual([]);
        drive.resync();
        const trim = log.number("trim");
        const roll = log.number("roll");
        expect(attitudeCommands(idleStep().commands)).toEqual([
          { type: "setProperty", name: "trim", value: trim },
          { type: "setProperty", name: "roll", value: roll },
        ]);
        expect(attitudeCommands(idleStep().commands)).toEqual([]);
      },
    ),
  );
});

it("resends the docked property once after a failed send while held or after departing, and never before the first hold", () => {
  const drive = new SportsboatDrive(0, {});
  let tick = 0;
  const still = () =>
    drive.step(undefined, context(tick++, undefined, { x: 0, z: 0 }, AFLOAT));
  drive.resync();
  expect(still().commands).toStrictEqual([
    ...LEVEL,
    { type: "setProperty", name: "icebreaker", value: false },
  ]);
  for (let i = 2; i < DOCK.ticks; i++) still();
  expect(still().commands).toStrictEqual(dockCommands());
  // The application calls resync when the run carrying the dock commands fails (ADR 0127).
  drive.resync();
  expect(still().commands).toStrictEqual([
    { type: "setProperty", name: "icebreaker", value: false },
    dockedCommand(true),
    ...LEVEL,
  ]);
  expect(still().commands).toStrictEqual([]);
  const departing = drive.step(
    FULL_THROTTLE,
    context(tick++, FULL_THROTTLE, { x: 0, z: 0 }, AFLOAT),
  );
  expect(departing.commands.slice(0, 2)).toStrictEqual(undockCommands());
  drive.resync();
  expect(still().commands).toContainEqual(dockedCommand(false));
});

it("resends level trim and roll once after a failed send while a boat that had tilted is held", () => {
  const drive = new SportsboatDrive(0, {});
  const log = recordSteps(drive);
  let tick = 0;
  const tickWith = (raw: RawInput | undefined) =>
    drive.step(raw, context(tick++, raw, { x: 0, z: 0 }, AFLOAT));
  for (let i = 0; i < 10; i++) tickWith(FULL_THROTTLE);
  expect(log.number("trim")).not.toBe(0);
  let docking: readonly EngineCommand[] = [];
  for (let i = 0; i < 1000 && log.value("docked") !== true; i++)
    docking = tickWith(undefined).commands;
  expect(docking).toContainEqual(dockedCommand(true));
  // The application calls resync when a run fails (ADR 0127).
  drive.resync();
  expect(tickWith(undefined).commands).toStrictEqual([
    { type: "setProperty", name: "icebreaker", value: false },
    dockedCommand(true),
    ...LEVEL,
  ]);
  expect(tickWith(undefined).commands).toStrictEqual([]);
});

it("sends each boat rider the nearest signed hull roll and clears them on dismount", () => {
  const vehicle = boat(0);
  let body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
  let roll = 0;
  const active = new Map<string, string>();
  const visited = new Set<number>();
  for (let tick = 0; tick < 180; tick++) {
    const raw = {
      ...FULL_THROTTLE,
      moveX: tick < 55 ? 0 : tick < 115 ? 1 : -1,
    };
    const riders = SPORTSBOAT_PROFILE.seats.positions.map((offset, slot) =>
      riderView(String(slot), { slot: engineSlot(slot), offset, raw }),
    );
    const out = vehicle.tick({
      ...context(tick, raw, body.vel, AFLOAT),
      riders,
      deckSeatRiders: [asPlayerId("deck")],
    });
    body = engineStep(
      body,
      out.impulse,
      { mu: SPORTSBOAT_WATER.drag, drag: SPORTSBOAT_WATER.drag },
      true,
    ).body;
    for (const cmd of out.stepCommands) {
      if (cmd.type === "setProperty" && cmd.name === "roll")
        roll = Number(cmd.value);
    }
    for (const cmd of out.riderPoses) {
      if (cmd.type !== "play") throw new Error("unexpected clear");
      active.set(cmd.playerId, cmd.pose);
    }
    const step = Math.round(Math.abs(roll) / 4);
    visited.add(Math.sign(roll) * step);
    expect(active.size).toBe(4);
    for (const { id, slot } of riders) {
      expect(active.get(id)).toBe(
        step === 0
          ? "sportsboat_upright"
          : `sportsboat_seat_${slot}_${roll > 0 ? "r" : "l"}${step}`,
      );
    }
  }
  expect(visited.size).toBe(11);
  expect(
    vehicle.tick(context(180, undefined, body.vel, AFLOAT)).riderPoses,
  ).toEqual(
    [...active.keys()].map((playerId) => ({ type: "clear", playerId })),
  );
});
