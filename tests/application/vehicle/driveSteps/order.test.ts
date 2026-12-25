import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { DriveStepContext } from "../../../../src/application/vehicle/driveSteps/context";
import { DRIVE_STEPS } from "../../../../src/application/vehicle/driveSteps/order";
import { sendStepCommands } from "../../../../src/application/vehicle/driveSteps/sendStepCommands";
import {
  type OneShotOrders,
  OwedOrders,
} from "../../../../src/application/vehicle/owedOrders";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asPlayerId } from "../../../../src/domain/shared/ids";
import { createVehicle } from "../../../../src/domain/vehicle/kinds/index";
import type { TickOutcome } from "../../../../src/domain/vehicle/vehicle";
import { FakeWorld, snapshot } from "../fakes";

const playerId = asPlayerId("driver");
const at = { x: 0, y: 64, z: 0 };
const cell = cellOf(at);
const optional = <T>(value: T) =>
  fc.option(fc.constant(value), { nil: undefined });
const orders: fc.Arbitrary<OneShotOrders> = fc.record({
  clear: fc.constantFrom([], [{ ...cell, typeId: "minecraft:stone" }]),
  boardDeckRiders: fc.boolean(),
  depart: optional({ boxes: [] }),
});

const outcome: fc.Arbitrary<TickOutcome> = fc
  .record({
    dock: optional({ hold: { ...at, yaw: 0 }, cells: [], seats: [] }),
    message: fc.option(fc.string(), { nil: undefined }),
    driverId: optional(playerId),
    riderPoses: fc.array(
      fc.constantFrom(
        { type: "play", playerId, pose: "grip" } as const,
        { type: "clear", playerId } as const,
      ),
    ),
    cut: fc.constantFrom([], [{ x: 0, z: 0, bottom: 64 }]),
    pave: optional({ block: "minecraft:stone", cells: [cell] }),
    seatLayout: optional([playerId]),
    hits: fc.array(
      fc.constant({ id: "mob", damage: 1, push: { x: 1, z: 0 }, pushUp: 0 }),
    ),
    exits: fc.array(fc.constant({ playerId, at })),
    riders: fc.record({ thirdPerson: fc.boolean(), underwater: fc.boolean() }),
    issued: orders,
  })
  .map(({ issued, ...fields }) => ({
    ...fields,
    ...issued,
    occupied: new Set([playerId]),
    impulse: { x: 0, y: 0, z: 0 },
    yaw: 0,
    headlights: [],
    shelter: [],
    stepCommands: [],
    finalCommands: [],
  }));

function callsFor(out: TickOutcome, orders: OneShotOrders) {
  const calls: string[] = [];
  const world = new Proxy(new FakeWorld(), {
    get: (_, name) => () => {
      calls.push(String(name));
    },
  });
  const snap = snapshot("car");
  const owed = new OwedOrders();
  const ctx: DriveStepContext = {
    world,
    snap,
    owed,
    vehicle: createVehicle(snap.kind, snap.id, snap.yaw),
    out,
    orders: owed.owe(snap.id, 0, orders),
    tally: {
      thirdPersonRiders: new Map(),
      underwater: new Set(),
      protections: new Map(),
    },
  };
  sendStepCommands(ctx);
  for (const step of DRIVE_STEPS) step(ctx);
  return calls;
}

it("sends world calls in stage order including owed orders from earlier ticks", () => {
  fc.assert(
    fc.property(outcome, orders, (out, pending) => {
      expect(callsFor(out, pending)).toEqual([
        "run",
        ...out.riderPoses.map((pose) => pose.type),
        ...(out.message && out.driverId ? ["showMessage"] : []),
        "holdAt",
        ...(pending.clear.length ? ["clearBlocks"] : []),
        ...(out.cut.length ? ["cutColumns"] : []),
        ...(out.pave ? ["pave"] : []),
        "keepShelter",
        ...(out.dock ? [] : ["applyMotion"]),
        ...(out.seatLayout ? ["keepSeatLayout"] : []),
        ...(pending.boardDeckRiders ? ["boardDeckRiders"] : []),
        ...(pending.depart ? ["seatStandingPlayers"] : []),
        "keepDeckSeats",
        "keepStandIn",
        "layDock",
        "shineHeadlights",
        ...out.hits.map(() => "damage"),
        "run",
        ...out.exits.map(() => "standRiderAt"),
      ]);
    }),
  );
});

it("applies motion exactly once when undocked and never when docked", () => {
  fc.assert(
    fc.property(outcome, orders, (out, pending) => {
      const motion = callsFor(out, pending).filter(
        (name) => name === "applyMotion",
      );
      expect(motion).toHaveLength(out.dock === undefined ? 1 : 0);
    }),
  );
});

it("skips paving an empty road and still reconciles shelter", () => {
  const vehicle = createVehicle("suv", snapshot("car").id, 0);
  const out = vehicle.tick({
    ...snapshot("car"),
    tick: 0,
    nearby: () => [],
    solidAt: () => false,
    waterAt: () => false,
    blockTypes: () => [],
  });
  const calls = callsFor(
    { ...out, pave: { block: "minecraft:stone", cells: [] } },
    out,
  );
  expect(calls).not.toContain("pave");
  expect(calls).toContain("keepShelter");
});
