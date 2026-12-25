import type { RawInput } from "../../../domain/vehicle/driveInput";
import { onServerScriptEvent } from "../../shared/serverScriptEvent";
import { TEST_INPUT_EVENT } from "./identifiers";
import { parseTestInputMessage } from "./testInputMessage";
import type { VehicleTestStore } from "./vehicleTestStore";

export function registerTestInput(inputs: VehicleTestStore<RawInput>): void {
  onServerScriptEvent({
    id: TEST_INPUT_EVENT,
    parse: parseTestInputMessage,
    ignored: "test input",
    handle({ vehicleId, input }) {
      if (input !== undefined) inputs.set(vehicleId, input);
      else inputs.clear(vehicleId);
    },
  });
}
