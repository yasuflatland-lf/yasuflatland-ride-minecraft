// Implements HeadlightWorld with @minecraft/server (ADR 0012).
import type { HeadlightWorld } from "../../../application/vehicle/ports/headlights";
import type { VehicleId } from "../../../domain/shared/ids";
import { SWITCH_CLICK_SOUND } from "../../../domain/shared/soundId";
import type { EntityIndex } from "./entityIndex";
import { HEADLIGHTS_PROPERTY } from "./identifiers";

export class BedrockHeadlightWorld implements HeadlightWorld {
  constructor(private readonly index: EntityIndex) {}

  setHeadlights(vehicleId: VehicleId, on: boolean): boolean {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return false;
    vehicle.setProperty(HEADLIGHTS_PROPERTY, on);
    vehicle.dimension.playSound(SWITCH_CLICK_SOUND, vehicle.location);
    return true;
  }
}
