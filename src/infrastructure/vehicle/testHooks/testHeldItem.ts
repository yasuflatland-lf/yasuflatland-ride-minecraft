import { onServerScriptEvent } from "../../shared/serverScriptEvent";
import type { VehicleTestStore } from "../testInput/vehicleTestStore";
import { TEST_HELD_ITEM_EVENT } from "./identifiers";
import { parseTestHeldItemMessage } from "./testHeldItemMessage";

export function registerTestHeldItem(
  testHeldItems: VehicleTestStore<string>,
): void {
  onServerScriptEvent({
    id: TEST_HELD_ITEM_EVENT,
    parse: parseTestHeldItemMessage,
    ignored: "test held item",
    handle(parsed) {
      if (parsed.item !== undefined) {
        testHeldItems.set(parsed.vehicleId, parsed.item);
      } else {
        testHeldItems.clear(parsed.vehicleId);
      }
    },
  });
}
