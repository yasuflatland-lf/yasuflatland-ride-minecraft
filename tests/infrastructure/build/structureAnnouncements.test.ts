import { assert, expect, it, vi } from "vitest";
import { registerStructureAnnouncements } from "../../../src/infrastructure/build/bedrock/handlers/structureAnnouncements";

type Event = { id: string; sourceType: string; message: string };
const engine = vi.hoisted(() => ({
  subscribe:
    vi.fn<(callback: (event: Event) => void, options: unknown) => void>(),
  load: vi.fn<(callback: () => void) => void>(),
  send: vi.fn(),
  run: vi.fn(),
}));

vi.mock("@minecraft/server", () => ({
  ScriptEventSource: {
    Server: "Server",
    Entity: "Entity",
    Block: "Block",
    NPCDialogue: "NPCDialogue",
  },
  system: {
    afterEvents: { scriptEventReceive: { subscribe: engine.subscribe } },
    sendScriptEvent: engine.send,
    run: engine.run,
  },
  world: { afterEvents: { worldLoad: { subscribe: engine.load } } },
}));

it("receives only server announcements and requests names once at world load", () => {
  const execute = vi.fn();
  registerStructureAnnouncements({ execute });
  expect(engine.send).not.toHaveBeenCalled();
  expect(engine.run).not.toHaveBeenCalled();
  expect(engine.subscribe).toHaveBeenCalledTimes(1);
  const subscription = engine.subscribe.mock.calls[0];
  assert.isDefined(subscription);
  const [receive, options] = subscription;
  expect(options).toEqual({ namespaces: ["yasu_build"] });
  const event = {
    id: "yasu_build:structures",
    sourceType: "Server",
    message: "m",
  };
  receive(event);
  expect(execute).toHaveBeenCalledWith("m");
  for (const sourceType of ["Entity", "Block", "NPCDialogue"]) {
    receive({ ...event, sourceType });
  }
  receive({ ...event, id: "yasu_build:list_structures" });
  receive({ ...event, id: "yasu_build:test_result" });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(engine.load).toHaveBeenCalledTimes(1);
  const load = engine.load.mock.calls[0];
  assert.isDefined(load);
  load[0]();
  expect(engine.send).toHaveBeenCalledTimes(1);
  expect(engine.send).toHaveBeenCalledWith("yasu_build:list_structures", "");
});
