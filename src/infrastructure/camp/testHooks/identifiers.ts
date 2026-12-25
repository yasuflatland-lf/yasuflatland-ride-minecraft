import { id } from "../../shared/identifiers";

const testId = (name: string): string => `yasu_ride_test:${name}`;

export const TEST_LOW_CHAIR_HIT_EVENT = /* @__PURE__ */ id("test_chair_hit");
export const TEST_NOGA_CHAIR_HIT_EVENT = /* @__PURE__ */ testId(
  "test_noga_chair_hit",
);
export const TEST_TABLE_HIT_EVENT = /* @__PURE__ */ testId("test_table_hit");
/**
 * Server test hook: the message is the table entity id followed by an old spot
 * index 0 or 1, or by a local point `<x> <z>` in model pixels.
 */
export const TEST_DUTCH_OVEN_ON_TABLE_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_on_table",
);
export const TEST_DUTCH_OVEN_ON_TOP_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_on_top",
);
/** Server test hook: the message is the pit entity id; no player or item is needed. */
export const TEST_DUTCH_OVEN_ON_PIT_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_on_pit",
);
/**
 * Server test hook: the message is an oven entity id and a host marker. Dynamic
 * properties belong to the pack that wrote them, so the test pack cannot write
 * the marker itself.
 */
export const TEST_DUTCH_OVEN_HOST_EVENT = /* @__PURE__ */ testId(
  "test_dutch_oven_host",
);
export const TEST_DUTCH_OVEN_SIMMER_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_simmer",
);
export const TEST_DUTCH_OVEN_HIT_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_hit",
);
export const TEST_FIRE_PIT_HIT_EVENT = /* @__PURE__ */ id("test_fire_pit_hit");
export const TEST_FIRE_PIT_EVENT = /* @__PURE__ */ id("test_fire_pit");
/** Lets in-game tests hit a tent: the message is the tent's entity id. */
export const TEST_TENT_HIT_EVENT = /* @__PURE__ */ id("test_tent_hit");
/** Lets in-game tests mark a tent as layout 0 and fold it as a reload would: the message is the tent's entity id. */
export const TEST_TENT_FOLD_LEGACY_EVENT = /* @__PURE__ */ id(
  "test_tent_fold_legacy",
);
/** Lets in-game tests corrupt the tent registry with "damage" or clear it with "reset". */
export const TEST_TENT_REGISTRY_DAMAGE_EVENT = /* @__PURE__ */ id(
  "test_tent_registry_damage",
);
/** Lets in-game tests pitch a tent: the message is "<x> <y> <z> <yaw>", the clicked block in the overworld and the player's yaw. */
export const TEST_TENT_PITCH_EVENT = /* @__PURE__ */ id("test_tent_pitch");
/** Lets in-game tests tap a flap without a player: the message is "<tent entity id> <flap id>". */
export const TEST_TENT_FLAP_EVENT = /* @__PURE__ */ id("test_tent_flap");
/** Lets in-game tests switch a tent's lantern without a player: the message is the tent's entity id. */
export const TEST_TENT_LANTERN_EVENT = /* @__PURE__ */ id("test_tent_lantern");
export const TEST_GAS_LANTERN_EVENT = /* @__PURE__ */ id("test_gas_lantern");
export const TEST_GAS_LANTERN_HIT_EVENT = /* @__PURE__ */ id(
  "test_gas_lantern_hit",
);
/** Server test hook: the message is the table entity id and a local point `<x> <z>` in model pixels. */
export const TEST_GAS_LANTERN_ON_TABLE_EVENT = /* @__PURE__ */ id(
  "test_gas_lantern_on_table",
);
export const TEST_GAS_LANTERN_ON_TOP_EVENT = /* @__PURE__ */ id(
  "test_gas_lantern_on_top",
);
/** Server hooks: place takes `<x> <y> <z> <yaw>` or `<host id>`; hit takes a tent id. */
export const TEST_ROOF_TENT_PLACE_EVENT = /* @__PURE__ */ id(
  "test_roof_tent_place",
);
export const TEST_ROOF_TENT_HIT_EVENT =
  /* @__PURE__ */ id("test_roof_tent_hit");
/** Removes the host entity whose id is the message. */
export const TEST_ROOF_TENT_HOST_REMOVE_EVENT = /* @__PURE__ */ id(
  "test_roof_tent_host_remove",
);
/** The seat hook takes `<tent id> <stand-in entity id>`. */
export const TEST_ROOF_TENT_OCCUPANT_SEAT_EVENT = /* @__PURE__ */ id(
  "test_roof_tent_occupant_seat",
);
