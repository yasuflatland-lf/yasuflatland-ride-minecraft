import { beforeEach, expect, it, vi } from "vitest";
import type { HostedKindId } from "../../../src/application/shared/ports/hostedItem";
import { FURNITURE_SPEC } from "../../../src/domain/resort/furniture";
import { BEACH_CHAIR_SPEC } from "../../../src/domain/resort/spec";
import { ROOF_TENT_STARTER_RECEIVED_PROPERTY } from "../../../src/infrastructure/camp/identifiers";
import {
  BEACH_CHAIR,
  BEACH_CHAIR_FOLDED,
  BEACH_CHAIR_TOP_REFUSAL_HINTS,
  BEACH_PARASOL_ITEM,
  BEACH_PARASOL_STARTER_RECEIVED_PROPERTY,
  DINING_TABLE_TOP_REFUSAL_HINTS,
  FURNITURE_IDS,
} from "../../../src/infrastructure/resort/identifiers";
import { installResort } from "../../../src/infrastructure/resort/install";
import { GearOccupancyRegistry } from "../../../src/infrastructure/shared/gear/gearOccupancy";
import { TopHostRegistry } from "../../../src/infrastructure/shared/gear/tableTop/registry";
import {
  fakeBedrock,
  resetFakeBedrock,
  withDynamicProperties,
} from "../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
vi.mock("@minecraft/server-ui", () => ({}));

beforeEach(() => resetFakeBedrock());

function install() {
  const topHosts = new TopHostRegistry();
  installResort({
    topHosts,
    occupancy: new GearOccupancyRegistry(),
    isVehicleSpace: () => true,
    isCampSpace: () => false,
    placeHostedOnTop: () => false,
  });
  return topHosts;
}

it("checks held items against the shared registry for beach chair presses", () => {
  const registry = install();
  registry.registerHosted({
    kind: "test" as HostedKindId,
    entityTypeId: "test:entity",
    itemTypeId: "test:placer",
    hostProperty: "test:host",
    footprint: { halfX: 2, halfZ: 3 },
  });
  const press = (typeId: string) => {
    const event = {
      target: { typeId: BEACH_CHAIR, id: "chair", getProperty: () => true },
      player: {
        id: "p",
        selectedSlotIndex: 0,
        getComponent: () => ({
          container: { getItem: () => ({ typeId }) },
        }),
      },
      cancel: false,
    };
    fakeBedrock.events.fire(
      "world.beforeEvents.playerInteractWithEntity",
      event,
    );
    return event;
  };
  expect(press("test:placer").cancel).toBe(false);
  expect(fakeBedrock.system.run).not.toHaveBeenCalled();

  fakeBedrock.tick++;
  expect(press("minecraft:stick").cancel).toBe(true);
  expect(fakeBedrock.system.run).toHaveBeenCalledTimes(1);
});

it("hosts items on a folded beach chair and a dining table", () => {
  const topHosts = install();
  const chair = (folded: boolean | undefined) =>
    topHosts.hostTypeOf({
      typeId: BEACH_CHAIR,
      getProperty: (key: string) =>
        key === BEACH_CHAIR_FOLDED ? folded : undefined,
    } as never);
  expect(chair(true)).toMatchObject({
    hostType: "beach_chair",
    surface: {
      half: BEACH_CHAIR_SPEC.topHalf,
      topPx: BEACH_CHAIR_SPEC.topPx,
      limit: BEACH_CHAIR_SPEC.topLimit,
      clearanceBase: 0,
    },
    refusalHints: BEACH_CHAIR_TOP_REFUSAL_HINTS,
  });
  expect(chair(false)).toBeUndefined();
  expect(chair(undefined)).toBeUndefined();
  expect(
    topHosts.hostTypeOf({ typeId: FURNITURE_IDS.dining_table.entity } as never),
  ).toMatchObject({
    hostType: "dining_table",
    surface: FURNITURE_SPEC.dining_table.top,
    refusalHints: DINING_TABLE_TOP_REFUSAL_HINTS,
    blockedAt: expect.any(Function),
  });
  expect(
    topHosts.hostTypeOf({ typeId: FURNITURE_IDS.dining_chair.entity } as never),
  ).toBeUndefined();
});

it("registers the parasol starter with its own receipt flag", () => {
  install();
  const addItem = vi.fn();
  const player = withDynamicProperties({
    id: "p",
    typeId: "minecraft:player",
    isValid: true,
    getGameMode: () => "Survival",
    getComponent: () => ({ container: { addItem } }),
  });
  fakeBedrock.world.getEntity.mockReturnValue(player);
  fakeBedrock.events.fire("world.afterEvents.playerSpawn", {
    initialSpawn: true,
    player,
  });
  expect(addItem).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ typeId: BEACH_PARASOL_ITEM, amount: 1 }),
  );
  expect(
    player.getDynamicProperty(BEACH_PARASOL_STARTER_RECEIVED_PROPERTY),
  ).toBe(true);
  expect(BEACH_PARASOL_STARTER_RECEIVED_PROPERTY).not.toBe(
    ROOF_TENT_STARTER_RECEIVED_PROPERTY,
  );
});
