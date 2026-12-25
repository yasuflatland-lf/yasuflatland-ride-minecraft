import { assert, beforeEach, expect, it, vi } from "vitest";
import { registerStructureAnnouncements } from "../../../src/infrastructure/build/bedrock/handlers/structureAnnouncements";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const onScriptEventReceive = events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const onWorldLoad = events.signal("world.afterEvents.worldLoad").subscribe;
const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

it("receives only server announcements and requests names once at world load", () => {
  const execute = vi.fn();
  registerStructureAnnouncements({ execute });
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
  expect(system.run).not.toHaveBeenCalled();
  expect(onScriptEventReceive).toHaveBeenCalledTimes(1);
  const subscription = onScriptEventReceive.mock.calls[0];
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
  expect(onWorldLoad).toHaveBeenCalledTimes(1);
  const load = onWorldLoad.mock.calls[0];
  assert.isDefined(load);
  load[0]();
  expect(system.sendScriptEvent).toHaveBeenCalledTimes(1);
  expect(system.sendScriptEvent).toHaveBeenCalledWith(
    "yasu_build:list_structures",
    "",
  );
});
