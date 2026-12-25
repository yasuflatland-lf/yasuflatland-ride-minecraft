import type { SwitchBoost } from "../../../../application/vehicle/switchBoost";
import { asPlayerId, asVehicleId } from "../../../../domain/shared/ids";
import { SWITCH_CLICK_SOUND } from "../../../../domain/shared/soundId";
import type { SwitchTarget } from "../../../shared/switches/switchRouter";
import { ridingItemTarget } from "./ridingItemTarget";

export function boosterSwitchTarget(switchBoost: SwitchBoost): SwitchTarget {
  return ridingItemTarget((player, vehicle) => {
    switchBoost.execute(
      {
        playerId: asPlayerId(player.id),
        vehicleId: asVehicleId(vehicle.id),
      },
      () => vehicle.dimension.playSound(SWITCH_CLICK_SOUND, vehicle.location),
    );
  });
}
