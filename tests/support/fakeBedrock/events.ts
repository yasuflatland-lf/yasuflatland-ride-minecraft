import { type Mock, vi } from "vitest";
import { ScriptEventSource } from "./values";
export type EventPath =
  `${"world" | "system"}.${"beforeEvents" | "afterEvents"}.${string}`;
type Handler = (event: unknown) => void;
function createSignal() {
  const handlers: Handler[] = [];
  return {
    handlers,
    subscribe: vi.fn((handler: Handler, _options?: unknown) => {
      handlers.push(handler);
      return handler;
    }),
    unsubscribe: vi.fn((handler: Handler) => {
      const i = handlers.indexOf(handler);
      if (i >= 0) handlers.splice(i, 1);
    }),
  };
}
export class FakeEvents {
  private signals = new Map<EventPath, ReturnType<typeof createSignal>>();
  signal(path: EventPath): { subscribe: Mock; unsubscribe: Mock } {
    let signal = this.signals.get(path);
    if (!signal) {
      signal = createSignal();
      this.signals.set(path, signal);
    }
    return signal;
  }
  handlers(path: EventPath): readonly Handler[] {
    return this.signals.get(path)?.handlers ?? [];
  }
  fire(path: EventPath, event: unknown) {
    const handlers = this.handlers(path);
    if (!handlers.length) throw new Error(`No handler for ${path}`);
    for (const handler of [...handlers]) handler(event);
  }
  clear() {
    for (const signal of this.signals.values()) {
      signal.handlers.length = 0;
      signal.subscribe.mockReset();
      signal.unsubscribe.mockReset();
    }
  }
}
export function fireScriptEvent(
  events: FakeEvents,
  id: string,
  message?: string,
  sourceType?: string,
) {
  events.fire("system.afterEvents.scriptEventReceive", {
    id,
    message: message ?? "",
    sourceType: sourceType ?? ScriptEventSource.Server,
  });
}
