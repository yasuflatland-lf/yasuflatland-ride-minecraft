import { Player } from "@minecraft/server";
import { expect, it, vi } from "vitest";
import { TakeDownTent } from "../../../src/application/camp/takeDownTent";
import { registerTentHits } from "../../../src/infrastructure/camp/bedrock/handlers/tentHits";
import { TentTakeDown } from "../../../src/infrastructure/camp/bedrock/tentTakeDown";
import {
  TENT_ITEM,
  TENT_TYPE,
} from "../../../src/infrastructure/camp/identifiers";

const game = vi.hoisted(() => ({
  tick: 0,
  queue: [] as (() => void)[],
  entities: new Map<string, unknown>(),
  hit: vi.fn<(event: unknown) => void>(),
}));

vi.mock("@minecraft/server", () => ({
  Player: class {},
  ItemStack: class {
    constructor(
      readonly typeId: string,
      readonly amount: number,
    ) {}
  },
  system: {
    get currentTick() {
      return game.tick;
    },
    run: (run: () => void) => game.queue.push(run),
  },
  world: {
    getEntity: (id: string) => game.entities.get(id),
    afterEvents: {
      entityHitEntity: {
        subscribe: (handler: (event: unknown) => void) =>
          game.hit.mockImplementation(handler),
      },
      entityHitBlock: { subscribe: vi.fn() },
    },
    beforeEvents: { playerBreakBlock: { subscribe: vi.fn() } },
  },
}));

function hitTent(...playersPerTick: number[]) {
  game.entities.clear();
  game.queue.length = 0;
  game.tick = 1;
  const items: string[] = [];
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
            addItem(item: { typeId: string }) {
              items.push(item.typeId);
            },
          },
        }),
      });
      game.entities.set(id, player);
      return player;
    },
  );
  for (const count of playersPerTick) {
    for (const damagingEntity of players.slice(0, count))
      game.hit({ damagingEntity, hitEntity: tent });
    game.tick++;
    for (const run of game.queue.splice(0)) run();
  }
  expect(tent.isValid).toBe(false);
  return items;
}

it("six players who hit one tent in the same tick get one tent item", () => {
  expect(hitTent(6)).toEqual([TENT_ITEM]);
});

it("four players in one tick after two earlier hits get one tent item", () => {
  expect(hitTent(1, 1, 4)).toEqual([TENT_ITEM]);
});

it("one player who hits three times gets one tent item", () => {
  expect(hitTent(1, 1, 1)).toEqual([TENT_ITEM]);
});
