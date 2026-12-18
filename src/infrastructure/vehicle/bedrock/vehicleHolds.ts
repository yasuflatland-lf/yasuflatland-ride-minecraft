import type { Entity } from "@minecraft/server";
import type { VehicleId } from "../../../domain/shared/ids";
import type { HoldPose } from "../../../domain/vehicle/dock/floor";
import type { PerVehicleState } from "./ownedEntities";

export class VehicleHolds implements PerVehicleState {
  private readonly holds = new Map<VehicleId, HoldPose>();

  hold(vehicleId: VehicleId, pose: HoldPose): void {
    this.holds.set(vehicleId, pose);
  }

  clear(vehicleId: VehicleId): void {
    this.holds.delete(vehicleId);
  }

  isHeld(vehicleId: VehicleId): boolean {
    return this.holds.has(vehicleId);
  }

  release(vehicleId: VehicleId, _vehicle: Entity | undefined): void {
    this.clear(vehicleId);
  }

  sweepGone(live: ReadonlySet<VehicleId>): void {
    for (const id of this.holds.keys()) if (!live.has(id)) this.clear(id);
  }
}
