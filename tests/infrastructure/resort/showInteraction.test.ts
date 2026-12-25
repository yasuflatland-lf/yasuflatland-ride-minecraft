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

const onPlayerInteractWithEntity = fakeBedrock.events.signal(
  "world.beforeEvents.playerInteractWithEntity",
).subscribe;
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
    function fixture() {
      const execute = register();
      const press = (player = "p", typeId = FURNITURE_IDS[kind].entity) => {
        const ev = {
          player: { id: player },
          target: { id: "furniture", typeId },
          cancel: false,
        };
        onPlayerInteractWithEntity.mock.calls[0]?.[0](ev);
        return ev;
      };
      return { execute, press };
    }
    it("ignores other entity types", () => {
      const f = fixture();
      expect(f.press("p", "minecraft:pig").cancel).toBe(false);
      expect(system.run).not.toHaveBeenCalled();
      expect(f.execute).not.toHaveBeenCalled();
    });
    it("cancels and defers one request per player per tick, using the execution tick", () => {
      const f = fixture();
      expect(f.press().cancel).toBe(true);
      expect(f.press().cancel).toBe(true);
      expect(system.run).toHaveBeenCalledTimes(1);
      expect(f.execute).not.toHaveBeenCalled();
      fakeBedrock.tick = 11;
      system.run.mock.calls[0]?.[0]();
      expect(f.execute).toHaveBeenCalledExactlyOnceWith(expected);
    });
    it("accepts different players in one tick and the same player in the next tick", () => {
      const f = fixture();
      f.press("p");
      f.press("q");
      fakeBedrock.tick++;
      f.press("p");
      f.press("p");
      expect(system.run).toHaveBeenCalledTimes(3);
      for (const [run] of system.run.mock.calls) run();
      expect(f.execute).toHaveBeenCalledTimes(3);
    });
  },
);
