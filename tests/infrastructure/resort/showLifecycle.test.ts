import { beforeEach, expect, it, vi } from "vitest";
import { ShowStates } from "../../../src/application/resort/showStates";
import { TickShows } from "../../../src/application/resort/tickShows";
import { WatchToiletDismount } from "../../../src/application/resort/watchToiletDismount";
import { TOILET_SPEC } from "../../../src/domain/resort/shows";
import { registerShowLifecycle } from "../../../src/infrastructure/resort/bedrock/handlers/showLifecycle";
import { fakeToiletWorld } from "../../application/resort/fakeToiletWorld";
import { fakeWashstandWorld } from "../../application/resort/fakeWashstandWorld";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 10;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
it("registers the rider scan and each-tick show completion with live ticks", () => {
  const states = new ShowStates();
  const { world } = fakeToiletWorld();
  const watch = new WatchToiletDismount(
    world,
    states,
    { playAt: vi.fn() },
    () => fakeBedrock.tick,
    { warn: vi.fn() },
  );
  const shows = new TickShows(world, fakeWashstandWorld(), states);
  const refresh = vi.spyOn(watch, "refresh").mockImplementation(() => {});
  const tick = vi.spyOn(shows, "tick").mockImplementation(() => {});
  registerShowLifecycle(watch, shows);
  expect(system.runInterval.mock.calls.map(([, interval]) => interval)).toEqual(
    [TOILET_SPEC.scanTicks, 1],
  );
  expect(refresh).not.toHaveBeenCalled();
  expect(tick).not.toHaveBeenCalled();
  system.runInterval.mock.calls[0]?.[0]();
  expect(refresh).toHaveBeenCalledExactlyOnceWith();
  fakeBedrock.tick = 17;
  system.runInterval.mock.calls[1]?.[0]();
  expect(tick).toHaveBeenCalledExactlyOnceWith(17);
  fakeBedrock.tick = 31;
  system.runInterval.mock.calls[1]?.[0]();
  expect(tick).toHaveBeenLastCalledWith(31);
});
