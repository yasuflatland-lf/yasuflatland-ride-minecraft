import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  asPlayerId,
  asVehicleId,
  type PlayerId,
} from "../../../src/domain/shared/ids";
import { createVehicle } from "../../../src/domain/vehicle/kinds/index";
import {
  DRIVER_SEAT,
  engineSlot,
  seatIndex,
} from "../../../src/domain/vehicle/seats";
import type {
  RiderView,
  VehicleTickInput,
} from "../../../src/domain/vehicle/vehicle";
import { riderView } from "../../support/riders";

describe.each(["sportsboat", "camper"] as const)("%s chosen driver", (kind) => {
  function input(tick: number, riders: RiderView[]): VehicleTickInput {
    return {
      headlights: false,
      tick,
      riders,
      deckSeatInputs: [],
      location: { x: 0, y: 64, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      onGround: kind === "camper",
      solidAt: (p) => kind === "camper" && p.y < 0,
      waterAt: () => kind === "sportsboat",
      blockTypes: (cells) => cells.map(() => "minecraft:air"),
      nearby: () => [],
    };
  }

  it("keeps its heading when both front riders leave together", () => {
    const vehicle = createVehicle(kind, asVehicleId(kind), 0);
    const rear = riderView("rear", { seat: seatIndex(2), yaw: 180 });
    const riders = [
      riderView("driver"),
      riderView("front", { seat: seatIndex(1) }),
      rear,
    ];
    vehicle.tick(input(0, riders));
    vehicle.tick(input(1, riders));
    const yaw = vehicle.yaw;
    for (const [tick, slot] of [
      [2, 0],
      [3, 2],
    ] as const) {
      const out = vehicle.tick(
        input(tick, [{ ...rear, slot: engineSlot(slot) }]),
      );
      expect(out.driverId).toBeUndefined();
      expect(out.seatLayout).toEqual([undefined, undefined, rear.id]);
      expect(vehicle.yaw).toBe(yaw);
    }
  });

  it("only lets the chosen driver take the wheel as the rider list packs", async () => {
    const players = ["a", "b", "c", "d"].map(asPlayerId);
    await fc.assert(
      fc.property(
        fc.array(fc.shuffledSubarray(players), { minLength: 1, maxLength: 30 }),
        (ticks) => {
          const vehicle = createVehicle(kind, asVehicleId(kind), 0);
          let previous: PlayerId[] = [];
          for (const [tick, aboard] of ticks.entries()) {
            const packed = [
              ...previous.filter((id) => aboard.includes(id)),
              ...aboard.filter((id) => !previous.includes(id)),
            ];
            const riders = packed.map((id, slot) =>
              riderView(id, {
                slot: engineSlot(slot),
                yaw: players.indexOf(id) * 90 - 180,
              }),
            );
            const yaw = vehicle.yaw;
            const driver = vehicle.driverId;
            const out = vehicle.tick(input(tick, riders));
            expect(out.driverId).toBe(out.seatLayout?.[DRIVER_SEAT]);
            if (out.driverId === undefined || out.driverId === driver)
              expect(vehicle.yaw).toBe(yaw);
            previous = (out.seatLayout ?? []).filter((id) => id !== undefined);
          }
        },
      ),
    );
  });
});
