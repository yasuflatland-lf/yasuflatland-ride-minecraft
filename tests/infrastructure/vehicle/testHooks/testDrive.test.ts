import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { asVehicleId, type VehicleId } from "../../../../src/domain/shared/ids";
import type { RawInput } from "../../../../src/domain/vehicle/driveInput";
import { createTestDrive } from "../../../../src/infrastructure/vehicle/testHooks/testDrive";
import {
  BlockPermutation as permutations,
  resetFakeBedrock,
} from "../../../support/fakeBedrock";

beforeEach(() => {
  resetFakeBedrock();
  permutations.resolve.mockImplementation(() => {
    throw new Error("Not a block");
  });
});
vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);

it("retains the latest input and held tool independently for live vehicles", async () => {
  const ids = ["a", "b", "c", "d"].map(asVehicleId);
  const write = fc.record({
    id: fc.constantFrom(...ids),
    value: fc.oneof(
      fc.string(),
      fc.record({
        moveX: fc.integer({ min: -1, max: 1 }),
        moveY: fc.integer({ min: -1, max: 1 }),
        jump: fc.boolean(),
      }),
    ),
  });
  await fc.assert(
    fc.property(fc.array(write), fc.subarray(ids), (writes, liveIds) => {
      const { drive, inputs, heldItems } = createTestDrive();
      const latestInputs = new Map<VehicleId, RawInput>();
      const tools = new Map<VehicleId, string>();
      for (const { id, value } of writes) {
        if (typeof value === "string") {
          heldItems.set(id, `yasu_ride:${value}`);
          tools.set(id, value);
        } else {
          inputs.set(id, value);
          latestInputs.set(id, value);
        }
      }
      const live = new Set(liveIds);
      drive.retain(live);
      for (const id of ids) {
        expect(drive.inputOf(id)).toEqual(
          live.has(id) ? latestInputs.get(id) : undefined,
        );
        expect(drive.heldOf(id)).toEqual(
          live.has(id) && tools.has(id)
            ? { tool: tools.get(id), block: undefined }
            : undefined,
        );
      }
    }),
  );
});
