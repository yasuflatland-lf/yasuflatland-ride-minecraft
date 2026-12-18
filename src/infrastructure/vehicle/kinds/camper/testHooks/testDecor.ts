import type { SetDecor } from "../../../../../application/vehicle/room/setDecor";
import { onServerScriptEvent } from "../../../../shared/serverScriptEvent";
import { TEST_DECOR_EVENT } from "../identifiers";
import { parseTestDecorMessage } from "./testDecorMessage";

// Lets in-game tests set decor before players can place it (ADR 0093).
export function registerTestDecor(decor: SetDecor): void {
  onServerScriptEvent({
    id: TEST_DECOR_EVENT,
    parse: parseTestDecorMessage,
    ignored: "test decor",
    handle(cmd) {
      decor.execute(cmd);
    },
  });
}
