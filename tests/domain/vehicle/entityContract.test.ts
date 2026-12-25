import { describe, expect, expectTypeOf, it } from "vitest";
import { PAINTS, paintEventName } from "../../../src/domain/shared/paint";
import {
  commandsFor,
  type PropertyValue,
  type RestoredOf,
} from "../../../src/domain/vehicle/entityContract";
import type { CAMPER_ENTITY } from "../../../src/domain/vehicle/kinds/camper/entity";
import {
  CAMPER_SAVED,
  type CamperRestored,
} from "../../../src/domain/vehicle/kinds/camper/saved";
import type { SPORTSBOAT_ENTITY } from "../../../src/domain/vehicle/kinds/sportsboat/entity";
import {
  TRANSFORMING_EVENTS,
  transformingProperties,
} from "../../../src/domain/vehicle/motion/transformingEntity";
import { CORE_EVENT_PREFIXES } from "../../support/coreContract";
import { testBank } from "../../support/transforming";

const TRACKS = {
  properties: { phase: { type: "int", range: [0, 2] } },
  events: [],
} as const;

const TRANSFORMING = {
  properties: transformingProperties(testBank(10)),
  events: TRANSFORMING_EVENTS,
};

describe("entity contract types (ADR 0055)", () => {
  it("maps each property spec to the value type it accepts", () => {
    expectTypeOf<
      PropertyValue<{ type: "float"; range: readonly [0, 1] }>
    >().toEqualTypeOf<number>();
    expectTypeOf<
      PropertyValue<{ type: "int"; range: readonly [0, 2] }>
    >().toEqualTypeOf<number>();
    expectTypeOf<PropertyValue<{ type: "bool" }>>().toEqualTypeOf<boolean>();
    expectTypeOf<
      PropertyValue<{ type: "enum"; values: readonly ["a", "b"] }>
    >().toEqualTypeOf<"a" | "b">();
  });

  it("rejects a value that does not match the property spec", () => {
    const k = commandsFor<typeof TRACKS>();
    // @ts-expect-error phase is an int
    k.property("phase", true);
    // @ts-expect-error phase is an int
    k.property("phase", "0");
    const t = commandsFor<typeof TRANSFORMING>();
    // @ts-expect-error bank is a float
    t.property("bank", true);
    // @ts-expect-error gear_down is a bool
    t.property("gear_down", "car");
    // @ts-expect-error not a form
    t.property("form", "boat");
    const b = commandsFor<typeof SPORTSBOAT_ENTITY>();
    // @ts-expect-error docked is a bool
    b.property("docked", 0.5);
    // @ts-expect-error unknown event
    b.event("gravity_on");
    // @ts-expect-error not declared
    b.property("headlights", true);
  });

  it("accepts camper saved keys through the camper restore type", () => {
    const r: CamperRestored = {};
    // @ts-expect-error misspelt key
    expect(r.dokced).toBeUndefined();
    // @ts-expect-error not in the camper's list
    const bad: CamperRestored = { trim: 1 };
    expect(bad).toEqual({ trim: 1 });
    expectTypeOf<keyof RestoredOf<typeof CAMPER_ENTITY>>()
      .extract<(typeof CAMPER_SAVED)[keyof typeof CAMPER_SAVED]>()
      .toBeNever();
    expectTypeOf<keyof RestoredOf<typeof SPORTSBOAT_ENTITY>>()
      .extract<(typeof CAMPER_SAVED)[keyof typeof CAMPER_SAVED]>()
      .toBeNever();
    const good: CamperRestored = {
      form: "car",
      docked: true,
      door: 1,
      [CAMPER_SAVED.laid]: true,
      [CAMPER_SAVED.doorOpen]: false,
    };
    expect(good.door).toBe(1);
  });

  it("builds the commands a contract declares", () => {
    expect(commandsFor<typeof TRACKS>().property("phase", 2)).toEqual({
      type: "setProperty",
      name: "phase",
      value: 2,
    });
    const camper = commandsFor<typeof CAMPER_ENTITY>();
    expect(camper.property("door", 0.5)).toEqual({
      type: "setProperty",
      name: "door",
      value: 0.5,
    });
    expect(camper.event("dock")).toEqual({
      type: "triggerEvent",
      name: "dock",
    });
  });
});

describe("reserved core names (ADR 0055)", () => {
  it.each(PAINTS)(
    "names the paint event of %s under a core prefix",
    (paint) => {
      const name = paintEventName(paint);
      expect(
        CORE_EVENT_PREFIXES.some((prefix) => name.startsWith(prefix)),
      ).toBe(true);
      expect(name.endsWith(paint)).toBe(true);
    },
  );
});
