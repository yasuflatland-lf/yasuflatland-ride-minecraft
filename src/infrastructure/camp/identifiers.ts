// Camping entity, item, and block ids (ADR 0047, 0122, 0130, 0131, 0132, 0133, 0134).
import type { TopRefusal } from "../../application/shared/placeOnTop";
import type { ChairKindId } from "../../domain/camp/chair";
import type { PitchRefusal } from "../../domain/camp/tent";
import { id } from "../shared/identifiers";

/** The ids that tell one chair kind from another; the rules are shared (ADR 0122). */
export interface ChairProfile {
  readonly typeId: string;
  readonly itemId: string;
  /** Listed in the chair's minecraft:type_family. */
  readonly family: string;
  /** Action bar hint after a hit that does not take the chair back yet. */
  readonly hitsHint: string;
}

export const CHAIR_KINDS: Readonly<Record<ChairKindId, ChairProfile>> = {
  noga_chair: {
    typeId: id("noga_chair"),
    itemId: id("noga_chair_item"),
    family: "yasu_ride_noga_chair",
    hitsHint: "yasu_ride.hint.noga_chair_hits",
  },
  low_chair: {
    typeId: id("low_chair"),
    itemId: id("low_chair_item"),
    family: "yasu_ride_low_chair",
    hitsHint: "yasu_ride.hint.low_chair_hits",
  },
};

function chairKindsBy(
  field: "typeId" | "itemId",
): ReadonlyMap<string, ChairKindId> {
  return new Map(
    (Object.keys(CHAIR_KINDS) as ChairKindId[]).map((kind) => [
      CHAIR_KINDS[kind][field],
      kind,
    ]),
  );
}

export const CHAIR_KIND_BY_TYPE = chairKindsBy("typeId");
export const CHAIR_KIND_BY_ITEM = chairKindsBy("itemId");

// The bundler can drop these id() calls when only dev hooks reference them.
export const TEST_LOW_CHAIR_HIT_EVENT = /* @__PURE__ */ id("test_chair_hit");
export const TEST_NOGA_CHAIR_HIT_EVENT = "yasu_ride_test:test_noga_chair_hit";

export const CAMP_TABLE_TYPE = id("camp_table");
export const CAMP_TABLE_ITEM = id("camp_table_item");
export const TEST_TABLE_HIT_EVENT = "yasu_ride_test:test_table_hit";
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
export const TABLE_HITS_LEFT_HINT = "yasu_ride.hint.camp_table_hits";
/** Action bar hint for each refusal of the table top rule (ADR 0185). */
export const TABLE_TOP_REFUSAL_HINTS: Readonly<Record<TopRefusal, string>> = {
  full: "yasu_ride.hint.camp_table_full",
  overlap: "yasu_ride.hint.camp_table_overlap",
  tooBig: "yasu_ride.hint.camp_table_too_big",
};

export const DUTCH_OVEN_HOST_PROPERTY = id("host");
export const DUTCH_OVEN_HOSTED_EVENT = id("oven_hosted");
export const DUTCH_OVEN_GROUND_EVENT = id("oven_ground");
/** Server test hook: the message is the pit entity id; no player or item is needed. */
export const TEST_DUTCH_OVEN_ON_PIT_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_on_pit",
);
/**
 * Server test hook: the message is an oven entity id and a host marker. Dynamic
 * properties belong to the pack that wrote them, so the test pack cannot write
 * the marker itself.
 */
export const TEST_DUTCH_OVEN_HOST_EVENT = "yasu_ride_test:test_dutch_oven_host";
export const DUTCH_OVEN_TYPE = id("dutch_oven");
export const DUTCH_OVEN_ITEM = id("dutch_oven_item");
export const DUTCH_OVEN_SIMMERING_PROPERTY = id("simmering");
export const DUTCH_OVEN_HITS_LEFT_HINT = "yasu_ride.hint.dutch_oven_hits";
export const TEST_DUTCH_OVEN_SIMMER_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_simmer",
);
export const TEST_DUTCH_OVEN_HIT_EVENT = /* @__PURE__ */ id(
  "test_dutch_oven_hit",
);

export const FIRE_PIT_TYPE = id("fire_pit");
export const FIRE_PIT_ITEM = id("fire_pit_item");
export const FIRE_PIT_IGNITER_ITEM = "minecraft:flint_and_steel";
export const FIRE_PIT_COVERED_PROPERTY = id("covered");
export const DUTCH_OVEN_ON_TOP_HINT = "yasu_ride.hint.dutch_oven_on_top";
export const TEST_FIRE_PIT_HIT_EVENT = /* @__PURE__ */ id("test_fire_pit_hit");
export const FIRE_PIT_LIT_PROPERTY = id("lit");
export const FIRE_PIT_HITS_LEFT_HINT = "yasu_ride.hint.fire_pit_hits";
export const TEST_FIRE_PIT_EVENT = /* @__PURE__ */ id("test_fire_pit");

export const TENT_TYPE = id("tent");
export const TENT_ITEM = id("tent_item");
/** The synced 0..1 roll of each flap, read by tent.anim.json. */
export const TENT_FLAP_PROPERTY = Object.freeze({
  front: id("flap_front"),
  left: id("flap_left"),
  right: id("flap_right"),
  bedroom: id("flap_bedroom"),
});
/** Whether the lantern glows, read by tent.rc.json. */
export const TENT_LANTERN_PROPERTY = id("lantern");

const TENT_BLOCK_PREFIX = id("tent_");

export function isTentBlockTypeId(typeId: string | undefined): boolean {
  return typeId?.startsWith(TENT_BLOCK_PREFIX) === true;
}

export const TENT_WALL_BLOCK = id("tent_wall");
export const TENT_CEILING_BLOCK = id("tent_ceiling");
export const TENT_FLAP_BLOCK = id("tent_flap");
export const TENT_FLAP_COMPONENT = id("tent_flap");
/** The same state name as the camper's ROOM_OPEN_STATE; declared again because camp cannot import vehicle. */
export const TENT_OPEN_STATE = id("open");
/** The invisible 9 px bed block laid in each mattress cell of a pitched tent (ADR 0092). */
export const TENT_MATTRESS_BLOCK = id("tent_mattress");
/** The custom component on tent_mattress.block.json that sleeps the player (ADR 0092). */
export const TENT_MATTRESS_COMPONENT = id("tent_mattress");
export const TENT_LANTERN_BLOCK = id("tent_lantern");
/** Block state of tent_lantern: whether it gives the lantern's full light. */
export const TENT_LIT_STATE = id("lit");
/** Block state of tent_wall: the numeric encoding of the plate side. */
export const TENT_FACE_STATE = id("face");
/** Entity dynamic property: the tent's laid cells as JSON (LaidCell<TentBlock>[]). */
export const TENT_CELLS_PROPERTY = id("tent_cells");
/** World dynamic property: the tent registry as JSON (serializeTents). */
export const TENTS_PROPERTY = id("tents");
/** World dynamic property: true once the rebuilt tent registry is first written. */
export const TENTS_REBUILDING_PROPERTY = id("tents_rebuilding");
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
/** Action bar hint when a flap cannot close on someone. */
export const FLAP_BLOCKED_HINT = "yasu_ride.hint.tent_flap_blocked";
/** Lets in-game tests switch a tent's lantern without a player: the message is the tent's entity id. */
export const TEST_TENT_LANTERN_EVENT = /* @__PURE__ */ id("test_tent_lantern");
export const TENT_HITS_LEFT_HINT = "yasu_ride.hint.tent_hits";
export const TENT_OCCUPIED_HINT = "yasu_ride.hint.tent_occupied";
export const PITCH_REFUSAL_MESSAGE: Readonly<Record<PitchRefusal, string>> = {
  limit: "yasu_ride.message.tent_limit",
  vehicle: "yasu_ride.message.tent_vehicle",
  crowded: "yasu_ride.message.tent_crowded",
  blocked: "yasu_ride.message.tent_blocked",
  ground: "yasu_ride.message.tent_ground",
};

export const GAS_LANTERN_TYPE = id("gas_lantern");
export const GAS_LANTERN_ITEM = id("gas_lantern_item");
export const GAS_LANTERN_CELLS_PROPERTY = id("gas_lantern_cells");
export const TEST_GAS_LANTERN_EVENT = /* @__PURE__ */ id("test_gas_lantern");
export const GAS_LANTERN_LIT_PROPERTY = id("lit");
export const GAS_LANTERN_HITS_LEFT_HINT = "yasu_ride.hint.gas_lantern_hits";
export const TEST_GAS_LANTERN_HIT_EVENT = /* @__PURE__ */ id(
  "test_gas_lantern_hit",
);
/** Holds the lantern's host marker; absent or empty means a ground lantern (ADR 0185). */
export const GAS_LANTERN_HOST_PROPERTY = id("host");
export const GAS_LANTERN_HOSTED_EVENT = id("gas_lantern_hosted");
/** Server test hook: the message is the table entity id and a local point `<x> <z>` in model pixels. */
export const TEST_GAS_LANTERN_ON_TABLE_EVENT = /* @__PURE__ */ id(
  "test_gas_lantern_on_table",
);
export const TEST_GAS_LANTERN_ON_TOP_EVENT = /* @__PURE__ */ id(
  "test_gas_lantern_on_top",
);

export const ROOF_TENT_TYPE = id("roof_tent");
export const ROOF_TENT_ITEM = id("roof_tent_item");
export const ROOF_TENT_STARTER_RECEIVED_PROPERTY = id(
  "roof_tent_starter_received",
);
export const ROOF_TENT_SHELL_PROPERTY = id("roof_tent_shell");
export const ROOF_TENT_SUV_BOUNDS_EVENT = id("suv_bounds");
export const ROOF_TENT_LADDER_PROPERTY = id("ladder");
export const ROOF_TENT_FLAP_OPEN_PROPERTY = id("flap_open");
export const ROOF_TENT_OCCUPIED_PROPERTY = id("occupied");

export const ROOF_TENT_OWNER_PROPERTY = id("roof_tent_owner");
export const ROOF_TENT_HOST_PROPERTY = id("host");
export const ROOF_TENT_OCCUPANT_PROPERTY = id("roof_tent_occupant");
export const ROOF_TENT_SPAWN_SETTERS_PROPERTY = id("roof_tent_spawn_setters");
export const ROOF_TENT_SPAWN_SET_BY_PROPERTY = id("roof_tent_spawn_set_by");
export const ROOF_TENT_CEILING_PROPERTY = id("roof_tent_ceiling");
export const ROOF_TENT_EXIT_PROPERTY = id("roof_tent_exit");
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
/** Seat hooks take `<tent or host id> <stand-in entity id>`. */
export const TEST_ROOF_TENT_OCCUPANT_SEAT_EVENT = /* @__PURE__ */ id(
  "test_roof_tent_occupant_seat",
);
export const TEST_ROOF_TENT_DRIVER_SEAT_EVENT = /* @__PURE__ */ id(
  "test_roof_tent_driver_seat",
);

export const ROOF_TENT_MENU_TITLE = "yasu_ride.message.roof_tent_menu";
export const ROOF_TENT_MENU_BUTTONS = {
  sleep: "yasu_ride.message.roof_tent_sleep",
  exit: "yasu_ride.message.roof_tent_exit",
} as const;
export const ROOF_TENT_SEATED_HINT = "yasu_ride.hint.roof_tent_seated";
export const ROOF_TENT_SNEAK_HINT = "yasu_ride.hint.roof_tent_sneak";
