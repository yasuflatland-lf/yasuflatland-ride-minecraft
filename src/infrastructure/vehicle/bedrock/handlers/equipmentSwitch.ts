import type { SwitchEquipment } from "../../../../application/vehicle/switchEquipment";
import { asPlayerId, asVehicleId } from "../../../../domain/shared/ids";
import { SWITCH_CLICK_SOUND } from "../../../../domain/shared/soundId";
import { equipmentSwitchOf } from "../../../../domain/vehicle/kinds/index";
import { heldTypeId } from "../../../shared/engine/heldItem";
import { bareId } from "../../../shared/identifiers";
import type { SwitchTarget } from "../../../shared/switches/switchRouter";
import { ridingItemTarget } from "./ridingItemTarget";

export function equipmentSwitchTarget(
  switchEquipment: SwitchEquipment,
): SwitchTarget {
  return ridingItemTarget((player, vehicle) => {
    const typeId = heldTypeId(player);
    const item = typeId === undefined ? undefined : bareId(typeId);
    const equipmentSwitch =
      item === undefined ? undefined : equipmentSwitchOf(item);
    if (!equipmentSwitch) return;
    const switched = switchEquipment.execute({
      switch: equipmentSwitch,
      playerId: asPlayerId(player.id),
      vehicleId: asVehicleId(vehicle.id),
    });
    if (switched)
      vehicle.dimension.playSound(SWITCH_CLICK_SOUND, vehicle.location);
  });
}
