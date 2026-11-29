import { Player } from "@minecraft/server";
import fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DutchOvenActions } from "../../../src/application/camp/dutchOven";
import type { FirePitActions } from "../../../src/application/camp/firePit";
import type { FoldLegacyTents } from "../../../src/application/camp/foldLegacyTents";
import type { GasLanternActions } from "../../../src/application/camp/gasLantern";
import type { HitChair } from "../../../src/application/camp/hitChair";
import type { HitTable } from "../../../src/application/camp/hitTable";
import type { PitchTent } from "../../../src/application/camp/pitchTent";
import type { PlaceChair } from "../../../src/application/camp/placeChair";
import type { PlaceTable } from "../../../src/application/camp/placeTable";
import type { SwitchLantern } from "../../../src/application/camp/switchLantern";
import type { TakeDownTent } from "../../../src/application/camp/takeDownTent";
import type { Repaint } from "../../../src/application/shared/repaint";
import { TENT_LAYOUT_VERSION, TENT_SPEC } from "../../../src/domain/camp/spec";
import type { TentId } from "../../../src/domain/camp/tent";
import {
  PITCHED_STATE,
  type TentBlock,
  type TentPose,
  tentCells,
} from "../../../src/domain/camp/tent";
import { snapYaw } from "../../../src/domain/shared/facing";
import {
  type LaidCell,
  relayCells,
} from "../../../src/domain/shared/laidCells";
import { PAINTS } from "../../../src/domain/shared/paint";
import { registerDutchOven } from "../../../src/infrastructure/camp/bedrock/handlers/dutchOven";
import { registerFirePit } from "../../../src/infrastructure/camp/bedrock/handlers/firePit";
import { registerGasLantern } from "../../../src/infrastructure/camp/bedrock/handlers/gasLantern";
import { registerChairHits } from "../../../src/infrastructure/camp/bedrock/handlers/hits";
import { registerChairPlacement } from "../../../src/infrastructure/camp/bedrock/handlers/placement";
import { registerTable } from "../../../src/infrastructure/camp/bedrock/handlers/table";
import { registerTentHits } from "../../../src/infrastructure/camp/bedrock/handlers/tentHits";
import { registerTentLifecycle } from "../../../src/infrastructure/camp/bedrock/handlers/tentLifecycle";
import { registerTentLoop } from "../../../src/infrastructure/camp/bedrock/handlers/tentLoop";
import { registerTentPlacement } from "../../../src/infrastructure/camp/bedrock/handlers/tentPlacement";
import { TENT_CELL_CODEC } from "../../../src/infrastructure/camp/bedrock/tentBlocks";
import { TentFlapStore } from "../../../src/infrastructure/camp/bedrock/tentFlapStore";
import {
  CAMP_TABLE_TYPE,
  CHAIR_KINDS,
  DUTCH_OVEN_TYPE,
  FIRE_PIT_TYPE,
  GAS_LANTERN_TYPE,
  TENT_FLAP_PROPERTY,
  TENT_ITEM,
  TENT_LANTERN_PROPERTY,
  TENT_TYPE,
  TEST_LOW_CHAIR_HIT_EVENT,
  TEST_NOGA_CHAIR_HIT_EVENT,
  TEST_TENT_FOLD_LEGACY_EVENT,
  TEST_TENT_HIT_EVENT,
  TEST_TENT_LANTERN_EVENT,
  TEST_TENT_PITCH_EVENT,
} from "../../../src/infrastructure/camp/identifiers";
import type { DynamicPropertyTentRegistry } from "../../../src/infrastructure/camp/persistence/tentRegistry";
import { registerTestChairHit } from "../../../src/infrastructure/camp/testHooks/chairHit";
import { registerTestTent } from "../../../src/infrastructure/camp/testHooks/tent";
import { registerTestTentLantern } from "../../../src/infrastructure/camp/testHooks/tentLantern";
import { dyeOf } from "../../../src/infrastructure/shared/dyes";
import {
  HEADLIGHT_SWITCH_TYPE,
  NAMESPACE,
} from "../../../src/infrastructure/shared/identifiers";
import type { CellLayer } from "../../../src/infrastructure/shared/laidCells";
import { lanternCell } from "../../../src/test-pack/scenarios/support/tentContract";
import { campTopHosts } from "../../support/campTopHosts";
import { defined } from "../../support/defined";

type Handler = (ev: never) => void;

const game = vi.hoisted(() => ({
  hit: vi.fn<(handler: Handler) => void>(),
  interact: vi.fn<(handler: Handler) => void>(),
  script: vi.fn<(handler: Handler, options?: unknown) => void>(),
  run: vi.fn<(callback: () => void) => void>(),
  runInterval: vi.fn<(callback: () => void, ticks?: number) => void>(),
  hitBlock: vi.fn<(handler: Handler) => void>(),
  breakBlock: vi.fn<(handler: Handler) => void>(),
  remove: vi.fn<(handler: Handler) => void>(),
  load: vi.fn<(handler: Handler) => void>(),
  spawn: vi.fn<(handler: Handler) => void>(),
  getEntity: vi.fn(),
  currentTick: 10,
}));
vi.mock("@minecraft/server", () => ({
  Direction: {
    Up: "Up",
    Down: "Down",
    North: "North",
    South: "South",
    East: "East",
    West: "West",
  },
  ScriptEventSource: { Server: "Server", Entity: "Entity" },
  GameMode: { Creative: "Creative", Survival: "Survival" },
  EntityInitializationCause: { Loaded: "Loaded", Spawned: "Spawned" },
  BlockPermutation: { resolve: vi.fn() },
  Player: class {},
  system: {
    get currentTick() {
      return game.currentTick;
    },
    run: game.run,
    runInterval: game.runInterval,
    afterEvents: { scriptEventReceive: { subscribe: game.script } },
  },
  world: {
    getEntity: game.getEntity,
    beforeEvents: {
      playerInteractWithEntity: { subscribe: vi.fn() },
      playerInteractWithBlock: { subscribe: game.interact },
      playerBreakBlock: { subscribe: game.breakBlock },
      entityRemove: { subscribe: game.remove },
    },
    afterEvents: {
      entityHitEntity: { subscribe: game.hit },
      entityHitBlock: { subscribe: game.hitBlock },
      entityLoad: { subscribe: game.load },
      entitySpawn: { subscribe: game.spawn },
    },
  },
}));

function subscribed(signal: { mock: { calls: unknown[][] } }) {
  return defined(signal.mock.calls[0]?.[0], "handler") as (ev: unknown) => void;
}

const playerWithId = (id: string, held?: string) =>
  Object.assign(Object.create(Player.prototype) as object, {
    id,
    isValid: true,
    selectedSlotIndex: 0,
    getComponent: () => ({
      container: {
        getItem: () => (held === undefined ? undefined : { typeId: held }),
      },
    }),
  });

function fakeHitChair() {
  const execute = vi.fn(() => false);
  return { execute, hitChair: { execute } as unknown as HitChair };
}

beforeEach(() => {
  vi.clearAllMocks();
  game.currentTick = 10;
});

describe("placeable camp gear hits", () => {
  function setupLantern(hit = vi.fn()) {
    const toggle = vi.fn();
    registerGasLantern(
      { hit, switch: toggle } as unknown as GasLanternActions,
      {} as Parameters<typeof registerGasLantern>[1],
      campTopHosts(),
    );
    return toggle;
  }

  it.each([
    [
      FIRE_PIT_TYPE,
      (hit: ReturnType<typeof vi.fn>) =>
        registerFirePit({ hit } as unknown as FirePitActions),
    ],
    [
      CAMP_TABLE_TYPE,
      (hit: ReturnType<typeof vi.fn>) =>
        registerTable(
          {} as PlaceTable,
          { execute: hit } as unknown as HitTable,
        ),
    ],
    [GAS_LANTERN_TYPE, setupLantern],
    [
      DUTCH_OVEN_TYPE,
      (hit: ReturnType<typeof vi.fn>) =>
        registerDutchOven(
          { hit } as unknown as DutchOvenActions,
          {} as Parameters<typeof registerDutchOven>[1],
          campTopHosts(),
        ),
    ],
  ] as const)(
    "ignores dye and counts one non-dye hit per player per tick on %s",
    (typeId, register) => {
      const hit = vi.fn();
      register(hit);
      const handler = subscribed(game.hit);
      const strike = (id: string, held?: string) =>
        handler({
          damagingEntity: playerWithId(id, held),
          hitEntity: { id: "gear", typeId },
        });
      strike("p", dyeOf("blue"));
      expect(hit).not.toHaveBeenCalled();
      strike("p");
      strike("p");
      expect(hit).toHaveBeenCalledTimes(1);
      strike("q");
      expect(hit).toHaveBeenCalledTimes(2);
      game.currentTick++;
      strike("p");
      expect(hit).toHaveBeenCalledTimes(3);
    },
  );

  it("switches the gas lantern when the hitter holds the headlight switch", () => {
    const hit = vi.fn();
    const toggle = setupLantern(hit);
    subscribed(game.hit)({
      damagingEntity: playerWithId("p", HEADLIGHT_SWITCH_TYPE),
      hitEntity: { id: "lantern", typeId: GAS_LANTERN_TYPE },
    });
    expect(toggle).toHaveBeenCalledExactlyOnceWith("lantern", 10);
    expect(hit).not.toHaveBeenCalled();
  });
});

describe("registerChairHits (ADR 0122)", () => {
  it.each(["low_chair", "noga_chair"] as const)(
    "ignores dye and defers one recovery hit per player per tick on a %s",
    (kind) => {
      const { execute, hitChair } = fakeHitChair();
      registerChairHits(hitChair);
      const handler = subscribed(game.hit);
      const strike = (player: string, held?: string) =>
        handler({
          damagingEntity: playerWithId(player, held),
          hitEntity: { id: "chair", typeId: CHAIR_KINDS[kind].typeId },
        });
      strike("p", dyeOf("blue"));
      expect(game.run).not.toHaveBeenCalled();
      strike("p");
      strike("p");
      strike("q");
      game.currentTick++;
      strike("p");
      expect(execute).not.toHaveBeenCalled();
      for (const [run] of game.run.mock.calls) run();
      expect(execute.mock.calls).toEqual([
        [{ kind, chairId: "chair", playerId: "p", tick: 10 }],
        [{ kind, chairId: "chair", playerId: "q", tick: 10 }],
        [{ kind, chairId: "chair", playerId: "p", tick: 11 }],
      ]);
    },
  );

  it("ignores a hit by something other than a player, or on another entity", () => {
    const { execute, hitChair } = fakeHitChair();
    registerChairHits(hitChair);
    const handler = subscribed(game.hit);
    handler({
      damagingEntity: { id: "zombie" },
      hitEntity: { id: "chair", typeId: CHAIR_KINDS.low_chair.typeId },
    });
    handler({
      damagingEntity: playerWithId("p"),
      hitEntity: { id: "car", typeId: "yasu_ride:suv" },
    });
    expect(game.run).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
});

describe("registerChairPlacement (ADR 0122)", () => {
  function setup(cell: { x: number; y: number; z: number } | undefined) {
    const cellFor = vi.fn(() => cell);
    const execute = vi.fn(() => true);
    registerChairPlacement({ cellFor, execute } as unknown as PlaceChair);
    const handler = subscribed(game.interact);
    const press = (over: Record<string, unknown> = {}) => {
      const ev = {
        isFirstEvent: true,
        itemStack: { typeId: CHAIR_KINDS.low_chair.itemId },
        block: {
          dimension: { id: "overworld" },
          location: { x: 1, y: 2, z: 3 },
        },
        blockFace: "Up",
        player: {
          id: "p",
          selectedSlotIndex: 4,
          getRotation: () => ({ x: 0, y: 45 }),
        },
        cancel: false,
        ...over,
      };
      handler(ev);
      return ev;
    };
    return { cellFor, execute, press };
  }

  it.each(["Down", "North", "South", "East", "West"])(
    "leaves presses on the %s face uncancelled",
    (face) => {
      const { press, cellFor } = setup(undefined);
      expect(press({ blockFace: face }).cancel).toBe(false);
      expect(cellFor).toHaveBeenCalledExactlyOnceWith(
        "overworld",
        { x: 1, y: 2, z: 3 },
        face.toLowerCase(),
      );
      expect(game.run).not.toHaveBeenCalled();
    },
  );

  it.each(["low_chair", "noga_chair"] as const)(
    "cancels the press and places the %s on the next tick",
    (kind) => {
      const cell = { x: 1, y: 2, z: 3 };
      const { cellFor, execute, press } = setup(cell);
      const ev = press({ itemStack: { typeId: CHAIR_KINDS[kind].itemId } });
      expect(cellFor).toHaveBeenCalledExactlyOnceWith("overworld", cell, "up");
      expect(ev.cancel).toBe(true);
      expect(execute).not.toHaveBeenCalled();
      defined(game.run.mock.calls[0]?.[0], "next tick")();
      expect(execute).toHaveBeenCalledExactlyOnceWith({
        playerId: "p",
        dimensionId: "overworld",
        kind,
        blockLocation: cell,
        yaw: 45,
        slot: 4,
      });
    },
  );

  it("places once per player per tick, however often the press repeats", () => {
    const { press } = setup({ x: 1, y: 2, z: 3 });
    press();
    press();
    expect(game.run).toHaveBeenCalledTimes(1);
    game.currentTick = 11;
    press();
    expect(game.run).toHaveBeenCalledTimes(2);
  });

  it("leaves the press to the block when the chair cannot go there", () => {
    const { press } = setup(undefined);
    const ev = press();
    expect(ev.cancel).toBe(false);
    expect(game.run).not.toHaveBeenCalled();
  });

  it("ignores a repeated press, another item, and an empty hand", () => {
    const { cellFor, press } = setup({ x: 1, y: 2, z: 3 });
    press({ isFirstEvent: false });
    press({ itemStack: { typeId: "minecraft:dirt" } });
    press({ itemStack: undefined });
    expect(cellFor).not.toHaveBeenCalled();
    expect(game.run).not.toHaveBeenCalled();
  });
});

describe("registerTestChairHit (ADR 0010, 0122)", () => {
  it("subscribes to each registered chair test namespace", () => {
    registerTestChairHit(fakeHitChair().hitChair);
    expect(game.script.mock.calls[0]?.[1]).toEqual({
      namespaces: [NAMESPACE, "yasu_ride_test"],
    });
  });

  it("routes the Noga Chair server event to its own kind", () => {
    const { execute, hitChair } = fakeHitChair();
    registerTestChairHit(hitChair);
    subscribed(game.script)({
      id: TEST_NOGA_CHAIR_HIT_EVENT,
      sourceType: "Server",
      message: " noga-id ",
    });
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      kind: "noga_chair",
      chairId: "noga-id",
      tick: 10,
    });
  });

  it("hits the chair whose id the server sent, without a player", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter((s) => s.trim() !== ""),
        fc.constantFrom("", " ", "\n"),
        (id, pad) => {
          vi.clearAllMocks();
          const { execute, hitChair } = fakeHitChair();
          registerTestChairHit(hitChair);
          subscribed(game.script)({
            id: TEST_LOW_CHAIR_HIT_EVENT,
            sourceType: "Server",
            message: `${pad}${id}${pad}`,
          });
          expect(execute).toHaveBeenCalledWith({
            kind: "low_chair",
            chairId: id.trim(),
            tick: 10,
          });
        },
      ),
    );
  });

  it("ignores other events, other sources, and a message with no id", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { execute, hitChair } = fakeHitChair();
    registerTestChairHit(hitChair);
    const handler = subscribed(game.script);
    handler({ id: "yasu_ride:other", sourceType: "Server", message: "chair" });
    handler({
      id: TEST_LOW_CHAIR_HIT_EVENT,
      sourceType: "Entity",
      message: "chair",
    });
    handler({
      id: TEST_LOW_CHAIR_HIT_EVENT,
      sourceType: "Server",
      message: "  ",
    });
    expect(execute).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("registerTentPlacement (ADR 0131)", () => {
  function setup(accepts = true) {
    const accept = vi.fn(() => accepts);
    const execute = vi.fn(() => true);
    registerTentPlacement({ accepts: accept, execute } as unknown as PitchTent);
    const handler = subscribed(game.interact);
    const press = (over: Record<string, unknown> = {}) => {
      const ev = {
        isFirstEvent: true,
        itemStack: { typeId: TENT_ITEM },
        block: {
          dimension: { id: "overworld" },
          location: { x: 1, y: 2, z: 3 },
        },
        blockFace: "Up",
        player: {
          id: "p",
          selectedSlotIndex: 4,
          getRotation: () => ({ x: 0, y: 45 }),
        },
        cancel: false,
        ...over,
      };
      handler(ev);
      return ev;
    };
    return { accept, execute, press };
  }

  it("cancels the press and pitches on the next tick, once per player per tick", () => {
    const { accept, execute, press } = setup();
    expect(press().cancel).toBe(true);
    press();
    expect(accept).toHaveBeenCalledWith("overworld", { x: 1, y: 2, z: 3 });
    expect(game.run).toHaveBeenCalledTimes(1);
    defined(game.run.mock.calls[0]?.[0], "next tick")();
    expect(execute).toHaveBeenCalledWith({
      playerId: "p",
      dimensionId: "overworld",
      clicked: { x: 1, y: 2, z: 3 },
      yaw: 45,
      slot: 4,
    });
    game.currentTick = 11;
    press();
    expect(game.run).toHaveBeenCalledTimes(2);
  });

  it("acts only for the tent item, the first event, and the top face", () => {
    const { accept, press } = setup();
    for (const over of [
      { isFirstEvent: false },
      { itemStack: { typeId: CHAIR_KINDS.low_chair.itemId } },
      { itemStack: undefined },
      { blockFace: "North" },
    ])
      expect(press(over).cancel).toBe(false);
    expect(accept).not.toHaveBeenCalled();
    expect(game.run).not.toHaveBeenCalled();
  });

  it("leaves a press on our blocks to the block", () => {
    const { press } = setup(false);
    expect(press().cancel).toBe(false);
    expect(game.run).not.toHaveBeenCalled();
  });
});

describe("registerTentHits (ADR 0130, 0131)", () => {
  function setup() {
    const execute = vi.fn(() => false);
    const paint = vi.fn(() => true);
    const owner = vi.fn((_d: string, _c: unknown, typeId: string) =>
      typeId === "yasu_ride:tent_wall" || typeId === "yasu_ride:tent_flap"
        ? "tent"
        : undefined,
    );
    registerTentHits(
      { execute } as unknown as TakeDownTent,
      { execute: paint } as unknown as Repaint<TentId>,
      owner as never,
    );
    return { execute, paint, owner };
  }
  const block = (typeId: string) => ({
    typeId,
    location: { x: 1, y: 2, z: 3 },
    dimension: { id: "overworld" },
  });

  it("counts a player's hit on an owned tent block, and ignores other blocks and hitters", () => {
    const { execute, owner } = setup();
    const handler = subscribed(game.hitBlock);
    handler({
      damagingEntity: playerWithId("p"),
      hitBlock: block("minecraft:stone"),
    });
    handler({
      damagingEntity: { id: "zombie" },
      hitBlock: block("yasu_ride:tent_wall"),
    });
    expect(execute).not.toHaveBeenCalled();
    handler({
      damagingEntity: playerWithId("p"),
      hitBlock: block("yasu_ride:tent_wall"),
    });
    expect(owner).toHaveBeenLastCalledWith(
      "overworld",
      { x: 1, y: 2, z: 3 },
      "yasu_ride:tent_wall",
    );
    defined(game.run.mock.calls[0]?.[0], "deferred hit")();
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      tentId: "tent",
      tick: 10,
      playerId: "p",
    });
  });

  it("counts a player's hit on a laid tent flap, open or closed, as on a wall (ADR 0132)", () => {
    const { execute, owner } = setup();
    subscribed(game.hitBlock)({
      damagingEntity: playerWithId("p"),
      hitBlock: block("yasu_ride:tent_flap"),
    });
    expect(owner).toHaveBeenLastCalledWith(
      "overworld",
      { x: 1, y: 2, z: 3 },
      "yasu_ride:tent_flap",
    );
    defined(game.run.mock.calls[0]?.[0], "deferred hit")();
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      tentId: "tent",
      tick: 10,
      playerId: "p",
    });
  });

  it("counts a Creative break and a block hit in the same tick once", () => {
    const { execute } = setup();
    const player = Object.assign(playerWithId("p"), {
      getGameMode: () => "Creative",
    });
    subscribed(game.breakBlock)({
      player,
      block: block("yasu_ride:tent_wall"),
      dimension: { id: "overworld" },
    });
    subscribed(game.hitBlock)({
      damagingEntity: player,
      hitBlock: block("yasu_ride:tent_wall"),
    });
    expect(game.run).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();
    defined(game.run.mock.calls[0]?.[0], "deferred break")();
    expect(execute).toHaveBeenCalledTimes(1);
    game.currentTick = 11;
    subscribed(game.hitBlock)({
      damagingEntity: player,
      hitBlock: block("yasu_ride:tent_wall"),
    });
    defined(game.run.mock.calls[1]?.[0], "next swing")();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("ignores a Creative break on a block no tent owns", () => {
    const { execute, owner } = setup();
    subscribed(game.breakBlock)({
      player: Object.assign(playerWithId("p"), {
        getGameMode: () => "Creative",
      }),
      block: block("minecraft:stone"),
      dimension: { id: "overworld" },
    });
    expect(owner).toHaveBeenCalledWith(
      "overworld",
      { x: 1, y: 2, z: 3 },
      "minecraft:stone",
    );
    expect(game.run).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("ignores a Survival break", () => {
    setup();
    subscribed(game.breakBlock)({
      player: Object.assign(playerWithId("p"), {
        getGameMode: () => "Survival",
      }),
      block: block("yasu_ride:tent_wall"),
      dimension: { id: "overworld" },
    });
    expect(game.run).not.toHaveBeenCalled();
  });

  it("counts a player's hit on the tent entity", () => {
    const { execute } = setup();
    const handler = subscribed(game.hit);
    handler({
      damagingEntity: playerWithId("p"),
      hitEntity: { id: "chair", typeId: CHAIR_KINDS.low_chair.typeId },
    });
    handler({
      damagingEntity: playerWithId("p"),
      hitEntity: { id: "t", typeId: TENT_TYPE },
    });
    defined(game.run.mock.calls[0]?.[0], "deferred hit")();
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      tentId: "t",
      tick: 10,
      playerId: "p",
    });
  });

  const dyes = fc.constantFrom(...PAINTS);
  const creativeWith = (held?: string) =>
    Object.assign(playerWithId("p", held), { getGameMode: () => "Creative" });

  it("repaints on a dye hit on a tent block, never taking it down (ADR 0036)", () => {
    fc.assert(
      fc.property(dyes, (paint) => {
        vi.clearAllMocks();
        const { execute, paint: paintTent } = setup();
        subscribed(game.hitBlock)({
          damagingEntity: playerWithId("p", dyeOf(paint)),
          hitBlock: block("yasu_ride:tent_wall"),
        });
        expect(paintTent).not.toHaveBeenCalled();
        defined(game.run.mock.calls[0]?.[0], "deferred paint")();
        expect(paintTent).toHaveBeenCalledExactlyOnceWith({
          playerId: "p",
          entityId: "tent",
          paint,
          tick: 10,
        });
        expect(execute).not.toHaveBeenCalled();
      }),
    );
  });

  it("repaints on a dye hit on the tent entity", () => {
    fc.assert(
      fc.property(dyes, (paint) => {
        vi.clearAllMocks();
        const { execute, paint: paintTent } = setup();
        subscribed(game.hit)({
          damagingEntity: playerWithId("p", dyeOf(paint)),
          hitEntity: { id: "t", typeId: TENT_TYPE },
        });
        expect(paintTent).not.toHaveBeenCalled();
        defined(game.run.mock.calls[0]?.[0], "deferred paint")();
        expect(paintTent).toHaveBeenCalledExactlyOnceWith({
          playerId: "p",
          entityId: "t",
          paint,
          tick: 10,
        });
        expect(execute).not.toHaveBeenCalled();
      }),
    );
  });

  it("repaints on a Creative dye break only inside the deferred callback", () => {
    fc.assert(
      fc.property(dyes, (paint) => {
        vi.clearAllMocks();
        const { execute, paint: paintTent } = setup();
        subscribed(game.breakBlock)({
          player: creativeWith(dyeOf(paint)),
          block: block("yasu_ride:tent_wall"),
          dimension: { id: "overworld" },
        });
        expect(paintTent).not.toHaveBeenCalled();
        defined(game.run.mock.calls[0]?.[0], "deferred break")();
        expect(paintTent).toHaveBeenCalledExactlyOnceWith({
          playerId: "p",
          entityId: "tent",
          paint,
          tick: 10,
        });
        expect(execute).not.toHaveBeenCalled();
      }),
    );
  });

  it("paints the dye swung at a Creative break, not the one held a tick later", () => {
    const { paint } = setup();
    const player = creativeWith(dyeOf("red"));
    subscribed(game.breakBlock)({
      player,
      block: block("yasu_ride:tent_wall"),
      dimension: { id: "overworld" },
    });
    Object.assign(player, { getComponent: () => undefined });
    defined(game.run.mock.calls[0]?.[0], "deferred break")();
    expect(paint).toHaveBeenCalledExactlyOnceWith({
      playerId: "p",
      entityId: "tent",
      paint: "red",
      tick: 10,
    });
  });

  it("drops a Creative break when the player leaves before the deferred tick", () => {
    for (const held of [undefined, dyeOf("red")]) {
      vi.clearAllMocks();
      const { execute, paint } = setup();
      const player = creativeWith(held);
      subscribed(game.breakBlock)({
        player,
        block: block("yasu_ride:tent_wall"),
        dimension: { id: "overworld" },
      });
      Object.assign(player, {
        isValid: false,
        getComponent: () => {
          throw new Error("InvalidEntityError");
        },
      });
      expect(
        defined(game.run.mock.calls[0]?.[0], "deferred break"),
      ).not.toThrow();
      expect(execute).not.toHaveBeenCalled();
      expect(paint).not.toHaveBeenCalled();
    }
  });

  it("takes down with an empty hand or a non-dye item, and never paints", () => {
    for (const held of [undefined, "minecraft:stick", "minecraft:dirt"]) {
      vi.clearAllMocks();
      const { execute, paint } = setup();
      subscribed(game.hitBlock)({
        damagingEntity: playerWithId("p", held),
        hitBlock: block("yasu_ride:tent_wall"),
      });
      subscribed(game.hit)({
        damagingEntity: playerWithId("q", held),
        hitEntity: { id: "t", typeId: TENT_TYPE },
      });
      for (const [run] of game.run.mock.calls) run();
      expect(execute).toHaveBeenCalledTimes(2);
      expect(paint).not.toHaveBeenCalled();
    }
  });

  it("paints once for a Creative dye break and a block hit in the same tick", () => {
    const { paint } = setup();
    const player = creativeWith(dyeOf("red"));
    subscribed(game.breakBlock)({
      player,
      block: block("yasu_ride:tent_wall"),
      dimension: { id: "overworld" },
    });
    subscribed(game.hitBlock)({
      damagingEntity: player,
      hitBlock: block("yasu_ride:tent_wall"),
    });
    expect(game.run).toHaveBeenCalledTimes(1);
    defined(game.run.mock.calls[0]?.[0], "deferred break")();
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it("counts only the plain hit after three dye hits in their own ticks", () => {
    const { execute, paint } = setup();
    for (const tick of [10, 11, 12]) {
      game.currentTick = tick;
      subscribed(game.hitBlock)({
        damagingEntity: playerWithId("p", dyeOf("blue")),
        hitBlock: block("yasu_ride:tent_wall"),
      });
    }
    game.currentTick = 13;
    subscribed(game.hitBlock)({
      damagingEntity: playerWithId("p"),
      hitBlock: block("yasu_ride:tent_wall"),
    });
    for (const [run] of game.run.mock.calls) run();
    expect(paint).toHaveBeenCalledTimes(3);
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      tentId: "tent",
      tick: 13,
      playerId: "p",
    });
  });

  it("never paints from the test hit event, which has no player", () => {
    const { paint } = setup();
    const take = vi.fn(() => false);
    registerTestTent(
      { execute: vi.fn() } as unknown as PitchTent,
      { execute: take } as unknown as TakeDownTent,
      fakeRegistry([]),
      { execute: vi.fn() } as unknown as FoldLegacyTents,
    );
    subscribed(game.script)({
      id: TEST_TENT_HIT_EVENT,
      sourceType: "Server",
      message: "t",
    });
    expect(take).toHaveBeenCalledWith({ tentId: "t", tick: 10 });
    expect(paint).not.toHaveBeenCalled();
  });
});

const POSE: TentPose = { x: 110, y: -60, z: 46, yaw: snapYaw(180) };
const fakeRegistry = (ids: string[]) =>
  ({
    all: () =>
      ids.map((id) => ({
        id,
        dimensionId: "overworld",
        pose: POSE,
        layout: TENT_LAYOUT_VERSION,
      })),
    remove: vi.fn(),
  }) as unknown as DynamicPropertyTentRegistry & {
    remove: ReturnType<typeof vi.fn>;
  };

describe("registerTentLoop (ADR 0131, 0132, 0134)", () => {
  const tentEntity = (props: Record<string, unknown> = {}) => ({
    id: "a",
    isValid: true,
    typeId: TENT_TYPE,
    getProperty: vi.fn((name: string) => props[name]),
    setProperty: vi.fn(),
  });
  function run(
    entity: ReturnType<typeof tentEntity>,
    ids = ["a", "b", "c"],
    execute = vi.fn(() => 0),
    registry = fakeRegistry(ids),
  ) {
    const blocks = { lay: vi.fn(), clearGone: vi.fn() };
    const flaps = new TentFlapStore();
    const forgetGone = vi.spyOn(flaps, "forgetGone");
    registerTentLoop(
      registry,
      blocks as unknown as CellLayer<never, never>,
      flaps,
      { execute } as unknown as FoldLegacyTents,
    );
    const c = { isValid: true, typeId: "minecraft:cow" };
    game.getEntity.mockImplementation((id: string) =>
      id === "a" ? entity : id === "c" ? c : undefined,
    );
    const tick = defined(game.runInterval.mock.calls[0]?.[0], "loop");
    return { blocks, flaps, forgetGone, tick };
  }

  it("folds once on the first tick before reading entries for the first lay", () => {
    const registry = fakeRegistry(["a"]);
    const all = vi.spyOn(registry, "all");
    const fold = {
      execute: vi.fn(() => {
        registry.all();
        return 0;
      }),
    };
    const blocks = { lay: vi.fn(), clearGone: vi.fn() };
    registerTentLoop(
      registry,
      blocks as unknown as CellLayer<never, never>,
      new TentFlapStore(),
      fold as unknown as FoldLegacyTents,
    );
    expect(all).not.toHaveBeenCalled();
    expect(fold.execute).not.toHaveBeenCalled();
    const entity = tentEntity();
    game.getEntity.mockReturnValue(entity);
    const tick = defined(game.runInterval.mock.calls[0]?.[0], "loop");
    tick();
    tick();
    expect(fold.execute).toHaveBeenCalledTimes(1);
    expect(all).toHaveBeenCalledTimes(3);
    expect(fold.execute.mock.invocationCallOrder[0]).toBeLessThan(
      defined(blocks.lay.mock.invocationCallOrder[0], "first lay"),
    );
  });

  it("keeps initialization, laying, and flaps running after a fold exception and retries at the recheck cadence", () => {
    const execute = vi
      .fn(() => 0)
      .mockImplementationOnce(() => {
        throw new Error("fold failed");
      });
    const entity = tentEntity();
    const { tick, blocks } = run(entity, ["a"], execute);
    expect(() => tick()).not.toThrow();
    expect(blocks.lay).toHaveBeenCalledTimes(1);
    expect(entity.setProperty).toHaveBeenCalledTimes(4);
    for (let i = 1; i < TENT_SPEC.cellRecheckTicks; i++) tick();
    expect(execute).toHaveBeenCalledTimes(1);
    tick();
    expect(execute).toHaveBeenCalledTimes(2);
    for (let i = 0; i < TENT_SPEC.cellRecheckTicks * 2; i++) tick();
    expect(execute).toHaveBeenCalledTimes(2);
    expect(blocks.lay).toHaveBeenCalledTimes(
      TENT_SPEC.cellRecheckTicks * 3 + 1,
    );
  });

  it("never relays deferred legacy entries and keeps their cells live until folding succeeds", () => {
    const registry = fakeRegistry(["a", "legacy"]);
    const entries = registry
      .all()
      .map((entry) =>
        entry.id === "legacy"
          ? { ...entry, layout: TENT_LAYOUT_VERSION - 1 }
          : entry,
      );
    vi.spyOn(registry, "all").mockImplementation(() => entries);
    const execute = vi.fn(() => 1);
    const { tick, blocks } = run(tentEntity(), [], execute, registry);
    const legacy = { ...tentEntity(), id: "legacy" };
    const current = tentEntity();
    game.getEntity.mockImplementation((id: string) =>
      id === "legacy" ? legacy : current,
    );
    for (let i = 0; i <= TENT_SPEC.cellRecheckTicks; i++) tick();
    expect(execute).toHaveBeenCalledTimes(2);
    expect(blocks.lay.mock.calls.every(([id]) => id === "a")).toBe(true);
    expect(blocks.lay).toHaveBeenCalledTimes(TENT_SPEC.cellRecheckTicks + 1);
    expect(legacy.setProperty).not.toHaveBeenCalled();
    expect(blocks.clearGone).toHaveBeenLastCalledWith(new Set(["a", "legacy"]));
  });

  it.each(["entityLoad", "loaded spawn"])(
    "retries pending folds on a tent %s and stops after zero deferred",
    (event) => {
      const execute = vi.fn(() => 1);
      const { tick } = run(tentEntity(), ["a"], execute);
      const load = (typeId: string, cause = "Loaded") => {
        if (event === "entityLoad")
          subscribed(game.load)({ entity: { typeId } });
        else subscribed(game.spawn)({ entity: { typeId }, cause });
      };
      load(TENT_TYPE);
      expect(execute).not.toHaveBeenCalled();
      tick();
      load("minecraft:cow");
      subscribed(game.spawn)({
        entity: { typeId: TENT_TYPE },
        cause: "Spawned",
      });
      expect(execute).toHaveBeenCalledTimes(1);
      load(TENT_TYPE);
      expect(execute).toHaveBeenCalledTimes(2);
      execute.mockReturnValue(0);
      load(TENT_TYPE);
      expect(execute).toHaveBeenCalledTimes(3);
      load(TENT_TYPE);
      for (let i = 0; i <= TENT_SPEC.cellRecheckTicks; i++) tick();
      expect(execute).toHaveBeenCalledTimes(3);
    },
  );

  it("lays registered, loaded tents with the entity as the holder and clears by the registry", () => {
    const a = tentEntity();
    const { blocks, forgetGone, tick } = run(a);
    expect(game.runInterval.mock.calls[0]?.[1]).toBe(1);
    tick();
    expect(blocks.lay).toHaveBeenCalledExactlyOnceWith(
      "a",
      a,
      tentCells(POSE, PITCHED_STATE),
    );
    const live = new Set(["a", "b", "c"]);
    expect(blocks.clearGone).toHaveBeenCalledWith(live);
    expect(forgetGone).toHaveBeenCalledWith(live);
  });

  it("sends every flap on the first tick, then only changes, and lays a restored open flap open", () => {
    const a = tentEntity({ [TENT_FLAP_PROPERTY.front]: 1 });
    const { blocks, tick } = run(a);
    tick();
    expect(a.setProperty.mock.calls).toEqual([
      [TENT_FLAP_PROPERTY.front, 1],
      [TENT_FLAP_PROPERTY.left, 0],
      [TENT_FLAP_PROPERTY.right, 0],
      [TENT_FLAP_PROPERTY.bedroom, 0],
    ]);
    expect(blocks.lay).toHaveBeenLastCalledWith(
      "a",
      a,
      tentCells(POSE, { ...PITCHED_STATE, openFlaps: new Set(["front"]) }),
    );
    a.setProperty.mockClear();
    tick();
    expect(a.setProperty).not.toHaveBeenCalled();
  });

  it("resends every flap after a send that throws, and still lays the cells (ADR 0127)", () => {
    const a = tentEntity();
    const { blocks, tick } = run(a);
    a.setProperty.mockImplementationOnce(() => {
      throw new Error("invalid");
    });
    tick();
    expect(a.setProperty).toHaveBeenCalledTimes(1);
    expect(blocks.lay).toHaveBeenCalledTimes(1);
    a.setProperty.mockClear();
    tick();
    expect(a.setProperty).toHaveBeenCalledTimes(4);
  });

  it("lays the lantern from the entity property on the first tick next to the flaps, and relays only that cell after a flip (ADR 0134)", () => {
    const props: Record<string, unknown> = {
      [TENT_FLAP_PROPERTY.left]: 1,
      [TENT_LANTERN_PROPERTY]: true,
    };
    const { blocks, tick } = run(tentEntity(props), ["a"]);
    tick();
    props[TENT_LANTERN_PROPERTY] = false;
    tick();
    const [first, second] = blocks.lay.mock.calls.map(
      (call) => call[2] as LaidCell<TentBlock>[],
    );
    expect(first).toEqual(
      tentCells(POSE, { openFlaps: new Set(["left"]), lanternOn: true }),
    );
    const { clear, place } = relayCells(
      defined(first, "first lay"),
      defined(second, "second lay"),
      TENT_CELL_CODEC.same,
    );
    expect(clear).toEqual([]);
    expect(place).toEqual([
      { ...lanternCell(POSE), block: { type: "lantern", lit: false } },
    ]);
  });
});

describe("registerTestTentLantern (ADR 0010)", () => {
  const fakeLantern = () => {
    const execute = vi.fn(() => true);
    return { execute, lantern: { execute } as unknown as SwitchLantern };
  };

  it("switches the lantern of the tent whose id the server sent", () => {
    const { execute, lantern } = fakeLantern();
    registerTestTentLantern(lantern);
    expect(game.script.mock.calls[0]?.[1]).toEqual({ namespaces: [NAMESPACE] });
    subscribed(game.script)({
      id: TEST_TENT_LANTERN_EVENT,
      sourceType: "Server",
      message: " -12 ",
    });
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      tentId: "-12",
      tick: 10,
    });
  });

  it("ignores other events, other sources, and a message with no id", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { execute, lantern } = fakeLantern();
    registerTestTentLantern(lantern);
    const handler = subscribed(game.script);
    handler({ id: TEST_TENT_HIT_EVENT, sourceType: "Server", message: "t" });
    handler({
      id: TEST_TENT_LANTERN_EVENT,
      sourceType: "Entity",
      message: "t",
    });
    handler({
      id: TEST_TENT_LANTERN_EVENT,
      sourceType: "Server",
      message: " ",
    });
    expect(execute).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      "[yasu_ride] ignored test tent lantern switch: no entity id",
    );
    warn.mockRestore();
  });
});

describe("registerTentLifecycle (ADR 0125, 0131)", () => {
  const layer = () => ({ lay: vi.fn() });
  const register = (
    registry: ReturnType<typeof fakeRegistry>,
    blocks = layer(),
  ) =>
    registerTentLifecycle(
      registry,
      blocks as unknown as Parameters<typeof registerTentLifecycle>[1],
    );
  const removal = (loaded: boolean | "throws") => ({
    removedEntity: {
      id: "a",
      typeId: TENT_TYPE,
      location: { x: 1, y: 2, z: 3 },
      dimension: {
        getBlock: () => {
          if (loaded === "throws") throw new Error("unloaded");
          return loaded ? {} : undefined;
        },
      },
    },
  });

  it("forgets a tent removed in a loaded chunk, and keeps one that unloads", () => {
    for (const loaded of [true, false, "throws"] as const) {
      vi.clearAllMocks();
      const registry = fakeRegistry(["a"]);
      register(registry);
      subscribed(game.remove)(removal(loaded));
      defined(game.run.mock.calls[0]?.[0], "next tick")();
      expect(registry.remove).toHaveBeenCalledTimes(loaded === true ? 1 : 0);
    }
  });

  it("ignores the removal of other entities", () => {
    register(fakeRegistry(["a"]));
    subscribed(game.remove)({
      removedEntity: { id: "c", typeId: "minecraft:cow" },
    });
    expect(game.run).not.toHaveBeenCalled();
  });

  it("removes a loaded tent entity the registry does not know, clearing its saved cells first", () => {
    const blocks = layer();
    register(fakeRegistry(["a"]), blocks);
    const entity = (id: string, typeId = TENT_TYPE) => ({
      id,
      typeId,
      isValid: true,
      remove: vi.fn(),
    });
    const known = entity("a");
    const orphan = entity("b");
    const cow = entity("c", "minecraft:cow");
    for (const e of [known, orphan, cow]) subscribed(game.load)({ entity: e });
    expect([known, orphan, cow].map((e) => e.remove.mock.calls.length)).toEqual(
      [0, 1, 0],
    );
    expect(blocks.lay).toHaveBeenCalledExactlyOnceWith("b", orphan, []);
    expect(blocks.lay.mock.invocationCallOrder[0]).toBeLessThan(
      defined(orphan.remove.mock.invocationCallOrder[0], "remove"),
    );
    const spawned = entity("d");
    const loaded = entity("e");
    subscribed(game.spawn)({ entity: spawned, cause: "Spawned" });
    subscribed(game.spawn)({ entity: loaded, cause: "Loaded" });
    expect(spawned.remove).not.toHaveBeenCalled();
    expect(loaded.remove).toHaveBeenCalledTimes(1);
  });
});

describe("registerTestTent (ADR 0010, 0131)", () => {
  function setup() {
    const pitch = vi.fn(() => true);
    const take = vi.fn(() => false);
    const registry = {
      all: vi.fn(() => [
        { id: "t", dimensionId: "overworld", pose: POSE, layout: 1 },
      ]),
      add: vi.fn(),
    };
    const fold = { execute: vi.fn() };
    registerTestTent(
      { execute: pitch } as unknown as PitchTent,
      { execute: take } as unknown as TakeDownTent,
      registry as unknown as DynamicPropertyTentRegistry,
      fold as unknown as FoldLegacyTents,
    );
    return { pitch, take, registry, fold, handler: subscribed(game.script) };
  }

  it("rewrites only a known tent to layout 0 and invokes the load-time fold from a server hook", () => {
    const { registry, fold, handler } = setup();
    handler({
      id: TEST_TENT_FOLD_LEGACY_EVENT,
      sourceType: "Entity",
      message: "t",
    });
    handler({
      id: TEST_TENT_FOLD_LEGACY_EVENT,
      sourceType: "Server",
      message: "unknown",
    });
    handler({
      id: TEST_TENT_FOLD_LEGACY_EVENT,
      sourceType: "Server",
      message: " ",
    });
    expect(registry.add).not.toHaveBeenCalled();
    expect(fold.execute).not.toHaveBeenCalled();
    handler({
      id: TEST_TENT_FOLD_LEGACY_EVENT,
      sourceType: "Server",
      message: " t ",
    });
    expect(registry.add).toHaveBeenCalledExactlyOnceWith({
      id: "t",
      dimensionId: "overworld",
      pose: POSE,
      layout: 0,
    });
    expect(fold.execute).toHaveBeenCalledTimes(1);
    expect(registry.add.mock.invocationCallOrder[0]).toBeLessThan(
      defined(fold.execute.mock.invocationCallOrder[0], "fold"),
    );
  });

  it("listens only in the add-on's namespace", () => {
    setup();
    expect(game.script.mock.calls[0]?.[1]).toEqual({ namespaces: [NAMESPACE] });
  });

  it("pitches in the overworld and hits by entity id, from the server only", () => {
    const { pitch, take, handler } = setup();
    handler({
      id: TEST_TENT_PITCH_EVENT,
      sourceType: "Entity",
      message: "110 -61 46 0",
    });
    handler({ id: TEST_TENT_HIT_EVENT, sourceType: "Entity", message: "t" });
    expect(pitch).not.toHaveBeenCalled();
    expect(take).not.toHaveBeenCalled();
    handler({
      id: TEST_TENT_PITCH_EVENT,
      sourceType: "Server",
      message: " 110 -61 46 0 ",
    });
    expect(pitch).toHaveBeenCalledWith({
      dimensionId: "minecraft:overworld",
      clicked: { x: 110, y: -61, z: 46 },
      yaw: 0,
      slot: 0,
    });
    handler({ id: TEST_TENT_HIT_EVENT, sourceType: "Server", message: "t" });
    expect(take).toHaveBeenCalledWith({ tentId: "t", tick: 10 });
  });

  it("warns about and ignores a malformed message", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { pitch, take, handler } = setup();
    for (const message of ["", "1 2 3", "1 2 3 4 5", "1 x 3 0", "1.5 2 3 0"])
      handler({ id: TEST_TENT_PITCH_EVENT, sourceType: "Server", message });
    handler({ id: TEST_TENT_HIT_EVENT, sourceType: "Server", message: " " });
    expect(pitch).not.toHaveBeenCalled();
    expect(take).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(6);
    warn.mockRestore();
  });

  it("ignores another event id in the namespace", () => {
    const { pitch, take, handler } = setup();
    handler({
      id: `${NAMESPACE}:test_other`,
      sourceType: "Server",
      message: "110 -61 46 0",
    });
    expect(pitch).not.toHaveBeenCalled();
    expect(take).not.toHaveBeenCalled();
  });
});
