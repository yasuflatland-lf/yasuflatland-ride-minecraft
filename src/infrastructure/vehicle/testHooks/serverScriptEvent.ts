import { ScriptEventSource, system } from "@minecraft/server";
import { NAMESPACE } from "../../shared/identifiers";

export interface ServerScriptEventHook<T> {
  readonly id: string;
  readonly parse: (message: string) => T | undefined;
  readonly ignored?: string;
  readonly handle: (value: T) => void;
}

export function rawMessage(message: string): string {
  return message;
}

export function onServerScriptEvent<T>(hook: ServerScriptEventHook<T>): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (event) => {
      if (event.id !== hook.id || event.sourceType !== ScriptEventSource.Server)
        return;
      const value = hook.parse(event.message);
      if (value === undefined) {
        if (hook.ignored !== undefined)
          console.warn(
            `[${NAMESPACE}] ignored ${hook.ignored}: ${event.message}`,
          );
        return;
      }
      hook.handle(value);
    },
    { namespaces: [NAMESPACE] },
  );
}
