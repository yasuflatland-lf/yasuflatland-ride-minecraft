import type { VehicleRepository } from "../../../domain/vehicle/vehicleRepository";
import { onServerScriptEvent } from "../../shared/serverScriptEvent";
import { TEST_EQUIPMENT_EVENT } from "./identifiers";
import { parseTestEquipmentMessage } from "./testEquipmentMessage";

// Lets in-game tests set an equipment switch without a player (ADR 0171).
export function registerTestEquipment(repo: VehicleRepository): void {
  onServerScriptEvent({
    id: TEST_EQUIPMENT_EVENT,
    parse: parseTestEquipmentMessage,
    ignored: "test tool",
    handle(cmd) {
      repo.get(cmd.vehicleId)?.forceEquipment(cmd.switch, cmd.state);
    },
  });
}
