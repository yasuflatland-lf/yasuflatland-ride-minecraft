import type { VehicleId } from "../../../domain/shared/ids";
import type { RawInput } from "../../../domain/vehicle/driveInput";
import type { RiderHeld } from "../../../domain/vehicle/vehicle";

export interface TestDrive {
  inputOf(id: VehicleId): RawInput | undefined;
  heldOf(id: VehicleId): RiderHeld | undefined;
  retain(live: ReadonlySet<VehicleId>): void;
}
