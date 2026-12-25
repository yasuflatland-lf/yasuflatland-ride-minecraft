import { ScriptEventSource, system } from "@minecraft/server";
import type { ListStructures } from "../../../application/build/listStructures";
import { BUILD_NAMESPACE } from "../identifiers";
import {
  TEST_STRUCTURES_EVENT,
  TEST_STRUCTURES_RESULT_EVENT,
} from "./identifiers";

export function registerTestStructures(
  list: Pick<ListStructures, "execute">,
): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.sourceType !== ScriptEventSource.Server ||
        ev.id !== TEST_STRUCTURES_EVENT
      )
        return;
      let request: unknown;
      try {
        request = JSON.parse(ev.message);
      } catch {
        return;
      }
      if (
        !request ||
        typeof request !== "object" ||
        !("token" in request) ||
        typeof request.token !== "string" ||
        !("names" in request) ||
        !Array.isArray(request.names) ||
        !request.names.every((name) => typeof name === "string") ||
        Object.keys(request).length !== 2
      )
        return;

      const names = new Set<string>(list.execute().map((row) => row.name));
      const listed = request.names.filter((name) => names.has(name));
      system.sendScriptEvent(
        TEST_STRUCTURES_RESULT_EVENT,
        JSON.stringify({ token: request.token, listed }),
      );
    },
    { namespaces: [BUILD_NAMESPACE] },
  );
}
