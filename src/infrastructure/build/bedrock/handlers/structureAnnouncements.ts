import { ScriptEventSource, system, world } from "@minecraft/server";
import type { ReceiveStructureAnnouncement } from "../../../../application/build/receiveStructureAnnouncement";
import {
  BUILD_NAMESPACE,
  LIST_STRUCTURES_EVENT,
  STRUCTURES_EVENT,
} from "../../identifiers";

export function registerStructureAnnouncements(
  receive: Pick<ReceiveStructureAnnouncement, "execute">,
): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.id !== STRUCTURES_EVENT ||
        ev.sourceType !== ScriptEventSource.Server
      )
        return;
      receive.execute(ev.message);
    },
    { namespaces: [BUILD_NAMESPACE] },
  );
  world.afterEvents.worldLoad.subscribe(() => {
    system.sendScriptEvent(LIST_STRUCTURES_EVENT, "");
  });
}
