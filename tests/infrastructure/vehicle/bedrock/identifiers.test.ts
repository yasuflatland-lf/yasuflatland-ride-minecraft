import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PAINTS, paintEventName } from "../../../../src/domain/shared/paint";
import { HEADLIGHTS_PROPERTY_NAME } from "../../../../src/domain/vehicle/entityContract";
import { VEHICLE_KINDS } from "../../../../src/domain/vehicle/kind";
import { paintEvent } from "../../../../src/infrastructure/shared/dyes";
import {
  HEADLIGHT_SWITCH_TYPE,
  NAMESPACE,
} from "../../../../src/infrastructure/shared/identifiers";
import {
  BOOSTER_TYPE,
  DECK_SEAT_TYPE,
  ENTITY_TYPE,
  EQUIPMENT_SWITCH_TYPES,
  entityEventId,
  entityPropertyId,
  FLEET_PROPERTY,
  fleetEntryOf,
  HEADLIGHTS_PROPERTY,
  ITEM_TYPE,
  isVehicleEntity,
  kindOfEntity,
  kindOfItem,
  LIT_CELLS_PROPERTY,
  OWNER_PROPERTY,
  ramMountOf,
} from "../../../../src/infrastructure/vehicle/bedrock/identifiers";
import { DECOR_PROPERTY } from "../../../../src/infrastructure/vehicle/kinds/camper/identifiers";
import { TEST_INPUT_EVENT } from "../../../../src/infrastructure/vehicle/testHooks/identifiers";
import { CORE_PROPERTY_NAMES } from "../../../support/coreContract";
import { resetFakeBedrock } from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

describe("identifiers (ADR 0047)", () => {
  it("reserves the booster item type", () => {
    expect(BOOSTER_TYPE).toBe("yasu_ride:booster");
  });

  it("reserves the property identifiers the core writes (ADR 0055)", () => {
    expect(HEADLIGHTS_PROPERTY).toBe(
      entityPropertyId(HEADLIGHTS_PROPERTY_NAME),
    );
    for (const name of CORE_PROPERTY_NAMES)
      expect(entityPropertyId(name)).toBe(`yasu_ride:${name}`);
  });

  it.each(PAINTS)(
    "reserves the core paint event prefix for %s (ADR 0055)",
    (paint) => {
      expect(paintEvent(paint)).toBe(entityEventId(paintEventName(paint)));
    },
  );

  it.each(VEHICLE_KINDS)(
    "round-trips the entity and item IDs of %s",
    (kind) => {
      expect(kindOfEntity(ENTITY_TYPE[kind])).toBe(kind);
      expect(isVehicleEntity(ENTITY_TYPE[kind])).toBe(true);
      expect(kindOfItem(ITEM_TYPE[kind])).toBe(kind);
    },
  );

  it.each([
    undefined,
    "minecraft:cow",
    "yasu_ride:unknown",
    "toString",
    HEADLIGHT_SWITCH_TYPE,
    BOOSTER_TYPE,
    ...EQUIPMENT_SWITCH_TYPES,
  ])("does not recognize an unrelated type %s", (typeId) => {
    expect(kindOfEntity(typeId)).toBeUndefined();
    expect(isVehicleEntity(typeId)).toBe(false);
    expect(kindOfItem(typeId)).toBeUndefined();
  });

  it("does not confuse entity and item IDs", () => {
    for (const kind of VEHICLE_KINDS) {
      expect(kindOfEntity(ITEM_TYPE[kind])).toBeUndefined();
      expect(kindOfItem(ENTITY_TYPE[kind])).toBeUndefined();
    }
  });

  it("recognizes exactly the vehicle entity types", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(fc.string(), fc.constantFrom(...Object.values(ENTITY_TYPE))),
        (typeId) => {
          expect(isVehicleEntity(typeId)).toBe(
            Object.values(ENTITY_TYPE).includes(typeId),
          );
        },
      ),
    );
  });

  it("gives a ram mount only to vehicle entities and deck seats", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.constantFrom(...Object.values(ENTITY_TYPE), DECK_SEAT_TYPE),
        ),
        (typeId) => {
          const expected = Object.values(ENTITY_TYPE).includes(typeId)
            ? "vehicle"
            : typeId === DECK_SEAT_TYPE
              ? "deckSeat"
              : undefined;
          expect(ramMountOf(typeId)).toBe(expected);
        },
      ),
    );
  });

  it("gives every listed add-on identifier its own snake_case name in the add-on namespace", () => {
    expect(NAMESPACE).toMatch(/^[a-z][a-z0-9_]*$/);
    const ids = [
      ...Object.values(ENTITY_TYPE),
      ...Object.values(ITEM_TYPE),
      FLEET_PROPERTY,
      OWNER_PROPERTY,
      HEADLIGHT_SWITCH_TYPE,
      ...EQUIPMENT_SWITCH_TYPES,
      HEADLIGHTS_PROPERTY,
      LIT_CELLS_PROPERTY,
      TEST_INPUT_EVENT,
      DECOR_PROPERTY,
      ...["form", "bank", "gear_down"].map(entityPropertyId),
      ...["gravity_on", "gravity_off"].map(entityEventId),
      ...PAINTS.map(paintEvent),
    ];
    for (const id of ids) {
      expect(id).toMatch(new RegExp(`^${NAMESPACE}:[a-z][a-z0-9_]*$`));
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(VEHICLE_KINDS)(
    "reads the fleet entry and ownership of %s (ADR 0066)",
    (kind) => {
      for (const owner of ["player", undefined, "", 42, false, null]) {
        const entity = {
          id: "vehicle",
          typeId: ENTITY_TYPE[kind],
          getDynamicProperty: (key: string) => {
            expect(key).toBe(OWNER_PROPERTY);
            return owner;
          },
        };
        expect(fleetEntryOf(entity)).toEqual({
          id: entity.id,
          kind,
          owner: owner === "player" ? owner : undefined,
        });
      }
    },
  );

  it("does not read ownership for a non-vehicle entity", () => {
    expect(
      fleetEntryOf({
        id: "cow",
        typeId: "minecraft:cow",
        getDynamicProperty: () => {
          throw new Error("must not read");
        },
      }),
    ).toBeUndefined();
  });
});
