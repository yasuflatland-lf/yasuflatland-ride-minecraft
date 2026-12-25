import type { RawInput } from "../../../domain/vehicle/driveInput";
import { riderHeldOf } from "../bedrock/heldBlock";
import type { TestDrive } from "../bedrock/testDrive";
import { VehicleTestStore } from "./vehicleTestStore";

export function createTestDrive(): {
  drive: TestDrive;
  inputs: VehicleTestStore<RawInput>;
  heldItems: VehicleTestStore<string>;
} {
  const inputs = new VehicleTestStore<RawInput>();
  const heldItems = new VehicleTestStore<string>();
  return {
    inputs,
    heldItems,
    drive: {
      inputOf: (id) => inputs.get(id),
      heldOf: (id) => riderHeldOf(heldItems.get(id)),
      retain(live) {
        inputs.retain(live);
        heldItems.retain(live);
      },
    },
  };
}
