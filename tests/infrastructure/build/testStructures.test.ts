import { assert, beforeEach, expect, it, vi } from "vitest";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { registerTestStructures } from "../../../src/infrastructure/build/testHooks/testStructures";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const onScriptEventReceive = fakeBedrock.events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

it("answers only valid server requests with picker names in request order", () => {
  const rows = (names: string[]) =>
    names.map((name) => ({
      name: structureHandle(name),
      size: { x: 1, y: 1, z: 1 },
    }));
  const firstStep = vi.fn(() => ({
    dropped: false,
    packs: ["pack"],
    direct: rows(["a"]),
    typed: rows(["c"]),
  }));
  const rowsOf = vi.fn((pack: string) => rows([`${pack}:cabin`]));
  registerTestStructures({ firstStep, rowsOf });
  const subscription = onScriptEventReceive.mock.calls[0];
  assert.isDefined(subscription);
  const [receive, options] = subscription;
  expect(options).toEqual({ namespaces: ["yasu_build"] });
  const event = {
    id: "yasu_build:test_structures",
    sourceType: "Server",
    message: '{"token":"t1","names":["c","b","pack:cabin","other:cabin","a"]}',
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
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
  expect(firstStep).not.toHaveBeenCalled();
  expect(rowsOf).not.toHaveBeenCalled();
  receive(event);
  expect(rowsOf).toHaveBeenCalledExactlyOnceWith("pack");
  expect(system.sendScriptEvent).toHaveBeenCalledExactlyOnceWith(
    "yasu_build:test_structures_result",
    '{"token":"t1","listed":["c","pack:cabin","a"]}',
  );
});
