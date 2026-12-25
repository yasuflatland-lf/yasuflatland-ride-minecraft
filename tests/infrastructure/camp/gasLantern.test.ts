import type {
  EntityHitEntityAfterEvent,
  ScriptEventCommandMessageAfterEvent,
} from "@minecraft/server";
import { Player as EnginePlayer } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { HitGasLantern } from "../../../src/application/camp/hitGasLantern";
import { CAMP_TABLE_HOST_TYPE } from "../../../src/application/camp/hostedKind";
import { PlaceGasLantern } from "../../../src/application/camp/placeGasLantern";
import { PlaceItemOnTop } from "../../../src/application/camp/placeItemOnTop";
import { SwitchGasLantern } from "../../../src/application/camp/switchGasLantern";
import { asGasLanternId } from "../../../src/domain/camp/gasLantern";
import { CAMP_TABLE_TOP } from "../../../src/domain/camp/spec";
import { asDimensionId } from "../../../src/domain/shared/ids";
import type { BedrockGasLanternWorld } from "../../../src/infrastructure/camp/bedrock/bedrockGasLanternWorld";
import { registerGasLantern } from "../../../src/infrastructure/camp/bedrock/handlers/gasLantern";
import { GAS_LANTERN_ON_TOP } from "../../../src/infrastructure/camp/bedrock/topHosts";
import {
  CAMP_TABLE_TYPE,
  GAS_LANTERN_ITEM,
  GAS_LANTERN_TYPE,
} from "../../../src/infrastructure/camp/identifiers";
import { registerTestGasLantern } from "../../../src/infrastructure/camp/testHooks/gasLantern";
import {
  TEST_GAS_LANTERN_EVENT,
  TEST_GAS_LANTERN_HIT_EVENT,
  TEST_GAS_LANTERN_ON_TABLE_EVENT,
} from "../../../src/infrastructure/camp/testHooks/identifiers";
import { HEADLIGHT_SWITCH_TYPE } from "../../../src/infrastructure/shared/identifiers";
import {
  freeOfCharge,
  TEST_PLACER,
} from "../../../src/infrastructure/shared/testHooks/freePayment";
import { campTopHosts } from "../../support/campTopHosts";
import { defined } from "../../support/defined";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const onPlayerInteractWithEntity = events.signal(
  "world.beforeEvents.playerInteractWithEntity",
).subscribe;
const onEntityHitEntity = events.signal(
  "world.afterEvents.entityHitEntity",
).subscribe;
const onScriptEventReceive = events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const { system } = fakeBedrock;

const LanternPlayer = EnginePlayer as unknown as new () => {
  id: string;
  held?: string;
  isValid: boolean;
  selectedSlotIndex: number;
};
const game = {
  entity: { isValid: true, id: "lantern", typeId: "yasu_ride:gas_lantern" },
};
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    Player: class {
      id = "player";
      isValid = true;
      selectedSlotIndex = 0;
      held: string | undefined;
      getComponent() {
        return {
          container: {
            getItem: () => (this.held ? { typeId: this.held } : undefined),
          },
        };
      }
    },
  }),
);
beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.world.getEntity.mockImplementation((id: string) =>
    id === "table"
      ? { id, typeId: CAMP_TABLE_TYPE, isValid: true }
      : id === game.entity.id
        ? game.entity
        : undefined,
  );
  vi.clearAllMocks();
  fakeBedrock.tick = 42;
});

function fixture() {
  const world = {
    isAir: () => true,
    isOwnBlock: () => false,
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    isCreative: () => false,
    consumeItem: () => true,
    hasGasLanternNear: () => false,
    refund: vi.fn(),
    spawnGasLantern: vi.fn(() => asGasLanternId("lantern")),
    isLit: () => false,
    setLit: vi.fn(),
    relayLight: vi.fn(),
    clearLight: vi.fn(),
    relayLoaded: vi.fn(),
    itemReturnOf: vi.fn((item: string) => ({
      item,
      dimension: asDimensionId("overworld"),
      at: { x: 0, y: 0, z: 0 },
    })),
    returnItem: vi.fn(),
    removeGasLantern: vi.fn(),
    showHitsLeft: vi.fn(),
    topHost: () => ({
      dimension: asDimensionId("overworld"),
      at: { x: 4, y: 60, z: 5 },
      yaw: 0,
    }),
    itemsOnTop: () => [],
    spawnHosted: vi.fn(() => asGasLanternId("lantern")),
    loadedGasLanterns: () => [],
    host: () => "",
    isHostAreaLoaded: () => true,
    hostExists: () => true,
  };
  const actions = {
    place: new PlaceGasLantern(world),
    onTop: new PlaceItemOnTop(world, GAS_LANTERN_ON_TOP),
    switchLantern: new SwitchGasLantern(world),
    hit: new HitGasLantern(world),
  };
  const topHosts = campTopHosts();
  registerGasLantern(
    actions,
    world as unknown as BedrockGasLanternWorld,
    topHosts,
  );
  registerTestGasLantern(
    actions,
    topHosts,
    new PlaceItemOnTop(freeOfCharge(world), GAS_LANTERN_ON_TOP),
  );
  return world;
}

it.each([undefined, "minecraft:stone"])(
  "cancels a lantern press holding %s and switches on the next tick",
  (held) => {
    const world = fixture();
    const press = defined(
      onPlayerInteractWithEntity.mock.calls[1]?.[0],
      "lantern press",
    );
    const event = {
      cancel: false,
      target: game.entity,
      itemStack: held ? { typeId: held } : undefined,
    };
    press(event);
    expect(event.cancel).toBe(true);
    expect(world.setLit).not.toHaveBeenCalled();
    expect(system.run).toHaveBeenCalledOnce();
    fakeBedrock.tick++;
    defined(system.run.mock.calls[0]?.[0], "next tick")();
    expect(world.setLit).toHaveBeenCalledExactlyOnceWith("lantern", true);
    expect(world.relayLight).toHaveBeenCalledExactlyOnceWith("lantern", true);
    expect(world.showHitsLeft).not.toHaveBeenCalled();
  },
);

it("leaves light-tool presses to the router and ignores other entities", () => {
  const world = fixture();
  const press = defined(
    onPlayerInteractWithEntity.mock.calls[1]?.[0],
    "lantern press",
  );
  for (const [typeId, held] of [
    [GAS_LANTERN_TYPE, HEADLIGHT_SWITCH_TYPE],
    [CAMP_TABLE_TYPE, undefined],
    ["minecraft:cow", "minecraft:stone"],
  ]) {
    const event = {
      cancel: false,
      target: { id: "target", typeId },
      itemStack: held ? { typeId: held } : undefined,
    };
    press(event);
    expect(event.cancel).toBe(false);
  }
  expect(system.run).not.toHaveBeenCalled();
  expect(world.setLit).not.toHaveBeenCalled();
});

it("switches on tool hits without hints or progress toward taking back a lantern", () => {
  const world = fixture();
  const hit = defined(onEntityHitEntity.mock.calls[0]?.[0], "hit handler");
  const player = new LanternPlayer();
  const strike = (typeId = GAS_LANTERN_TYPE, attacker: unknown = player) =>
    hit({
      damagingEntity: attacker,
      hitEntity: { isValid: true, id: "lantern", typeId },
    } as EntityHitEntityAfterEvent);
  for (const held of [
    HEADLIGHT_SWITCH_TYPE,
    undefined,
    HEADLIGHT_SWITCH_TYPE,
    "minecraft:stick",
  ]) {
    player.held = held;
    strike();
    fakeBedrock.tick++;
  }
  strike("yasu_ride:fire_pit");
  strike(GAS_LANTERN_TYPE, {});
  expect(world.setLit).toHaveBeenCalledExactlyOnceWith("lantern", true);
  expect(world.relayLight).toHaveBeenCalledExactlyOnceWith("lantern", true);
  expect(world.returnItem).not.toHaveBeenCalled();
  expect(world.showHitsLeft.mock.calls).toEqual([
    ["player", 2],
    ["player", 1],
  ]);
  strike();
  expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith("lantern");
  expect(world.returnItem).toHaveBeenCalledOnce();
  expect(world.removeGasLantern).toHaveBeenCalledExactlyOnceWith("lantern");
});

it("accepts the take-back test hook only from the server for a Gas Lantern", () => {
  const world = fixture();
  const script = defined(
    onScriptEventReceive.mock.calls[0]?.[0],
    "script handler",
  );
  const send = (
    sourceType: string,
    message = "lantern",
    id = TEST_GAS_LANTERN_HIT_EVENT,
  ) =>
    script({ sourceType, message, id } as ScriptEventCommandMessageAfterEvent);
  send("Entity");
  send("Server", "missing");
  send("Server", "lantern", "yasu_ride:test_fire_pit_hit");
  send("Server");
  send("Server");
  expect(world.returnItem).not.toHaveBeenCalled();
  send("Server");
  expect(world.showHitsLeft).not.toHaveBeenCalled();
  expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith("lantern");
  expect(world.returnItem).toHaveBeenCalledOnce();
  expect(world.removeGasLantern).toHaveBeenCalledExactlyOnceWith("lantern");
});

it("shares the hit and server switch cooldown, rejects non-server switches, and schedules relaying", () => {
  const world = fixture();
  const script = defined(
    onScriptEventReceive.mock.calls[0]?.[0],
    "script handler",
  );
  script({
    sourceType: "Entity",
    message: "lantern",
    id: TEST_GAS_LANTERN_EVENT,
  } as ScriptEventCommandMessageAfterEvent);
  expect(world.setLit).not.toHaveBeenCalled();
  script({
    sourceType: "Server",
    message: "lantern",
    id: TEST_GAS_LANTERN_EVENT,
  } as ScriptEventCommandMessageAfterEvent);
  const player = new LanternPlayer();
  player.held = HEADLIGHT_SWITCH_TYPE;
  defined(
    onEntityHitEntity.mock.calls[0]?.[0],
    "hit handler",
  )({
    damagingEntity: player,
    hitEntity: game.entity,
  } as unknown as EntityHitEntityAfterEvent);
  expect(world.setLit).toHaveBeenCalledExactlyOnceWith("lantern", true);
  expect(world.showHitsLeft).not.toHaveBeenCalled();
  expect(system.runInterval).toHaveBeenCalledWith(expect.any(Function), 20);
  const callback = system.runInterval.mock.calls[0]?.[0] as () => void;
  callback();
  expect(world.relayLoaded).toHaveBeenCalledOnce();
});

function tableHandlers() {
  const placeOnTop = vi.fn<PlaceItemOnTop["execute"]>();
  const actions = {
    onTop: { execute: placeOnTop },
  } as unknown as Parameters<typeof registerGasLantern>[0];
  const topHosts = campTopHosts();
  const placeHostedOnTop = registerGasLantern(
    actions,
    { relayLoaded: vi.fn() } as unknown as BedrockGasLanternWorld,
    topHosts,
  );
  registerTestGasLantern(actions, topHosts, actions.onTop);
  const interact = defined(
    onPlayerInteractWithEntity.mock.calls[0]?.[0],
    "interact",
  );
  const script = defined(
    onScriptEventReceive.mock.calls[0]?.[0],
    "script handler",
  );
  const flush = () => {
    for (const [callback] of system.run.mock.calls) callback();
    system.run.mockClear();
  };
  return { placeOnTop, placeHostedOnTop, interact, script, flush };
}

function tableEvent(held: string | undefined, typeId = CAMP_TABLE_TYPE) {
  return {
    cancel: false,
    target: {
      id: "table",
      typeId,
      location: { x: 4, y: 60, z: 5 },
      getRotation: () => ({ y: 0 }),
    },
    itemStack: held ? { typeId: held } : undefined,
    player: {
      id: "p",
      isValid: true,
      selectedSlotIndex: 2,
      getHeadLocation: () => ({ x: 4 + 6 / 16, y: 62, z: 5 }),
      getViewDirection: () => ({ x: 0, y: -1, z: 0 }),
      onScreenDisplay: { setActionBar: vi.fn() },
    },
  };
}

it("cancels a lantern used on a table, dedupes in a tick, and places at the aim", () => {
  const { placeOnTop, interact, flush } = tableHandlers();
  placeOnTop.mockReturnValue("full");
  const event = tableEvent(GAS_LANTERN_ITEM);
  interact(event);
  interact(event);
  expect(event.cancel).toBe(true);
  expect(placeOnTop).not.toHaveBeenCalled();
  flush();
  expect(placeOnTop).toHaveBeenCalledOnce();
  const [surface, command] = defined(placeOnTop.mock.calls[0], "placement");
  expect(surface).toBe(CAMP_TABLE_TOP);
  expect(command).toMatchObject({
    player: "p",
    hostType: CAMP_TABLE_HOST_TYPE,
    host: "table",
    slot: 2,
  });
  expect(command.aim?.x).toBeCloseTo(6);
  expect(command.aim?.z).toBeCloseTo(0);
  expect(event.player.onScreenDisplay.setActionBar).toHaveBeenCalledWith({
    translate: "yasu_ride.hint.camp_table_full",
  });
});

it("leaves other items, empty hands, and other entities alone", () => {
  const { placeOnTop, interact, flush } = tableHandlers();
  for (const event of [
    tableEvent(undefined),
    tableEvent("minecraft:stick"),
    tableEvent(GAS_LANTERN_ITEM, "yasu_ride:fire_pit"),
  ]) {
    interact(event);
    expect(event.cancel).toBe(false);
  }
  flush();
  expect(placeOnTop).not.toHaveBeenCalled();
});

it("accepts only server table test requests with a local point", () => {
  const { placeOnTop, script } = tableHandlers();
  const send = (message: string, sourceType = "Server") =>
    script({
      id: TEST_GAS_LANTERN_ON_TABLE_EVENT,
      message,
      sourceType,
    } as ScriptEventCommandMessageAfterEvent);
  for (const message of ["table", "table 0", "table 1 2 3", "table 1e2 0"])
    send(message);
  send("table 1 2", "Entity");
  send("missing 1 2");
  send("lantern 1 2");
  expect(placeOnTop).not.toHaveBeenCalled();
  send(" table  -3.25 4 ");
  expect(placeOnTop).toHaveBeenCalledExactlyOnceWith(CAMP_TABLE_TOP, {
    hostType: CAMP_TABLE_HOST_TYPE,
    host: "table",
    player: TEST_PLACER,
    slot: 0,
    aim: { x: -3.25, z: 4 },
  });
});

it("places the held lantern on a given host once per tick and declines other items", () => {
  const { placeOnTop, placeHostedOnTop, flush } = tableHandlers();
  placeOnTop.mockReturnValue("full");
  const { target, player } = tableEvent(GAS_LANTERN_ITEM);
  const holder = Object.assign(new LanternPlayer(), {
    ...player,
    id: "p",
    held: GAS_LANTERN_ITEM,
  });
  const host = target as unknown as Parameters<typeof placeHostedOnTop>[1];
  const asPlayer = holder as unknown as Parameters<typeof placeHostedOnTop>[0];
  expect(placeHostedOnTop(asPlayer, host)).toBe(true);
  expect(placeHostedOnTop(asPlayer, host)).toBe(true);
  flush();
  expect(placeOnTop).toHaveBeenCalledOnce();
  holder.held = "minecraft:stick";
  fakeBedrock.tick++;
  expect(placeHostedOnTop(asPlayer, host)).toBe(false);
  holder.held = "";
  expect(placeHostedOnTop(asPlayer, host)).toBe(false);
  flush();
  expect(placeOnTop).toHaveBeenCalledOnce();
});
