import { ScriptEventSource, system } from "@minecraft/server";
import * as fc from "fast-check";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  onServerScriptEvent,
  rawMessage,
} from "../../../../src/infrastructure/vehicle/testHooks/serverScriptEvent";

vi.mock("@minecraft/server", () => ({
  ScriptEventSource: {
    Server: "Server",
    Entity: "Entity",
    Block: "Block",
    NPCDialogue: "NPCDialogue",
  },
  system: { afterEvents: { scriptEventReceive: { subscribe: vi.fn() } } },
}));

const subscribe = vi.mocked(system.afterEvents.scriptEventReceive.subscribe);
const hookId = "yasu_ride:test_example";

beforeEach(() => {
  subscribe.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("subscribes once in the ride namespace", () => {
  onServerScriptEvent({ id: hookId, parse: rawMessage, handle: vi.fn() });
  expect(subscribe.mock.calls).toEqual([
    [expect.any(Function), { namespaces: ["yasu_ride"] }],
  ]);
});

it("parses only matching server events and dispatches or warns once", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await fc.assert(
    fc.property(
      fc.oneof(fc.constant(hookId), fc.string()),
      fc.constantFrom(
        ScriptEventSource.Server,
        ScriptEventSource.Entity,
        ScriptEventSource.Block,
        ScriptEventSource.NPCDialogue,
      ),
      fc.string(),
      fc.option(fc.integer(), { nil: undefined, freq: 2 }),
      fc.option(fc.string(), { nil: undefined, freq: 2 }),
      (id, sourceType, message, value, ignored) => {
        warn.mockClear();
        subscribe.mockClear();
        const parse = vi.fn(() => value);
        const handle = vi.fn();
        onServerScriptEvent({ id: hookId, parse, ignored, handle });
        for (const [receive] of subscribe.mock.calls) {
          receive({ id, sourceType, message } as Parameters<typeof receive>[0]);
        }

        const matches =
          id === hookId && sourceType === ScriptEventSource.Server;
        expect(parse.mock.calls).toEqual(matches ? [[message]] : []);
        expect(handle.mock.calls).toEqual(
          matches && value !== undefined ? [[value]] : [],
        );
        expect(warn.mock.calls).toEqual(
          matches && value === undefined && ignored !== undefined
            ? [[`[yasu_ride] ignored ${ignored}: ${message}`]]
            : [],
        );
      },
    ),
  );
});
