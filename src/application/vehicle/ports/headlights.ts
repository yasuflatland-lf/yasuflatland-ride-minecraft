import type { VehicleId } from "../../../domain/shared/ids";
// Ports for switching a vehicle's headlights; implemented in the infrastructure layer (ADR 0012).

export interface HeadlightWorld {
  /** False when the vehicle no longer exists. */
  setHeadlights(vehicleId: VehicleId, on: boolean): boolean;
}
