import { Player } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { TakeDownTent } from "../../../src/application/camp/takeDownTent";
import { registerTentHits } from "../../../src/infrastructure/camp/bedrock/handlers/tentHits";
import { TentTakeDown } from "../../../src/infrastructure/camp/bedrock/tentTakeDown";
import {
  TENT_ITEM,
  TENT_TYPE,
} from "../../../src/infrastructure/camp/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const game = {
  queue: [] as (() => void)[],
  entities: new Map<string, unknown>(),
};

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.world.getEntity.mockImplementation((id) => game.entities.get(id));
  fakeBedrock.system.run.mockImplementation((run) => game.queue.push(run));
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);

function hitTent(...playersPerTick: number[]) {
  events.clear();
  game.entities.clear();
  game.queue.length = 0;
  fakeBedrock.tick = 1;
  const spawnItem = vi.fn();
  fakeBedrock.world.getDimension.mockReturnValue({ spawnItem });
  const tent = {
    id: "tent",
    typeId: TENT_TYPE,
    isValid: true,
    dimension: { id: "minecraft:overworld" },
    location: { x: 0, y: 64, z: 0 },
    remove() {
      this.isValid = false;
      game.entities.delete(this.id);
    },
  };
  game.entities.set(tent.id, tent);
  const world = Object.assign(
    new TentTakeDown({
      space: { entryOf: () => undefined },
      blocks: { lay: vi.fn() },
      registry: { remove: vi.fn() },
      flaps: { forget: vi.fn() },
    } as never),
    {
      entityLoaded: (id: string) => game.entities.has(id),
      showHitsLeft: vi.fn(),
    },
  );
  registerTentHits(
    new TakeDownTent(world as never),
    { execute: vi.fn() } as never,
    () => undefined,
  );
  const players = Array.from(
    { length: Math.max(...playersPerTick) },
    (_, index) => {
      const id = `player-${index}`;
      const player = Object.assign(Object.create(Player.prototype), {
        id,
        typeId: "minecraft:player",
        isValid: true,
        selectedSlotIndex: 0,
        getComponent: () => ({
          container: {
            getItem: () => undefined,
          },
        }),
      });
      game.entities.set(id, player);
      return player;
    },
  );
  for (const count of playersPerTick) {
    for (const damagingEntity of players.slice(0, count))
      events.fire("world.afterEvents.entityHitEntity", {
        damagingEntity,
        hitEntity: tent,
      });
    fakeBedrock.tick++;
    for (const run of game.queue.splice(0)) run();
  }
  return {
    tent,
    items: spawnItem.mock.calls,
    hints: world.showHitsLeft.mock.calls,
  };
}

it("six players who hit one tent once in the same tick take nothing, and each sees two hits left", () => {
  const { tent, items, hints } = hitTent(6);
  expect(tent.isValid).toBe(true);
  expect(items).toEqual([]);
  expect(hints).toEqual([
    ["player-0", 2],
    ["player-1", 2],
    ["player-2", 2],
    ["player-3", 2],
    ["player-4", 2],
    ["player-5", 2],
  ]);
});

it("one tent item drops when five others hit in the same tick as the third hit", () => {
  const { tent, items, hints } = hitTent(1, 1, 6);
  expect(tent.isValid).toBe(false);
  expect(items).toEqual([[{ typeId: TENT_ITEM, amount: 1 }, tent.location]]);
  expect(hints).toEqual([
    ["player-0", 2],
    ["player-0", 1],
  ]);
});

it("three hits by one player drop one item at the tent", () => {
  const { tent, items } = hitTent(1, 1, 1);
  expect(tent.isValid).toBe(false);
  expect(items).toEqual([[{ typeId: TENT_ITEM, amount: 1 }, tent.location]]);
});
