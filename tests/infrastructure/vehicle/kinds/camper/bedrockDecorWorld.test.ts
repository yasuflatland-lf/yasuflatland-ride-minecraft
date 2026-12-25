import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asPlayerId, asVehicleId } from "../../../../../src/domain/shared/ids";
import { CAMPING_GEAR_IDS } from "../../../../../src/domain/vehicle/kinds/camper/campingGear";
import { serializeDecor } from "../../../../../src/domain/vehicle/kinds/camper/decorData";
import { ActionBarLog } from "../../../../../src/infrastructure/vehicle/bedrock/actionBarLog";
import { EntityIndex } from "../../../../../src/infrastructure/vehicle/bedrock/entityIndex";
import { PLAYER_TYPE } from "../../../../../src/infrastructure/vehicle/bedrock/identifiers";
import {
  BedrockDecorWorld,
  savedDecor,
} from "../../../../../src/infrastructure/vehicle/kinds/camper/bedrockDecorWorld";
import { DECOR_PROPERTY } from "../../../../../src/infrastructure/vehicle/kinds/camper/identifiers";
import { decorItemId, decorSlotId } from "../../../../support/decorIds";
import { fakeBedrock, resetFakeBedrock } from "../../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const decorList = fc.uniqueArray(
  fc.record({
    slot: fc.string().map(decorSlotId),
    item: fc.constantFrom(...CAMPING_GEAR_IDS),
  }),
  { selector: (d) => d.slot, minLength: 0 },
);

function fixture() {
  const vehicle = {
    id: "vehicle",
    isValid: true,
    getDynamicProperty: vi.fn((_key: string): unknown => undefined),
    setDynamicProperty: vi.fn(),
  };
  const player = {
    id: "p",
    typeId: PLAYER_TYPE,
    isValid: true,
    onScreenDisplay: { setActionBar: vi.fn() },
  };
  fakeBedrock.world.getEntity.mockImplementation((id: string) =>
    id === vehicle.id ? vehicle : id === player.id ? player : undefined,
  );
  const inventory = { consumeHeld: vi.fn(() => true), giveItems: vi.fn() };
  return {
    vehicle,
    player,
    inventory,
    world: new BedrockDecorWorld(
      new EntityIndex(),
      inventory,
      new ActionBarLog(new EntityIndex(), () => 0),
    ),
  };
}

describe("BedrockDecorWorld (ADR 0093)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("saves the serialized decor and removes the property when empty", async () => {
    await fc.assert(
      fc.property(decorList, (decor) => {
        const { vehicle, world } = fixture();
        world.saveDecor(asVehicleId(vehicle.id), decor);
        expect(vehicle.setDynamicProperty).toHaveBeenCalledExactlyOnceWith(
          DECOR_PROPERTY,
          serializeDecor(decor),
        );
      }),
    );
    const { vehicle, world } = fixture();
    world.saveDecor(asVehicleId(vehicle.id), []);
    expect(vehicle.setDynamicProperty).toHaveBeenCalledExactlyOnceWith(
      DECOR_PROPERTY,
      undefined,
    );
  });

  it("reads only a saved string", async () => {
    await fc.assert(
      fc.property(fc.anything(), (stored) => {
        const { vehicle } = fixture();
        vehicle.getDynamicProperty.mockImplementation((key: string) =>
          key === DECOR_PROPERTY ? stored : undefined,
        );
        expect(savedDecor(vehicle as never)).toBe(
          typeof stored === "string" ? stored : undefined,
        );
      }),
    );
  });

  it("takes one camping gear item from the hotbar slot", () => {
    const { inventory, world } = fixture();
    inventory.consumeHeld.mockReturnValue(false);
    expect(
      world.consumeDecorItem(asPlayerId("p"), 4, decorItemId("percolator")),
    ).toBe(false);
    expect(inventory.consumeHeld).toHaveBeenCalledExactlyOnceWith(
      "p",
      "yasu_ride:percolator",
      4,
    );
  });

  it("gives decor back as camping gear items", () => {
    const { inventory, world } = fixture();
    world.giveDecorItems(asPlayerId("p"), [
      decorItemId("percolator"),
      decorItemId("mug_pair"),
    ]);
    expect(inventory.giveItems).toHaveBeenCalledExactlyOnceWith("p", [
      "yasu_ride:percolator",
      "yasu_ride:mug_pair",
    ]);
  });

  it("shows decor messages on the action bar of a present player", () => {
    const { player, world } = fixture();
    world.showMessage(asPlayerId("p"), "decor_no_slot");
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith(
      { translate: "yasu_ride.message.decor_no_slot" },
    );
    expect(() =>
      world.showMessage(asPlayerId("missing"), "decor_no_slot"),
    ).not.toThrow();
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledTimes(1);
  });
});
