import { assert, expect, it, vi } from "vitest";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { registerTestStructures } from "../../../src/infrastructure/build/testHooks/testStructures";

type Event = { id: string; sourceType: string; message: string };
const engine = vi.hoisted(() => ({
  subscribe:
    vi.fn<(callback: (event: Event) => void, options: unknown) => void>(),
  send: vi.fn(),
}));

vi.mock("@minecraft/server", () => ({
  ScriptEventSource: { Server: "Server", Entity: "Entity" },
  system: {
    afterEvents: { scriptEventReceive: { subscribe: engine.subscribe } },
    sendScriptEvent: engine.send,
  },
}));

it("answers only valid server requests with picker names in request order", () => {
  const execute = vi.fn(() =>
    ["a", "c"].map((name) => ({
      name: structureHandle(name),
      size: { x: 1, y: 1, z: 1 },
    })),
  );
  registerTestStructures({ execute });
  const subscription = engine.subscribe.mock.calls[0];
  assert.isDefined(subscription);
  const [receive, options] = subscription;
  expect(options).toEqual({ namespaces: ["yasu_build"] });
  const event = {
    id: "yasu_build:test_structures",
    sourceType: "Server",
    message: '{"token":"t1","names":["c","b","a"]}',
  };
  receive({ ...event, sourceType: "Entity" });
  receive({ ...event, id: "yasu_build:test_mode" });
  for (const message of [
    "x",
    '{"token":1,"names":[]}',
    '{"token":"t","names":"a"}',
    '{"token":"t","names":["a",1]}',
    '{"token":"t","names":[],"extra":1}',
  ]) {
    receive({ ...event, message });
  }
  expect(engine.send).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
  receive(event);
  expect(engine.send).toHaveBeenCalledExactlyOnceWith(
    "yasu_build:test_structures_result",
    '{"token":"t1","listed":["c","a"]}',
  );
});
