import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asVehicleId, type VehicleId } from "../../../../src/domain/shared/ids";
import { VehicleHolds } from "../../../../src/infrastructure/vehicle/bedrock/vehicleHolds";

const ids = ["a", "b", "c"].map(asVehicleId);
const vehicleId = fc.constantFrom(...ids);
const pose = fc.record({
  x: fc.integer(),
  y: fc.integer(),
  z: fc.integer(),
  yaw: fc.integer(),
});
const operation = fc.oneof(
  fc.record({ type: fc.constant("hold" as const), vehicleId, pose }),
  fc.record({ type: fc.constant("clear" as const), vehicleId }),
  fc.record({ type: fc.constant("release" as const), vehicleId }),
  fc.record({
    type: fc.constant("sweepGone" as const),
    live: fc.subarray(ids),
  }),
);

describe("VehicleHolds", () => {
  it("tracks held vehicles across any sequence of holds, clears, releases and sweeps", async () => {
    await fc.assert(
      fc.property(fc.array(operation), (operations) => {
        const holds = new VehicleHolds();
        const model = new Set<VehicleId>();
        for (const id of ids) expect(holds.isHeld(id)).toBe(model.has(id));
        for (const step of operations) {
          switch (step.type) {
            case "hold":
              holds.hold(step.vehicleId, step.pose);
              model.add(step.vehicleId);
              break;
            case "clear":
              holds.clear(step.vehicleId);
              model.delete(step.vehicleId);
              break;
            case "release":
              holds.release(step.vehicleId, undefined);
              model.delete(step.vehicleId);
              break;
            case "sweepGone":
              holds.sweepGone(new Set(step.live));
              for (const id of ids)
                if (!step.live.includes(id)) model.delete(id);
              break;
          }
          for (const id of ids) expect(holds.isHeld(id)).toBe(model.has(id));
        }
      }),
    );
  });
});
