import {
  BlockPermutation,
  type Entity,
  type Player,
  type PlayerInteractWithBlockBeforeEvent,
  ScriptEventSource,
  system,
  world,
} from "@minecraft/server";
import { assert, beforeEach, expect, it, vi } from "vitest";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockGhosts } from "../../../src/infrastructure/build/bedrock/bedrockGhosts";
import {
  BUILD_UNDO_TYPE,
  GHOST_BLOCK_TYPE,
  PASTE_PLACE_TYPE,
  PASTE_ROTATE_TYPE,
  SELECTION_WAND_TYPE,
  SPAWN_GLASS_TYPE,
  STRUCTURE_PLACER_TYPE,
  STRUCTURES_EVENT,
} from "../../../src/infrastructure/build/identifiers";
import { installBuild } from "../../../src/infrastructure/build/install";
import {
  TEST_EDIT_EVENT,
  TEST_INPUT_EVENT,
  TEST_RESULT_EVENT,
  TEST_TAP_EVENT,
} from "../../../src/infrastructure/build/testHooks/identifiers";
import { installBuildTestHooks } from "../../../src/infrastructure/build/testHooks/install";
import { startAt } from "../../support/buildSession";
import { defined } from "../../support/defined";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const game = fakeBedrock.world;

const engine = { getStructure: vi.fn() };
vi.mock(import("../../../src/infrastructure/build/testHooks/install"), {
  spy: true,
});
function install(deps: Parameters<typeof installBuild>[0]) {
  expect(installBuild(deps)).toBeUndefined();
  expect(installBuildTestHooks).toHaveBeenCalledTimes(1);
  const parts = defined(
    vi.mocked(installBuildTestHooks).mock.calls[0]?.[0],
    "build hook parts",
  );
  expect(Object.keys(parts).sort()).toEqual(
    [
      "repo",
      "feedback",
      "blocks",
      "aim",
      "aimOverrides",
      "preview",
      "tapTargets",
      "ghosts",
      "pressTapTarget",
      "pressWand",
      "modes",
      "routes",
      "menuCases",
      "menuChoices",
      "pressUndo",
      "endSession",
      "liftPlacement",
      "stand",
      "listStructures",
      "loadStructure",
      "structures",
      "openSurvey",
      "onPlayerLeave",
    ].sort(),
  );
  return parts;
}
beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
  game.getAllPlayers.mockImplementation(() => []);
  fakeBedrock.tick = 1;
  Object.assign(fakeBedrock.world, {
    structureManager: {
      get: engine.getStructure,
      getWorldStructureIds: vi.fn(),
    },
  });
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    GameMode: {},
    EntityInitializationCause: { Loaded: "Loaded" },
  }),
);
vi.mock("@minecraft/server-ui", () => ({
  ActionFormData: vi.fn(),
}));

it.each([false, true])(
  "wires edit ticks to world protection and owner escape (protected: %s)",
  (protectedCell) => {
    const dimensionId = asDimensionId("minecraft:overworld");
    const playerId = asPlayerId("owner");
    const feet = { x: -2, y: 64, z: 3 };
    const stone = blockStateOf("minecraft:stone");
    const states = new Map<number, typeof stone>();
    const teleport = vi.fn();
    const setActionBar = vi.fn();
    let heldItem = SELECTION_WAND_TYPE;
    const player = {
      id: playerId,
      typeId: "minecraft:player",
      isValid: true,
      dimension: { id: dimensionId },
      location: feet,
      getComponent: (kind: string) =>
        kind === "minecraft:inventory"
          ? { container: { getItem: () => ({ typeId: heldItem }) } }
          : undefined,
      sendMessage: vi.fn(),
      teleport,
      onScreenDisplay: { setActionBar },
    } as unknown as Player;
    game.getEntity.mockReturnValue(player);

    game.getDimension.mockReturnValue({
      heightRange: { min: -64, max: 320 },
      getBlock: (cell: typeof feet) => ({
        get permutation() {
          const id = states.get(cell.y)?.typeId ?? "minecraft:air";
          return Object.assign(BlockPermutation.resolve(id), { type: { id } });
        },
        hasTag: () => false,
        setPermutation: (state: typeof stone) =>
          states.set(cell.y, { typeId: state.typeId, states: state.states }),
      }),
    });
    const isProtected = vi.fn(() => protectedCell);
    const build = install({
      isProtected,
      isExcludedEntityType: () => false,
      uncopyableBlockTypes: [],
    });
    const start = { ...feet, y: feet.y - 1 };
    states.set(start.y, stone);
    function pressBlock(cell: typeof feet) {
      const event = {
        player,
        itemStack: { typeId: heldItem },
        isFirstEvent: true,
        block: { dimension: player.dimension, location: cell },
      } as PlayerInteractWithBlockBeforeEvent;
      vi.mocked(system.run).mockClear();
      for (const [interact] of vi.mocked(
        world.beforeEvents.playerInteractWithBlock.subscribe,
      ).mock.calls)
        interact(event);
      for (const [act] of vi.mocked(system.run).mock.calls) act();
      return event;
    }
    heldItem = SPAWN_GLASS_TYPE;
    expect(pressBlock(start).cancel).toBe(true);
    expect(build.repo.get(playerId)).toBeUndefined();
    expect(states.get(feet.y)?.typeId).toBe(
      protectedCell ? undefined : "minecraft:glass",
    );
    states.delete(feet.y);
    isProtected.mockClear();
    heldItem = SELECTION_WAND_TYPE;
    build.pressUndo.execute({ playerId });
    expect(build.repo.get(playerId)).toBeUndefined();
    expect(setActionBar).toHaveBeenLastCalledWith({
      translate: "yasu_build.message.nothing_to_undo",
      with: [],
    });
    pressBlock(start);
    heldItem = BUILD_UNDO_TYPE;
    build.routes.itemUse(player);
    expect(build.repo.get(playerId)?.flow.kind).toBe("idle");
    expect(setActionBar).toHaveBeenLastCalledWith({
      translate: "yasu_build.message.start_cleared",
      with: [],
    });
    heldItem = SELECTION_WAND_TYPE;
    pressBlock(start);
    pressBlock(feet);
    expect(
      build.menuChoices.chooseShape(playerId, "fill", fakeBedrock.tick),
    ).toBe("done");
    for (const [tick] of vi.mocked(system.runInterval).mock.calls) tick();
    const session = build.repo.get(playerId);
    expect(isProtected).toHaveBeenCalledWith(dimensionId, feet);
    expect(session?.isEditing).toBe(false);
    expect(session?.hasHistory).toBe(!protectedCell);
    expect(states.get(feet.y)).toEqual(protectedCell ? undefined : stone);
    if (protectedCell) expect(teleport).not.toHaveBeenCalled();
    else
      expect(teleport).toHaveBeenCalledExactlyOnceWith({
        x: -1.5,
        y: 65,
        z: 3.5,
      });
  },
);

it("warns once when structure announcements together exceed the memory limit", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    installBuild({
      isProtected: () => false,
      isExcludedEntityType: () => false,
      uncopyableBlockTypes: [],
    });
    const subscribe = vi.mocked(
      system.afterEvents.scriptEventReceive.subscribe,
    );
    const announce = (offset: number) => {
      const ids = Array.from({ length: 300 }, (_, i) => `pack:s${offset + i}`);
      for (const [receive] of subscribe.mock.calls) {
        receive({
          sourceType: ScriptEventSource.Server,
          id: STRUCTURES_EVENT,
          message: JSON.stringify({ v: 1, ids }),
        });
      }
    };
    announce(0);
    expect(warn).not.toHaveBeenCalled();
    announce(300);
    announce(600);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("400"),
    );
  } finally {
    warn.mockRestore();
  }
});

it("refreshes the player once on the tick the entrance is found", () => {
  const playerId = asPlayerId("builder");
  const name = "pack:cabin";
  engine.getStructure.mockReturnValue({
    id: name,
    size: { x: 3, y: 1, z: 3 },
    getBlockPermutation: ({ x, z }: { x: number; z: number }) => ({
      type: {
        id: x === 1 && z === 0 ? "minecraft:wooden_door" : "minecraft:air",
      },
    }),
  });
  const build = install({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  const refresh = vi.spyOn(build.preview, "refresh");
  expect(build.loadStructure.execute({ playerId, name, typed: false })).toBe(
    "loaded",
  );
  const session = build.repo.get(playerId);
  expect(session?.clipboard?.contents).toMatchObject({ reading: true });
  for (const [tick] of vi.mocked(system.runInterval).mock.calls) tick();
  expect(session?.clipboard).toMatchObject({
    contents: { reading: false },
    facing: "south",
  });
  expect(refresh).toHaveBeenCalledExactlyOnceWith(playerId, system.currentTick);
});

it("sweeps ghosts at startup and removes orphan ghosts on load", () => {
  const { ghosts } = install({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  assert.instanceOf(ghosts, BedrockGhosts);
  const sweep = vi.spyOn(ghosts, "sweep");
  game.getDimension.mockReturnValue({ getEntities: () => [] });
  for (const [run] of vi.mocked(system.run).mock.calls) run();
  expect(sweep).toHaveBeenCalledOnce();

  const remove = vi.fn();
  const entity = {
    id: "orphan",
    typeId: GHOST_BLOCK_TYPE,
    isValid: true,
    remove,
  } as unknown as Entity;
  for (const [load] of vi.mocked(world.afterEvents.entityLoad.subscribe).mock
    .calls)
    load({ entity });
  expect(remove).toHaveBeenCalledOnce();
});

it("steps ghosts every tick and hides the owner's ghosts on disconnect", () => {
  const { ghosts } = install({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  assert.instanceOf(ghosts, BedrockGhosts);
  const step = vi.spyOn(ghosts, "step");
  for (const [tick, interval] of vi.mocked(system.runInterval).mock.calls)
    if (interval === 1) tick();
  expect(step).toHaveBeenCalledOnce();

  const hide = vi.spyOn(ghosts, "hide");
  const playerId = asPlayerId("owner");
  for (const [leave] of vi.mocked(world.afterEvents.playerLeave.subscribe).mock
    .calls)
    leave({ playerId, playerName: "Owner" });
  expect(hide).toHaveBeenCalledExactlyOnceWith(playerId);
});

it("installs test hooks and clears their player state on disconnect", () => {
  const playerId = asPlayerId("builder");
  const player = {
    id: playerId,
    name: "Builder",
    typeId: "minecraft:player",
    isValid: true,
    onScreenDisplay: { setActionBar: vi.fn() },
  } as unknown as ReturnType<typeof world.getAllPlayers>[number];
  game.getEntity.mockReturnValue(player);
  vi.mocked(world.getAllPlayers).mockReturnValue([player]);
  const build = install({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  const subscribe = vi.mocked(system.afterEvents.scriptEventReceive.subscribe);

  expect(subscribe).toHaveBeenCalledTimes(10);
  const send = (id: string, message: string) => {
    for (const [receive] of subscribe.mock.calls) {
      receive({ sourceType: ScriptEventSource.Server, id, message });
    }
  };
  const readDegrees = () => {
    send(TEST_EDIT_EVENT, `${playerId} state`);
    const [id, reply] =
      vi.mocked(system.sendScriptEvent).mock.calls.at(-1) ?? [];
    expect(id).toBe(TEST_RESULT_EVENT);
    return JSON.parse(reply ?? "{}").pasteReadyDegrees;
  };

  vi.mocked(world.structureManager.getWorldStructureIds).mockReturnValue([]);
  engine.getStructure.mockImplementation((name) =>
    name === "pack:cabin"
      ? { id: "pack:cabin", size: { x: 1, y: 2, z: 3 } }
      : undefined,
  );
  send(STRUCTURES_EVENT, '{"v":1,"ids":["pack:cabin"]}');
  expect(build.listStructures.firstStep().packs).toEqual(["pack"]);
  expect(build.listStructures.rowsOf("pack")).toEqual([
    { name: "pack:cabin", size: { x: 1, y: 2, z: 3 } },
  ]);

  send(TEST_INPUT_EVENT, JSON.stringify({ player: player.name, touch: true }));
  expect(build.aimOverrides.get(playerId)?.input).toBe("touch");
  build.feedback.showMode(playerId, {
    kind: "pasteReady",
    size: { x: 2, y: 1, z: 3 },
    blockCount: 6,
    degrees: 90,
  });
  expect(readDegrees()).toBe(90);

  for (const [leave] of vi.mocked(world.afterEvents.playerLeave.subscribe).mock
    .calls)
    leave({ playerId, playerName: player.name });
  expect(build.aimOverrides.has(playerId)).toBe(false);
  expect(readDegrees()).toBeUndefined();
});

it("uses the supplied test corner and reports the selection menu only on a later tap", () => {
  const playerId = asPlayerId("builder");
  const dimensionId = asDimensionId("minecraft:overworld");
  const start = cellOf({ x: 0, y: 70, z: 0 });
  const end = { x: 4, y: 70, z: 4 };
  const player = {
    id: playerId,
    name: "Builder",
    typeId: "minecraft:player",
    isValid: true,
    isSneaking: true,
    dimension: { id: dimensionId },
    getBlockFromViewDirection: () => undefined,
    getHeadLocation: () => start,
    getViewDirection: () => ({ x: 1, y: 0, z: 0 }),
    onScreenDisplay: { setActionBar: vi.fn() },
  } as unknown as Player;
  vi.mocked(world.getAllPlayers).mockReturnValue([player]);
  game.getEntity.mockReturnValue(player);
  game.getDimension.mockReturnValue({
    heightRange: { min: -64, max: 320 },
  });
  const build = install({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  const session = build.repo.getOrCreate(playerId);
  startAt(session, {
    dimensionId,
    cell: start,
    material: blockStateOf("minecraft:stone"),
  });
  const tap = (type: "air" | "block") => {
    for (const [receive] of vi.mocked(
      system.afterEvents.scriptEventReceive.subscribe,
    ).mock.calls)
      receive({
        sourceType: ScriptEventSource.Server,
        id: TEST_TAP_EVENT,
        message: JSON.stringify({ player: player.name, tap: type, ...end }),
      });
    const [event, reply] =
      vi.mocked(system.sendScriptEvent).mock.lastCall ?? [];
    expect(event).toBe(TEST_RESULT_EVENT);
    return JSON.parse(reply ?? "{}");
  };
  expect(tap("air")).toMatchObject({
    flow: { kind: "baseHeight", taps: { to: end } },
    message: "heightAim",
  });
  const fixed = tap("block");
  expect(fixed.flow.kind).toBe("selected");
  expect(fixed.menu).toBeUndefined();
  const first = tap("air").menu;
  expect(first[0]).toMatchObject({ id: "fill" });
  expect(first).not.toContainEqual(
    expect.objectContaining({ id: "adjustHeight" }),
  );
  expect(tap("air").menu[0]).toMatchObject({ id: "adjustHeight" });
});

it("declares every build tool that handles item use during installation", async () => {
  vi.resetModules();
  const { opensOwnForm } = await import(
    "../../../src/infrastructure/shared/forms/formItem"
  );
  const { installBuild } = await import(
    "../../../src/infrastructure/build/install"
  );
  const tools = [
    SELECTION_WAND_TYPE,
    STRUCTURE_PLACER_TYPE,
    BUILD_UNDO_TYPE,
    PASTE_ROTATE_TYPE,
    PASTE_PLACE_TYPE,
  ];
  for (const id of tools) expect(opensOwnForm(id)).toBe(false);
  installBuild({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  for (const id of tools) expect(opensOwnForm(id)).toBe(true);
});

it("sweeps spawned items after erasing but ignores loaded items", () => {
  const { blocks } = install({
    isProtected: () => false,
    isExcludedEntityType: () => false,
    uncopyableBlockTypes: [],
  });
  const id = asDimensionId("minecraft:overworld");
  const location = cellOf({ x: 1, y: 2, z: 3 });
  game.getDimension.mockReturnValue({
    getBlock: () => ({ setPermutation: vi.fn() }),
  });
  expect(blocks.erase(id, location)).toBe(true);
  const spawn = defined(
    vi.mocked(world.afterEvents.entitySpawn.subscribe).mock.calls[0]?.[0],
    "spawn subscription",
  );
  const entity = {
    typeId: "minecraft:item",
    isValid: true,
    dimension: { id },
    location,
    remove: vi.fn(),
  };
  spawn({ entity, cause: "Loaded" } as never);
  expect(entity.remove).not.toHaveBeenCalled();
  spawn({ entity, cause: "Spawned" } as never);
  expect(entity.remove).toHaveBeenCalledOnce();
});
