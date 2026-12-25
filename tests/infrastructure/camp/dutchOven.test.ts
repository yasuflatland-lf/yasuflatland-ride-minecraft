import { beforeEach, expect, expectTypeOf, it, vi } from "vitest";
import { CAMP_TABLE_HOST_TYPE } from "../../../src/application/camp/hostedKind";
import { PlaceDutchOvenOnFirePit } from "../../../src/application/camp/placeDutchOvenOnFirePit";
import type { PlaceItemOnTop } from "../../../src/application/camp/placeItemOnTop";
import type { HostedItemsGuard } from "../../../src/application/shared/hostedItemsGuard";
import { asDutchOvenId } from "../../../src/domain/camp/dutchOven";
import { asFirePitId } from "../../../src/domain/camp/firePit";
import {
  CAMP_TABLE_TOP,
  DUTCH_OVEN_FOOTPRINT_PX,
  DUTCH_OVEN_SPEC,
} from "../../../src/domain/camp/spec";
import type { SoundId } from "../../../src/domain/shared/soundId";
import { BedrockDutchOvenWorld } from "../../../src/infrastructure/camp/bedrock/bedrockDutchOvenWorld";
import { BedrockFirePitWorld } from "../../../src/infrastructure/camp/bedrock/bedrockFirePitWorld";
import { FirePitCover } from "../../../src/infrastructure/camp/bedrock/firePitCovered";
import { registerDutchOven } from "../../../src/infrastructure/camp/bedrock/handlers/dutchOven";
import { registerFirePit } from "../../../src/infrastructure/camp/bedrock/handlers/firePit";
import {
  CAMP_TABLE_TYPE,
  DUTCH_OVEN_GROUND_EVENT,
  DUTCH_OVEN_HOST_PROPERTY,
  DUTCH_OVEN_HOSTED_EVENT,
  DUTCH_OVEN_ITEM,
  DUTCH_OVEN_SIMMERING_PROPERTY,
  DUTCH_OVEN_TYPE,
  FIRE_PIT_COVERED_PROPERTY,
  FIRE_PIT_TYPE,
} from "../../../src/infrastructure/camp/identifiers";
import { registerTestDutchOven } from "../../../src/infrastructure/camp/testHooks/dutchOven";
import { registerTestFirePit } from "../../../src/infrastructure/camp/testHooks/firePit";
import {
  TEST_DUTCH_OVEN_HIT_EVENT,
  TEST_DUTCH_OVEN_HOST_EVENT,
  TEST_DUTCH_OVEN_ON_PIT_EVENT,
  TEST_DUTCH_OVEN_ON_TABLE_EVENT,
  TEST_DUTCH_OVEN_SIMMER_EVENT,
  TEST_FIRE_PIT_EVENT,
} from "../../../src/infrastructure/camp/testHooks/identifiers";
import {
  freeOfCharge,
  TEST_PLACER,
} from "../../../src/infrastructure/shared/testHooks/freePayment";
import { campTopHosts } from "../../support/campTopHosts";
import { defined } from "../../support/defined";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const onPlayerInteractWithEntity = fakeBedrock.events.signal(
  "world.beforeEvents.playerInteractWithEntity",
).subscribe;
const onScriptEventReceive = fakeBedrock.events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const { system } = fakeBedrock;

const game = { block: vi.fn() };
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);

beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
  fakeBedrock.tick = 10;
});

function handlers() {
  const placeOnFirePit = vi.fn();
  const placeOnTop = vi.fn<PlaceItemOnTop["execute"]>();
  const uncoverEmptyFirePits = vi.fn();
  const checkHostedItems = vi.fn();
  const toggle = vi.fn();
  const toggleLid = vi.fn();
  const hit = vi.fn();
  const actions = {
    hit: { execute: hit },
    toggleLid: { execute: toggleLid },
    onFirePit: { execute: placeOnFirePit },
    onTop: { execute: placeOnTop },
    uncover: { execute: uncoverEmptyFirePits },
  } as unknown as Parameters<typeof registerDutchOven>[0];
  const topHosts = campTopHosts();
  registerDutchOven(
    actions,
    { check: checkHostedItems } as unknown as HostedItemsGuard,
    topHosts,
  );
  registerTestDutchOven(actions, topHosts, actions);
  registerFirePit({ toggle: { execute: toggle } } as unknown as Parameters<
    typeof registerFirePit
  >[0]);
  const press = (held: string | undefined = DUTCH_OVEN_ITEM) => {
    const event = {
      cancel: false,
      target: { id: "pit", typeId: FIRE_PIT_TYPE },
      itemStack: held ? { typeId: held } : undefined,
      player: { id: "p", selectedSlotIndex: 3 },
    };
    for (const [handler] of onPlayerInteractWithEntity.mock.calls)
      handler(event);
    return event;
  };
  const flush = () => {
    for (const [callback] of system.run.mock.calls) callback();
    system.run.mockClear();
  };
  return {
    placeOnFirePit,
    placeOnTop,
    uncoverEmptyFirePits,
    checkHostedItems,
    toggle,
    toggleLid,
    hit,
    press,
    flush,
  };
}

it("oven interactions win over pit interactions and dedupe before deferred placement", () => {
  const { press, flush, placeOnFirePit, toggle } = handlers();
  expect(press().cancel).toBe(true);
  press();
  expect(placeOnFirePit).not.toHaveBeenCalled();
  expect(system.run).toHaveBeenCalledTimes(1);
  flush();
  expect(placeOnFirePit).toHaveBeenCalledExactlyOnceWith({
    player: "p",
    pit: "pit",
    slot: 3,
  });
  expect(toggle).not.toHaveBeenCalled();
  fakeBedrock.tick++;
  press();
  flush();
  expect(placeOnFirePit).toHaveBeenCalledTimes(2);
});

it("keeps fire pit interactions for every other held item and empty hands", () => {
  const { press, flush, placeOnFirePit, toggle } = handlers();
  for (const [held, holdsIgniter] of [
    ["minecraft:flint_and_steel", true],
    ["minecraft:fire_charge", false],
    ["", false],
  ] as const) {
    fakeBedrock.tick++;
    press(held);
    flush();
    expect(toggle).toHaveBeenLastCalledWith("pit", "p", holdsIgniter, 3);
  }
  expect(toggle).toHaveBeenCalledTimes(3);
  expect(placeOnFirePit).not.toHaveBeenCalled();
});

it("simulates a flint and steel press without a player in the fire pit hook", () => {
  const toggle = vi.fn();
  registerTestFirePit({ toggle: { execute: toggle } } as unknown as Parameters<
    typeof registerFirePit
  >[0]);
  fakeBedrock.world.getEntity.mockReturnValue({
    id: "pit",
    typeId: FIRE_PIT_TYPE,
  });
  const handler = defined(
    onScriptEventReceive.mock.calls[0],
    "fire pit script handler",
  )[0];
  handler({ sourceType: "Server", id: TEST_FIRE_PIT_EVENT, message: "pit" });
  expect(toggle).toHaveBeenCalledExactlyOnceWith("pit", undefined, true, 0);
});

it("schedules host checks at the spec interval and exposes server-only test placement", () => {
  const { uncoverEmptyFirePits, checkHostedItems, placeOnFirePit } = handlers();
  const check = system.runInterval.mock.calls.find(
    (call) => call[1] === DUTCH_OVEN_SPEC.hostCheckTicks,
  );
  defined(check, "host interval")[0]();
  expect(checkHostedItems).toHaveBeenCalledOnce();
  expect(uncoverEmptyFirePits).toHaveBeenCalledOnce();
  const script = defined(
    onScriptEventReceive.mock.calls[0],
    "oven script handler",
  )[0];
  script({
    id: TEST_DUTCH_OVEN_ON_PIT_EVENT,
    message: "pit",
    sourceType: "Entity",
  });
  expect(placeOnFirePit).not.toHaveBeenCalled();
  script({
    id: TEST_DUTCH_OVEN_ON_PIT_EVENT,
    message: "pit",
    sourceType: "Server",
  });
  expect(placeOnFirePit).toHaveBeenCalledWith({
    player: TEST_PLACER,
    pit: "pit",
    slot: 0,
  });
});

it("emits bubbles and steam only for simmering ovens", () => {
  handlers();
  const spawnParticle = vi.fn();
  fakeBedrock.world.getDimension.mockReturnValue({
    getEntities: () => [
      { location: { x: 1, y: 2, z: 3 }, getProperty: () => true },
      { getProperty: () => false },
    ],
    spawnParticle,
  });
  defined(system.runInterval.mock.calls[1], "steam interval")[0]();
  expect(spawnParticle).toHaveBeenCalledTimes(6);
  expect(spawnParticle).toHaveBeenCalledWith("minecraft:basic_smoke_particle", {
    x: 1,
    y: 2.35,
    z: 3,
  });
  expect(spawnParticle).toHaveBeenCalledWith(
    "minecraft:basic_bubble_particle",
    { x: expect.any(Number), y: 2.22, z: expect.any(Number) },
  );
});

it("shares the covered property and returns the host's actual position and yaw", () => {
  const firePitCover = new FirePitCover(() => fakeBedrock.tick);
  const pit = {
    isValid: true,
    typeId: FIRE_PIT_TYPE,
    dimension: { id: "overworld" },
    location: { x: 1, y: 2, z: 3 },
    getRotation: () => ({ y: -45 }),
    getProperty: () => false,
    setProperty: vi.fn(),
  };
  fakeBedrock.world.getEntity.mockReturnValue(pit);
  const ovens = new BedrockDutchOvenWorld({
    firePitCover,
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    topHosts: campTopHosts(),
  });
  const pits = new BedrockFirePitWorld({
    firePitCover,
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
  });
  const id = asFirePitId("pit");
  expect(ovens.firePit(id)).toEqual({
    dimension: "overworld",
    at: pit.location,
    yaw: -45,
  });
  ovens.setCovered(id, true);
  expect(pit.setProperty).toHaveBeenCalledWith(FIRE_PIT_COVERED_PROPERTY, true);
  expect(pits.isCovered(id)).toBe(true);
  ovens.setCovered(id, false);
  expect(pits.isCovered(id)).toBe(false);
});

it("switches physics with the host and defers cleanup in unloaded blocks", () => {
  const entity = {
    isValid: true,
    typeId: DUTCH_OVEN_TYPE,
    location: { x: 1, y: 2, z: 3 },
    dimension: { getBlock: game.block },
    setDynamicProperty: vi.fn(),
    setProperty: vi.fn(),
    triggerEvent: vi.fn(),
    clearVelocity: vi.fn(),
    getDynamicProperty: () => "fire_pit:pit:0",
  };
  fakeBedrock.world.getEntity.mockReturnValue(entity);
  const ovens = new BedrockDutchOvenWorld({
    firePitCover: new FirePitCover(() => fakeBedrock.tick),
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    topHosts: campTopHosts(),
  });
  const id = asDutchOvenId("oven");
  ovens.setHost(id, "fire_pit:pit:0", true);
  expect(entity.setDynamicProperty).toHaveBeenCalledWith(
    DUTCH_OVEN_HOST_PROPERTY,
    "fire_pit:pit:0",
  );
  expect(entity.setProperty).toHaveBeenCalledWith(
    DUTCH_OVEN_SIMMERING_PROPERTY,
    true,
  );
  expect(entity.triggerEvent).toHaveBeenCalledWith(DUTCH_OVEN_HOSTED_EVENT);
  ovens.setHost(id, "", false);
  expect(entity.triggerEvent).toHaveBeenCalledWith(DUTCH_OVEN_GROUND_EVENT);
  expect(ovens.host(id)).toBe("fire_pit:pit:0");
  game.block.mockReturnValue({});
  expect(ovens.isHostAreaLoaded(id)).toBe(true);
  game.block.mockReturnValue(undefined);
  expect(ovens.isHostAreaLoaded(id)).toBe(false);
  // A table in a neighbouring unloaded chunk must not read as missing.
  game.block.mockImplementation((at: { x: number }) =>
    at.x > entity.location.x ? undefined : {},
  );
  expect(ovens.isHostAreaLoaded(id)).toBe(false);
  game.block.mockImplementation(() => {
    throw new Error("unloaded");
  });
  expect(ovens.isHostAreaLoaded(id)).toBe(false);
});

it("cancels oven-on-table Sit, converts the ray to local pixels, and dedupes", () => {
  const { placeOnTop, flush } = handlers();
  const interact = defined(
    onPlayerInteractWithEntity.mock.calls[0],
    "oven interaction",
  )[0];
  const event = {
    cancel: false,
    target: {
      id: "table",
      typeId: CAMP_TABLE_TYPE,
      location: { x: 4, y: 60, z: 5 },
      getRotation: () => ({ y: 90 }),
    },
    itemStack: { typeId: DUTCH_OVEN_ITEM },
    player: {
      id: "p",
      selectedSlotIndex: 2,
      getHeadLocation: () => ({ x: 4, y: 62, z: 5 + 7.5 / 16 }),
      getViewDirection: () => ({ x: 0, y: -1, z: 0 }),
    },
  };
  interact(event);
  interact(event);
  expect(event.cancel).toBe(true);
  expect(placeOnTop).not.toHaveBeenCalled();
  flush();
  expect(placeOnTop).toHaveBeenCalledOnce();
  const [surface, command] = defined(
    placeOnTop.mock.calls[0],
    "table placement",
  );
  expect(surface).toBe(CAMP_TABLE_TOP);
  expect(command).toMatchObject({
    player: "p",
    hostType: CAMP_TABLE_HOST_TYPE,
    host: "table",
    slot: 2,
  });
  expect(command.aim?.x).toBeCloseTo(7.5);
  expect(command.aim?.z).toBeCloseTo(0);
  fakeBedrock.tick++;
  event.player.getViewDirection = () => ({ x: 0, y: 1, z: 0 });
  interact(event);
  flush();
  expect(placeOnTop).toHaveBeenLastCalledWith(CAMP_TABLE_TOP, {
    player: "p",
    hostType: CAMP_TABLE_HOST_TYPE,
    host: "table",
    slot: 2,
    aim: undefined,
  });
});
it("shows the hint for each table top refusal and nothing otherwise", () => {
  const { placeOnTop, flush } = handlers();
  const interact = defined(
    onPlayerInteractWithEntity.mock.calls[0],
    "oven interaction",
  )[0];
  for (const [outcome, hint] of [
    ["full", "yasu_ride.hint.camp_table_full"],
    ["overlap", "yasu_ride.hint.camp_table_overlap"],
    ["tooBig", "yasu_ride.hint.camp_table_too_big"],
    ["refused", undefined],
    ["placed", undefined],
  ] as const) {
    fakeBedrock.tick++;
    placeOnTop.mockReturnValue(outcome);
    const setActionBar = vi.fn();
    interact({
      cancel: false,
      target: {
        id: "table",
        typeId: CAMP_TABLE_TYPE,
        location: { x: 4, y: 60, z: 5 },
        getRotation: () => ({ y: 0 }),
      },
      itemStack: { typeId: DUTCH_OVEN_ITEM },
      player: {
        id: "p",
        isValid: true,
        selectedSlotIndex: 0,
        getHeadLocation: () => ({ x: 4, y: 62, z: 5 }),
        getViewDirection: () => ({ x: 0, y: -1, z: 0 }),
        onScreenDisplay: { setActionBar },
      },
    });
    flush();
    if (hint)
      expect(setActionBar).toHaveBeenCalledExactlyOnceWith({ translate: hint });
    else expect(setActionBar).not.toHaveBeenCalled();
  }
});
it("leaves table Sit alone for other items and empty hands", () => {
  const { placeOnTop, flush } = handlers();
  const interact = defined(
    onPlayerInteractWithEntity.mock.calls[0],
    "oven interaction",
  )[0];
  for (const itemStack of [undefined, { typeId: "minecraft:stick" }]) {
    const event = {
      cancel: false,
      target: { typeId: CAMP_TABLE_TYPE },
      itemStack,
    };
    interact(event);
    expect(event.cancel).toBe(false);
  }
  flush();
  expect(placeOnTop).not.toHaveBeenCalled();
});
it("accepts only server table test requests with one valid spot or a local point", () => {
  const { placeOnTop } = handlers();
  const script = defined(onScriptEventReceive.mock.calls[0], "oven script")[0];
  for (const message of [
    "table",
    "table -1",
    "table 2",
    "table 0 extra",
    "table NaN",
    "table 1 2 3",
    "table 1e2 0",
    "table Infinity 0",
    "table 1.",
  ])
    script({
      id: TEST_DUTCH_OVEN_ON_TABLE_EVENT,
      message,
      sourceType: "Server",
    });
  script({
    id: TEST_DUTCH_OVEN_ON_TABLE_EVENT,
    message: "table 0",
    sourceType: "Entity",
  });
  expect(placeOnTop).not.toHaveBeenCalled();
  fakeBedrock.world.getEntity.mockReturnValue({
    typeId: CAMP_TABLE_TYPE,
    isValid: true,
  });
  for (const message of ["table 0", "table 1", " table  -3.25 4 "])
    script({
      id: TEST_DUTCH_OVEN_ON_TABLE_EVENT,
      message,
      sourceType: "Server",
    });
  expect(placeOnTop.mock.calls).toEqual(
    [
      { x: -7.5, z: 0 },
      { x: 7.5, z: 0 },
      { x: -3.25, z: 4 },
    ].map((aim) => [
      CAMP_TABLE_TOP,
      {
        hostType: CAMP_TABLE_HOST_TYPE,
        host: "table",
        player: TEST_PLACER,
        slot: 0,
        aim,
      },
    ]),
  );
});
it("writes a host marker only for server requests naming an oven", () => {
  handlers();
  const script = defined(onScriptEventReceive.mock.calls[0], "oven script")[0];
  const oven = {
    typeId: DUTCH_OVEN_TYPE,
    setDynamicProperty: vi.fn(),
    setProperty: vi.fn(),
    triggerEvent: vi.fn(),
    clearVelocity: vi.fn(),
  };
  fakeBedrock.world.getEntity.mockImplementation((id: string) =>
    id === "oven" ? oven : { ...oven, typeId: CAMP_TABLE_TYPE },
  );
  for (const [message, sourceType] of [
    ["oven camp_table:t:0", "Entity"],
    ["oven", "Server"],
    ["oven camp_table:t:0 extra", "Server"],
    ["table camp_table:t:0", "Server"],
  ])
    script({ id: TEST_DUTCH_OVEN_HOST_EVENT, message, sourceType });
  expect(oven.setDynamicProperty).not.toHaveBeenCalled();
  script({
    id: TEST_DUTCH_OVEN_HOST_EVENT,
    message: "oven camp_table:t:0",
    sourceType: "Server",
  });
  expect(oven.setDynamicProperty).toHaveBeenCalledExactlyOnceWith(
    DUTCH_OVEN_HOST_PROPERTY,
    "camp_table:t:0",
  );
  expect(oven.setProperty).toHaveBeenCalledWith(
    DUTCH_OVEN_SIMMERING_PROPERTY,
    false,
  );
  expect(oven.triggerEvent).toHaveBeenCalledWith(DUTCH_OVEN_HOSTED_EVENT);
});
it("reads every oven hosted by this table, at its point or its legacy spot", () => {
  const hosts = [
    "camp_table:table:@3.5,-2",
    "camp_table:table:1",
    "camp_table:other:0",
    "camp_table:other:@0,0",
    "fire_pit:table:0",
    "",
  ];
  const table = {
    isValid: true,
    typeId: CAMP_TABLE_TYPE,
    location: { x: 1, y: 2, z: 3 },
    getRotation: () => ({ y: 90 }),
    dimension: {
      id: "overworld",
      getEntities: ({ type }: { type: string }) =>
        type === DUTCH_OVEN_TYPE
          ? hosts.map((host) => ({ getDynamicProperty: () => host }))
          : [],
    },
  };
  fakeBedrock.world.getEntity.mockReturnValue(table);
  const ovens = new BedrockDutchOvenWorld({
    firePitCover: new FirePitCover(() => fakeBedrock.tick),
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    topHosts: campTopHosts(),
  });
  expect(ovens.topHost("camp_table", "table")).toEqual({
    blockedAt: expect.any(Function),
    dimension: "overworld",
    at: table.location,
    yaw: 90,
  });
  const footprint = DUTCH_OVEN_FOOTPRINT_PX;
  expect(ovens.itemsOnTop("camp_table", "table")).toEqual([
    { at: { x: 3.5, z: -2 }, footprint },
    { at: { x: 7.5, z: 0 }, footprint },
  ]);
  hosts.shift();
  expect(ovens.itemsOnTop("camp_table", "table")).toEqual([
    { at: { x: 7.5, z: 0 }, footprint },
  ]);
  table.isValid = false;
  expect(ovens.topHost("camp_table", "table")).toBeUndefined();
  expect(ovens.itemsOnTop("camp_table", "table")).toEqual([]);
});

it.each([
  undefined,
  "minecraft:stick",
  DUTCH_OVEN_ITEM,
  "yasu_ride:headlight_switch",
])("cancels an oven press holding %s and defers the lid toggle", (held) => {
  const { toggleLid, flush } = handlers();
  const interact = defined(
    onPlayerInteractWithEntity.mock.calls[0],
    "oven interaction",
  )[0];
  const event = {
    cancel: false,
    target: { id: "oven", typeId: DUTCH_OVEN_TYPE },
    itemStack: held ? { typeId: held } : undefined,
  };
  interact(event);
  expect(event.cancel).toBe(true);
  expect(toggleLid).not.toHaveBeenCalled();
  fakeBedrock.tick++;
  event.target.id = "changed";
  flush();
  expect(toggleLid).toHaveBeenCalledExactlyOnceWith("oven", fakeBedrock.tick);
});

it("leaves unrelated entity presses alone", () => {
  const { toggleLid, flush } = handlers();
  const interact = defined(
    onPlayerInteractWithEntity.mock.calls[0],
    "oven interaction",
  )[0];
  const event = { cancel: false, target: { typeId: "minecraft:pig" } };
  interact(event);
  flush();
  expect(event.cancel).toBe(false);
  expect(toggleLid).not.toHaveBeenCalled();
});

it("routes only server oven simmer events through the lid action", () => {
  const { toggleLid } = handlers();
  const script = defined(onScriptEventReceive.mock.calls[0], "oven script")[0];
  fakeBedrock.world.getEntity.mockReturnValue({
    id: "oven",
    typeId: DUTCH_OVEN_TYPE,
  });
  for (const sourceType of ["Entity", "Block"])
    script({ id: TEST_DUTCH_OVEN_SIMMER_EVENT, message: "oven", sourceType });
  expect(toggleLid).not.toHaveBeenCalled();
  script({
    id: TEST_DUTCH_OVEN_SIMMER_EVENT,
    message: "oven",
    sourceType: "Server",
  });
  expect(toggleLid).toHaveBeenCalledExactlyOnceWith("oven", fakeBedrock.tick);
});

it("routes only server oven hit events through the playerless hit action", () => {
  const { hit } = handlers();
  const script = defined(onScriptEventReceive.mock.calls[0], "oven script")[0];
  fakeBedrock.world.getEntity.mockReturnValue({
    id: "oven",
    typeId: DUTCH_OVEN_TYPE,
  });
  for (const sourceType of ["Entity", "Block", "NPCDialogue"])
    script({ id: TEST_DUTCH_OVEN_HIT_EVENT, message: "oven", sourceType });
  expect(hit).not.toHaveBeenCalled();
  script({
    id: TEST_DUTCH_OVEN_HIT_EVENT,
    message: "oven",
    sourceType: "Server",
  });
  expect(hit).toHaveBeenCalledExactlyOnceWith(
    "oven",
    undefined,
    fakeBedrock.tick,
  );
});

it("reads the persisted lid property and writes it with sound without changing the host", () => {
  let value = true;
  const entity = {
    isValid: true,
    typeId: DUTCH_OVEN_TYPE,
    location: { x: 1, y: 2, z: 3 },
    dimension: { playSound: vi.fn() },
    getProperty: vi.fn(() => value),
    setProperty: vi.fn((_key: string, next: boolean) => {
      value = next;
    }),
    setDynamicProperty: vi.fn(),
    triggerEvent: vi.fn(),
  };
  fakeBedrock.world.getEntity.mockReturnValue(entity);
  const world = new BedrockDutchOvenWorld({
    firePitCover: new FirePitCover(() => fakeBedrock.tick),
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    topHosts: campTopHosts(),
  });
  const id = asDutchOvenId("oven");
  expect(world.simmering(id)).toBe(true);
  world.setSimmering(id, false);
  expect(world.simmering(id)).toBe(false);
  expect(entity.setProperty).toHaveBeenCalledExactlyOnceWith(
    DUTCH_OVEN_SIMMERING_PROPERTY,
    false,
  );
  expectTypeOf(DUTCH_OVEN_SPEC.lidSound).toEqualTypeOf<SoundId>();
  expect(entity.dimension.playSound).toHaveBeenCalledExactlyOnceWith(
    "open.iron_trapdoor",
    entity.location,
  );
  expect(entity.setDynamicProperty).not.toHaveBeenCalled();
  expect(entity.triggerEvent).not.toHaveBeenCalled();
  entity.isValid = false;
  expect(world.simmering(id)).toBeUndefined();
  world.setSimmering(id, true);
  expect(entity.setProperty).toHaveBeenCalledTimes(1);
});

function ovenPlacement() {
  let applied = false;
  let pending = false;
  const dimension = {
    id: "overworld",
    getBlock: () => ({ isAir: true }),
    spawnEntity: vi.fn(),
  };
  const pit = {
    id: "pit",
    isValid: true,
    typeId: FIRE_PIT_TYPE,
    dimension,
    location: { x: 1.5, y: 64, z: 2.5 },
    getRotation: () => ({ x: 0, y: 90 }),
    getProperty: () => applied,
    setProperty: vi.fn((_key: string, value: boolean) => {
      pending = value;
    }),
  };
  const oven = {
    id: "oven",
    isValid: true,
    typeId: DUTCH_OVEN_TYPE,
    setRotation: vi.fn(),
    setDynamicProperty: vi.fn(),
    setProperty: vi.fn(),
    triggerEvent: vi.fn(),
    clearVelocity: vi.fn(),
    remove: vi.fn(),
  };
  fakeBedrock.world.getEntity.mockImplementation((id: string) =>
    id === pit.id ? pit : oven,
  );
  fakeBedrock.world.getDimension.mockReturnValue(dimension);
  dimension.spawnEntity.mockReturnValue(oven);
  const world = new BedrockDutchOvenWorld({
    firePitCover: new FirePitCover(() => fakeBedrock.tick),
    occupancy: { isOccupied: () => false },
    isVehicleSpace: () => false,
    topHosts: campTopHosts(),
  });

  const actions = new PlaceDutchOvenOnFirePit(freeOfCharge(world));
  return {
    pit,
    oven,
    spawnEntity: dimension.spawnEntity,
    place: () =>
      actions.execute({
        player: TEST_PLACER,
        pit: asFirePitId(pit.id),
        slot: 0,
      }),
    advance() {
      fakeBedrock.tick++;
      applied = pending;
    },
  };
}

it("places one oven when two presses reach one pit in the same tick", () => {
  const { place, advance, spawnEntity } = ovenPlacement();
  expect(place()).toBe(true);
  expect(place()).toBe(false);
  advance();
  expect(place()).toBe(false);
  expect(spawnEntity).toHaveBeenCalledOnce();
});

it("rolls back an oven when a fire pit host setter fails and leaves the pit uncovered", () => {
  const { place, oven, pit } = ovenPlacement();
  oven.setProperty.mockImplementation(() => {
    throw new Error("unloaded chunk");
  });
  expect(place()).toBe(false);
  expect(oven.remove).toHaveBeenCalledOnce();
  expect(pit.setProperty).not.toHaveBeenCalled();
});
