import type { Entity } from "@minecraft/server";
import * as fc from "fast-check";
import { assert, beforeEach, expect, it, vi } from "vitest";
import type {
  GhostPlacement,
  Ghosts,
} from "../../../src/application/build/ports/ghosts";
import { GHOST_LOOKS } from "../../../src/domain/build/ghost/look";
import { GHOST_SHAPES } from "../../../src/domain/build/ghost/shape";
import { FACINGS } from "../../../src/domain/build/rotation/facing";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockGhosts } from "../../../src/infrastructure/build/bedrock/bedrockGhosts";
import { GHOST_BLOCK_TYPE } from "../../../src/infrastructure/build/identifiers";
import { registerTestGhosts } from "../../../src/infrastructure/build/testHooks/testGhosts";
import {
  fakeBedrock,
  fireScriptEvent,
  resetFakeBedrock,
} from "../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
const { world, events } = fakeBedrock;
const owner = asPlayerId("owner");
const other = asPlayerId("other");
const dimensionId = asDimensionId("minecraft:overworld");
const cell = cellOf({ x: -5, y: 64, z: 2 });
function placement(length: number): GhostPlacement {
  return {
    dimensionId,
    blocks: Array.from({ length }, (_, x) => ({
      cell: cellOf({ ...cell, x }),
      look: "white",
      shape: "cube",
      side: "south",
    })),
  };
}

function fixture() {
  const ghosts = new BedrockGhosts();
  const visible = vi.fn();
  const spectator = vi.fn();
  const players = new Map([
    [
      String(owner),
      { typeId: "minecraft:player", setPropertyOverrideForEntity: visible },
    ],
    [
      String(other),
      { typeId: "minecraft:player", setPropertyOverrideForEntity: spectator },
    ],
  ]);
  const loaded = new Map<string, Entity>();
  const spawn = vi.fn((typeId: string) => {
    const id = String(spawn.mock.calls.length);
    const entity = {
      id,
      typeId,
      isValid: true,
      setRotation: vi.fn(),
      setProperty: vi.fn(),
      remove: () => loaded.delete(id),
    } as unknown as Entity;
    loaded.set(id, entity);
    return entity;
  });
  world.getEntity.mockImplementation(
    (id: string) => players.get(id) ?? loaded.get(id),
  );
  world.getDimension.mockImplementation((id: string) => ({
    spawnEntity: spawn,
    getEntities: ({ type }: { type: string }) =>
      id === "overworld"
        ? [...loaded.values()].filter((e) => e.typeId === type)
        : [],
  }));
  return { ghosts, loaded, spawn, visible, spectator };
}
beforeEach(resetFakeBedrock);

it("needs three steps for 250 blocks and keeps only the same placement object", () => {
  const { ghosts, loaded, spawn, visible, spectator } = fixture();
  const at = placement(250);
  for (const count of [100, 200, 250]) {
    expect(ghosts.show(owner, at)).toBe("spawning");
    ghosts.step();
    expect(loaded.size).toBe(count);
  }
  expect(ghosts.show(owner, at)).toBe("whole");
  ghosts.step();
  expect(spawn).toHaveBeenCalledTimes(250);
  expect(visible.mock.calls).toEqual(
    [...loaded.values()].map((e) => [e, "yasu_build:visible", true]),
  );
  expect(spectator).not.toHaveBeenCalled();
  expect(ghosts.show(owner, { ...at })).toBe("spawning");
  expect(loaded.size).toBe(0);
});

it("reserves pending and shown blocks and retries refused requests", () => {
  const { ghosts, loaded, spectator } = fixture();
  const at = placement(701);
  ghosts.show(owner, placement(1000));
  expect(ghosts.show(other, at)).toBe("refused");
  for (let i = 0; i < 10; i++) ghosts.step();
  expect(ghosts.show(other, at)).toBe("refused");
  ghosts.step();
  expect(loaded.size).toBe(1000);
  ghosts.hide(owner);
  expect(ghosts.show(other, at)).toBe("spawning");
  for (let i = 0; i < 8; i++) ghosts.step();
  expect(ghosts.show(other, at)).toBe("whole");
  expect(spectator).toHaveBeenCalledTimes(701);
});

it("shares a tick across players and cancels queued work when hidden", () => {
  const { ghosts, loaded } = fixture();
  ghosts.show(owner, placement(40));
  expect(ghosts.show(other, placement(1660))).toBe("spawning");
  ghosts.step();
  expect(loaded.size).toBe(100);
  ghosts.hide(other);
  ghosts.step();
  expect(loaded.size).toBe(40);
  ghosts.hide(owner);
  ghosts.step();
  expect(loaded.size).toBe(0);
});

it("skips a failed spawn and rolls back failed visibility setup", () => {
  for (const failure of ["spawn", "override"]) {
    const { ghosts, loaded, spawn, visible } = fixture();
    const at = placement(4);
    (failure === "spawn" ? spawn : visible).mockImplementationOnce(() => {
      throw new Error("unloaded");
    });
    ghosts.show(owner, at);
    ghosts.step();
    expect(ghosts.show(owner, at)).toBe("partial");
    expect(loaded.size).toBe(3);
    ghosts.hide(owner);
    expect(loaded.size).toBe(0);
  }
});

it("removes only orphaned ghosts during sweep and load", () => {
  const { ghosts, loaded, spawn } = fixture();
  ghosts.show(owner, placement(1));
  ghosts.step();
  const owned = [...loaded.keys()];
  const unrelated = spawn("minecraft:pig");
  spawn(GHOST_BLOCK_TYPE);
  ghosts.sweep();
  expect([...loaded.keys()]).toEqual([...owned, unrelated.id]);
  spawn(GHOST_BLOCK_TYPE);
  for (const entity of loaded.values()) ghosts.removeIfOrphan(entity);
  expect([...loaded.keys()]).toEqual([...owned, unrelated.id]);
});

it("sets the position, yaw and property indices before revealing a ghost", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...FACINGS),
      fc.constantFrom(...GHOST_LOOKS),
      fc.constantFrom(...GHOST_SHAPES),
      (side, look, shape) => {
        const { ghosts, spawn, visible } = fixture();
        ghosts.show(owner, {
          dimensionId,
          blocks: [{ cell, side, look, shape }],
        });
        ghosts.step();
        expect(spawn).toHaveBeenCalledWith(GHOST_BLOCK_TYPE, {
          x: -4.5,
          y: 64.0025,
          z: 2.5,
        });
        const entity = spawn.mock.results[0]?.value as Entity;
        expect(entity.setRotation).toHaveBeenCalledWith({
          x: 0,
          y: { south: 0, west: 90, north: 180, east: 270 }[side],
        });
        expect(entity.setProperty).toHaveBeenNthCalledWith(
          1,
          "yasu_build:look",
          GHOST_LOOKS.indexOf(look),
        );
        expect(entity.setProperty).toHaveBeenNthCalledWith(
          2,
          "yasu_build:shape",
          GHOST_SHAPES.indexOf(shape),
        );
        expect(
          vi.mocked(entity.setProperty).mock.invocationCallOrder[1],
        ).toBeLessThan(visible.mock.invocationCallOrder[0] ?? 0);
      },
    ),
  );
});

it("shows a sample three blocks ahead for a server request with a spaced name", () => {
  const show = vi.fn<Ghosts["show"]>();
  const hide = vi.fn();
  registerTestGhosts({ show, hide });
  world.getAllPlayers.mockReturnValue([
    {
      id: owner,
      name: "A Builder",
      isValid: true,
      location: cell,
      dimension: { id: dimensionId },
      getRotation: () => ({ y: 90 }),
    },
  ]);
  const send = (action: string, source?: string) =>
    fireScriptEvent(
      events,
      "yasu_build:test_ghosts",
      `A Builder ${action}`,
      source,
    );
  send("show", "Entity");
  send("show");
  expect(show).toHaveBeenCalledTimes(1);
  const sample = show.mock.calls[0]?.[1];
  assert.isDefined(sample);
  const { blocks } = sample;
  expect(blocks.every((b) => b.cell.x === cell.x - 3)).toBe(true);
  expect(new Set(blocks.map((b) => JSON.stringify(b.cell))).size).toBe(46);
  expect(blocks.slice(0, 26).map((b) => b.look)).toEqual(GHOST_LOOKS);
  expect(blocks.slice(26).map((b) => [b.shape, b.side])).toEqual(
    GHOST_SHAPES.flatMap((shape) => FACINGS.map((side) => [shape, side])),
  );
  send("hide");
  expect(hide).toHaveBeenCalledExactlyOnceWith(owner);
});

it("counts only valid loaded ghosts for the requested owner", () => {
  const { ghosts, loaded } = fixture();
  ghosts.show(owner, placement(3));
  ghosts.show(other, placement(2));
  expect(ghosts.loadedCount(owner)).toBe(0);
  ghosts.step();
  loaded.delete("1");
  Object.assign(loaded.get("2") ?? {}, { isValid: false });
  expect(ghosts.loadedCount(owner)).toBe(1);
  expect(ghosts.loadedCount(other)).toBe(2);
  ghosts.hide(owner);
  expect(ghosts.loadedCount(owner)).toBe(0);
});
