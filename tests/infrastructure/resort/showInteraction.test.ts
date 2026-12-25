import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShowStates } from "../../../src/application/resort/showStates";
import { UseToilet } from "../../../src/application/resort/useToilet";
import { UseWashstand } from "../../../src/application/resort/useWashstand";
import { WatchToiletDismount } from "../../../src/application/resort/watchToiletDismount";
import { registerToiletInteraction } from "../../../src/infrastructure/resort/bedrock/handlers/toiletInteraction";
import { registerWashstandInteraction } from "../../../src/infrastructure/resort/bedrock/handlers/washstandInteraction";
import { FURNITURE_IDS } from "../../../src/infrastructure/resort/identifiers";
import { fakeToiletWorld } from "../../application/resort/fakeToiletWorld";
import { fakeWashstandWorld } from "../../application/resort/fakeWashstandWorld";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => {
  resetFakeBedrock();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  fakeBedrock.tick = 10;
});

const interactions = [
  {
    kind: "toilet",
    expected: { id: "furniture", player: "p", now: 11 },
    register: () => {
      const states = new ShowStates();
      const sound = { playAt: vi.fn() };
      const { world } = fakeToiletWorld();
      const useCase = new UseToilet(
        world,
        states,
        new WatchToiletDismount(world, states, sound, () => fakeBedrock.tick, {
          warn: vi.fn(),
        }),
      );
      const execute = vi.spyOn(useCase, "execute").mockImplementation(() => {});
      registerToiletInteraction(useCase);
      return execute;
    },
  },
  {
    kind: "washstand",
    expected: { id: "furniture", now: 11 },
    register: () => {
      const useCase = new UseWashstand(fakeWashstandWorld(), new ShowStates(), {
        playAt: vi.fn(),
      });
      const execute = vi.spyOn(useCase, "execute").mockImplementation(() => {});
      registerWashstandInteraction(useCase);
      return execute;
    },
  },
] as const;

describe.each(interactions)(
  "$kind interaction",
  ({ kind, expected, register }) => {
    it("passes the execution tick to the use case", () => {
      const execute = register();
      fakeBedrock.events.fire("world.beforeEvents.playerInteractWithEntity", {
        player: { id: "p", selectedSlotIndex: 0 },
        target: { id: "furniture", typeId: FURNITURE_IDS[kind].entity },
        cancel: false,
      });
      fakeBedrock.tick = 11;
      system.run.mock.calls[0]?.[0]();
      expect(execute).toHaveBeenCalledExactlyOnceWith(expected);
    });
  },
);
