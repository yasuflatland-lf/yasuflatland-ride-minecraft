import { afterEach, assert, beforeEach, expect, it, vi } from "vitest";
import { StructureScan } from "../../../src/domain/build/placer/scan";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import {
  type OpenSurvey,
  registerTestSurvey,
} from "../../../src/infrastructure/build/testHooks/testSurvey";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const onScriptEventReceive = fakeBedrock.events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const { system } = fakeBedrock;
const event = {
  id: "yasu_build:test_survey",
  sourceType: "Server",
  message: '{"token":"t1","name":"cabin"}',
};

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());
afterEach(() => {
  vi.useRealTimers();
});

function register(open: OpenSurvey) {
  registerTestSurvey(open);
  const subscription = onScriptEventReceive.mock.calls[0];
  assert.isDefined(subscription);
  return subscription[0];
}

it.each([true, false])(
  "reads one budget per tick and replies once with a null front for a doorless structure (overflow=%s)",
  (overflow) => {
    vi.useFakeTimers();
    system.runInterval.mockImplementation((step, ticks) =>
      setInterval(step, ticks),
    );
    system.clearRun.mockImplementation((run) => clearInterval(run));
    const budget = BUILD_SPEC.scanCellsPerTick;
    const cells = 2 * budget + 1;
    const size = { x: 1, y: cells, z: 1 };
    const typeAt = vi.fn(({ y }) =>
      overflow || y === 0 ? "minecraft:stone" : "minecraft:air",
    );
    const scan = new StructureScan(
      { size, typeAt, stateAt: () => undefined },
      { findFront: true, ghostLimit: BUILD_SPEC.ghostLimit },
    );
    const countGhosts = vi.fn(() => (overflow ? ("tooMany" as const) : 1));
    const receive = register(() => ({ scan, cells, countGhosts }));
    receive(event);
    expect(typeAt).not.toHaveBeenCalled();
    for (const reads of [budget, 2 * budget]) {
      vi.advanceTimersByTime(1);
      expect(typeAt).toHaveBeenCalledTimes(reads);
      expect(countGhosts).not.toHaveBeenCalled();
      expect(system.sendScriptEvent).not.toHaveBeenCalled();
    }
    vi.advanceTimersByTime(1);
    expect(typeAt).toHaveBeenCalledTimes(cells);
    expect(countGhosts).toHaveBeenCalledTimes(1);
    expect(system.sendScriptEvent).toHaveBeenCalledExactlyOnceWith(
      "yasu_build:test_survey_result",
      `{"token":"t1","front":null,"cells":${cells},"ticks":3,"ghosts":${overflow ? '"tooMany"' : 1}}`,
    );
    vi.advanceTimersByTime(3);
    expect(typeAt).toHaveBeenCalledTimes(cells);
    expect(system.sendScriptEvent).toHaveBeenCalledTimes(1);
  },
);

it("ignores other sources, unrelated events and malformed requests", () => {
  const open = vi.fn<OpenSurvey>();
  const receive = register(open);
  receive({ ...event, sourceType: "Entity" });
  receive({ ...event, sourceType: "Block" });
  receive({ ...event, id: "yasu_build:test_mode" });
  for (const message of [
    "x",
    "null",
    "42",
    '{"token":1,"name":"cabin"}',
    '{"token":"t1","name":1}',
    '{"token":"t1","name":"  "}',
    '{"token":"t1","name":"cabin","extra":1}',
  ]) {
    receive({ ...event, message });
  }
  expect(open).not.toHaveBeenCalled();
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
});

it("schedules nothing and sends no reply for a missing structure", () => {
  const open = vi.fn(() => undefined);
  const receive = register(open);
  receive(event);
  expect(open).toHaveBeenCalledExactlyOnceWith(structureHandle("cabin"));
  expect(system.runInterval).not.toHaveBeenCalled();
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
});
