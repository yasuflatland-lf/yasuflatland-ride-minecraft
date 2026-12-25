import type { Entity, Player } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { HitDutchOven } from "../../../src/application/camp/hitDutchOven";
import { HitGasLantern } from "../../../src/application/camp/hitGasLantern";
import { PlaceDutchOven } from "../../../src/application/camp/placeDutchOven";
import { PlaceDutchOvenOnFirePit } from "../../../src/application/camp/placeDutchOvenOnFirePit";
import { PlaceGasLantern } from "../../../src/application/camp/placeGasLantern";
import { PlaceItemOnTop } from "../../../src/application/camp/placeItemOnTop";
import type { DutchOvenWorld } from "../../../src/application/camp/ports/dutchOven";
import type { GasLanternWorld } from "../../../src/application/camp/ports/gasLantern";
import { SwitchGasLantern } from "../../../src/application/camp/switchGasLantern";
import { ToggleDutchOvenLid } from "../../../src/application/camp/toggleDutchOvenLid";
import { UncoverEmptyFirePits } from "../../../src/application/camp/uncoverEmptyFirePits";
import { HostedItemsGuard } from "../../../src/application/shared/hostedItemsGuard";
import type { TopHostWorld } from "../../../src/application/shared/placeOnTop";
import { asDimensionId } from "../../../src/domain/shared/ids";
import type { BedrockGasLanternWorld } from "../../../src/infrastructure/camp/bedrock/bedrockGasLanternWorld";
import { registerDutchOven } from "../../../src/infrastructure/camp/bedrock/handlers/dutchOven";
import { registerGasLantern } from "../../../src/infrastructure/camp/bedrock/handlers/gasLantern";
import {
  DUTCH_OVEN_ON_TOP,
  GAS_LANTERN_ON_TOP,
  registerCampTopHosts,
} from "../../../src/infrastructure/camp/bedrock/topHosts";
import {
  DUTCH_OVEN_ITEM,
  GAS_LANTERN_ITEM,
} from "../../../src/infrastructure/camp/identifiers";
import { registerTestDutchOven } from "../../../src/infrastructure/camp/testHooks/dutchOven";
import { registerTestGasLantern } from "../../../src/infrastructure/camp/testHooks/gasLantern";
import {
  TEST_DUTCH_OVEN_ON_TOP_EVENT,
  TEST_GAS_LANTERN_ON_TOP_EVENT,
} from "../../../src/infrastructure/camp/testHooks/identifiers";
import {
  TopHostRegistry,
  type TopHostType,
} from "../../../src/infrastructure/shared/gear/tableTop/registry";
import { freeOfCharge } from "../../../src/infrastructure/shared/testHooks/freePayment";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const onPlayerInteractWithEntity = events.signal(
  "world.beforeEvents.playerInteractWithEntity",
).subscribe;
const onPlayerInteractWithBlock = events.signal(
  "world.beforeEvents.playerInteractWithBlock",
).subscribe;
const onScriptEventReceive = events.signal(
  "system.afterEvents.scriptEventReceive",
).subscribe;
const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => {
  resetFakeBedrock();
  vi.clearAllMocks();
  fakeBedrock.tick = 10;
});

const top = {
  hostType: "test_top",
  entityTypeId: "test:host",
  surface: {
    half: { halfX: 16, halfZ: 16 },
    topPx: 16,
    limit: 2,
    clearanceBase: 0,
  },
  refusalHints: {
    full: "test.full",
    overlap: "test.overlap",
    tooBig: "test.big",
  },
} satisfies Omit<TopHostType, "isTopNow">;

function placementWorld(kind: "lantern" | "oven") {
  return {
    isAir: () => true,
    isOwnBlock: () => false,
    isVehicleSpace: () => false,
    isCreative: () => false,
    consumeItem: vi.fn(() => true),
    topHost: vi.fn(() => ({
      dimension: asDimensionId("overworld"),
      at: { x: 0, y: 60, z: 0 },
      yaw: 0,
    })),
    itemsOnTop: () => [],
    refund: vi.fn(),
    spawnHosted: vi.fn(() => kind),
    relayLoaded: vi.fn(),
  } satisfies TopHostWorld & Pick<BedrockGasLanternWorld, "relayLoaded">;
}

it("registers the oven and lantern placement items", () => {
  const registry = new TopHostRegistry();
  registerCampTopHosts(registry);
  expect(registry.isHostedItem(DUTCH_OVEN_ITEM)).toBe(true);
  expect(registry.isHostedItem(GAS_LANTERN_ITEM)).toBe(true);
});

it.each(["lantern", "oven"] as const)(
  "places a %s on a registered non-camp host through entity interactions once per tick",
  (kind) => {
    const registry = new TopHostRegistry();
    let available = true;
    registry.registerHost({ ...top, isTopNow: () => available });
    const world = placementWorld(kind);
    const lanterns = world as unknown as GasLanternWorld;
    const ovens = world as unknown as DutchOvenWorld;
    const placeHostedOnTop =
      kind === "lantern"
        ? registerGasLantern(
            {
              place: new PlaceGasLantern(lanterns),
              onTop: new PlaceItemOnTop(lanterns, GAS_LANTERN_ON_TOP),
              switchLantern: new SwitchGasLantern(lanterns),
              hit: new HitGasLantern(lanterns),
            },
            world as unknown as BedrockGasLanternWorld,
            registry,
          )
        : registerDutchOven(
            {
              place: new PlaceDutchOven(ovens),
              onFirePit: new PlaceDutchOvenOnFirePit(ovens),
              onTop: new PlaceItemOnTop(ovens, DUTCH_OVEN_ON_TOP),
              toggleLid: new ToggleDutchOvenLid(ovens),
              hit: new HitDutchOven(ovens),
              uncover: new UncoverEmptyFirePits(ovens),
            },
            new HostedItemsGuard([], { warn: vi.fn() }),
            registry,
          );
    const item = kind === "lantern" ? GAS_LANTERN_ITEM : DUTCH_OVEN_ITEM;
    let held = "minecraft:stick";
    let headX = 0;
    const getComponent = vi.fn(() => ({
      container: { getItem: () => ({ typeId: held }) },
    }));
    const player = {
      id: "player",
      selectedSlotIndex: 3,
      getComponent,
      getHeadLocation: () => ({ x: headX, y: 62, z: 0 }),
      getViewDirection: () => ({ x: 0, y: -1, z: 0 }),
    } as unknown as Player;
    const host = {
      id: "host",
      typeId: top.entityTypeId,
      location: { x: 0, y: 60, z: 0 },
      getRotation: () => ({ y: 0 }),
    } as unknown as Entity;
    const event = {
      player,
      target: host,
      itemStack: { typeId: item },
      cancel: false,
    };
    const interact = onPlayerInteractWithEntity.mock.calls[0]?.[0];
    interact(event);
    expect(event.cancel).toBe(true);
    event.cancel = false;
    interact(event);
    expect(event.cancel).toBe(true);
    expect(getComponent).not.toHaveBeenCalled();
    const groundPress = {
      player,
      itemStack: event.itemStack,
      block: {
        dimension: { id: "overworld" },
        location: { x: 0, y: 60, z: 0 },
      },
      blockFace: "Up",
      isFirstEvent: true,
      cancel: false,
    };
    onPlayerInteractWithBlock.mock.calls[0]?.[0](groundPress);
    expect(groundPress.cancel).toBe(true);
    held = item;
    expect(placeHostedOnTop(player, host)).toBe(true);
    expect(system.run).toHaveBeenCalledOnce();
    expect(world.spawnHosted).not.toHaveBeenCalled();
    player.selectedSlotIndex = 5;
    headX = 0.25;
    system.run.mock.calls[0]?.[0]();
    expect(world.topHost).toHaveBeenCalledWith("test_top", "host");
    expect(world.spawnHosted).toHaveBeenCalledWith(
      kind === "lantern" ? "gas_lantern" : "dutch_oven",
      "overworld",
      { x: 0, y: 61, z: 0 },
      0,
      "test_top:host:@0,0",
    );
    expect(world.consumeItem).toHaveBeenCalledExactlyOnceWith("player", 3);
    fakeBedrock.tick++;
    const emptyHand = { ...event, cancel: false, itemStack: undefined };
    interact(emptyHand);
    expect(emptyHand.cancel).toBe(false);
    expect(system.run).toHaveBeenCalledOnce();
    expect(placeHostedOnTop(player, host)).toBe(true);
    event.cancel = false;
    interact(event);
    expect(event.cancel).toBe(true);
    expect(system.run).toHaveBeenCalledTimes(2);
    available = false;
    event.cancel = false;
    interact(event);
    expect(event.cancel).toBe(false);
    available = true;
    held = "minecraft:stick";
    event.itemStack.typeId = held;
    event.cancel = false;
    interact(event);
    expect(event.cancel).toBe(false);
    expect(system.run).toHaveBeenCalledTimes(2);
  },
);

it.each(["lantern", "oven"] as const)(
  "places a %s without payment only for valid server tabletop requests",
  (kind) => {
    const registry = new TopHostRegistry();
    registry.registerHost({ ...top, isTopNow: () => true });
    fakeBedrock.world.getEntity.mockImplementation((id: string) =>
      id === "host" ? { isValid: true, typeId: top.entityTypeId } : undefined,
    );
    const world = placementWorld(kind);
    if (kind === "lantern") {
      const adapter = world as unknown as GasLanternWorld;
      registerTestGasLantern(
        {
          switchLantern: new SwitchGasLantern(adapter),
          hit: new HitGasLantern(adapter),
        },
        registry,
        new PlaceItemOnTop(freeOfCharge(adapter), GAS_LANTERN_ON_TOP),
      );
    } else {
      const adapter = world as unknown as DutchOvenWorld;
      const freeOvens = freeOfCharge(adapter);
      registerTestDutchOven(
        {
          toggleLid: new ToggleDutchOvenLid(adapter),
          hit: new HitDutchOven(adapter),
        },
        registry,
        {
          onFirePit: new PlaceDutchOvenOnFirePit(freeOvens),
          onTop: new PlaceItemOnTop(freeOvens, DUTCH_OVEN_ON_TOP),
        },
      );
    }
    const id =
      kind === "lantern"
        ? TEST_GAS_LANTERN_ON_TOP_EVENT
        : TEST_DUTCH_OVEN_ON_TOP_EVENT;
    const script = onScriptEventReceive.mock.calls[0]?.[0];
    script({ id, sourceType: "Entity", message: "test_top host 1 -2" });
    for (const message of [
      "other_top host 1 -2",
      "test_top missing 1 -2",
      "test_top host 1",
    ]) {
      script({ id, sourceType: "Server", message });
    }
    expect(world.spawnHosted).not.toHaveBeenCalled();
    script({ id, sourceType: "Server", message: " test_top  host  1 -2 " });
    expect(world.spawnHosted).toHaveBeenCalledExactlyOnceWith(
      kind === "lantern" ? "gas_lantern" : "dutch_oven",
      "overworld",
      { x: 1 / 16, y: 61, z: -2 / 16 },
      0,
      "test_top:host:@1,-2",
    );
    expect(world.consumeItem).not.toHaveBeenCalled();
    expect(system.run).not.toHaveBeenCalled();
  },
);
