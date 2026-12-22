import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  defineEquipmentSwitch,
  EquipmentSwitchboard,
  equipmentBindings,
  nextEquipmentState,
} from "../../../../src/domain/vehicle/equipment/equipment";
import { equipmentRuleArbitrary } from "./equipmentRuleArbitrary";

describe("equipment switch state", () => {
  it("reports a prefixed message only for a declared state with feedback", async () => {
    await fc.assert(
      fc.property(fc.string(), fc.string(), (prefix, state) => {
        const labeled = defineEquipmentSwitch("switch", [state], prefix);
        expect(labeled.messageFor(state)).toBe(`${prefix}_${state}`);
        expect(labeled.messageFor(`${state}!`)).toBeUndefined();
        expect(
          defineEquipmentSwitch("switch", [state]).messageFor(state),
        ).toBeUndefined();
      }),
    );
  });

  it("rejects every switch and reports no state without controls", async () => {
    await fc.assert(
      fc.property(equipmentRuleArbitrary, (rule) => {
        const board = new EquipmentSwitchboard(rule, undefined);
        for (const item of rule.switches) {
          expect(board.switchEquipment(true, item, 0)).toBe(false);
          expect(board.forceEquipment(item, item.states[0])).toBe(false);
          expect(board.equipmentState(item)).toBeUndefined();
        }
      }),
    );
  });

  it("reads and writes only declared states through their own bindings", async () => {
    await fc.assert(
      fc.property(fc.string(), fc.string(), (on, off) => {
        fc.pre(on !== off);
        const equipmentSwitch = defineEquipmentSwitch("switch", [off, on]);
        const unbound = defineEquipmentSwitch("unbound", [off, on]);
        const extra = defineEquipmentSwitch("extra", [off, on]);
        let current = off;
        const switches = equipmentBindings(
          { switches: [equipmentSwitch, unbound] },
          [
            {
              switch: equipmentSwitch,
              get: () => current,
              set: (state) => {
                current = state;
              },
            },
            { switch: extra, get: () => off, set: () => {} },
          ],
        );
        expect(Object.isFrozen(switches)).toBe(true);
        const invalid = `${on}${off}invalid`;
        for (const [state, next] of [
          [off, on],
          [on, off],
        ] as const) {
          expect(switches.force(equipmentSwitch, state)).toBe(true);
          expect(switches.state(equipmentSwitch)).toBe(state);
          expect(switches.force(equipmentSwitch, invalid)).toBe(false);
          expect(current).toBe(state);
          for (const unsupported of [unbound, extra]) {
            expect(switches.state(unsupported)).toBeUndefined();
            expect(switches.force(unsupported, state)).toBe(false);
            expect(switches.cycle(unsupported)).toBe(false);
          }
          expect(switches.cycle(equipmentSwitch)).toBe(true);
          expect(current).toBe(next);
        }
      }),
    );
  });

  it("always advances to a member, starts at the first for missing states, and cycles back", async () => {
    await fc.assert(
      fc.property(equipmentRuleArbitrary, fc.string(), (rule, arbitrary) => {
        for (const equipmentSwitch of rule.switches) {
          expect(equipmentSwitch.states).toContain(
            nextEquipmentState(equipmentSwitch, arbitrary),
          );
          expect(nextEquipmentState(equipmentSwitch, undefined)).toBe(
            equipmentSwitch.states[0],
          );
          const unknown = `${equipmentSwitch.states.join("")}unknown`;
          expect(nextEquipmentState(equipmentSwitch, unknown)).toBe(
            equipmentSwitch.states[0],
          );
          for (const start of equipmentSwitch.states) {
            let state = start;
            const visited = new Set<string>();
            for (const _ of equipmentSwitch.states) {
              visited.add(state);
              state = nextEquipmentState(equipmentSwitch, state);
            }
            expect(visited).toEqual(new Set(equipmentSwitch.states));
            expect(state).toBe(start);
          }
          equipmentSwitch.states.forEach((state, index) => {
            expect(nextEquipmentState(equipmentSwitch, state)).toBe(
              equipmentSwitch.states[
                (index + 1) % equipmentSwitch.states.length
              ],
            );
          });
        }
      }),
    );
  });

  it("infers each binding's state type from its own switch", () => {
    const power = defineEquipmentSwitch("power", ["off", "on"]);
    const blade = defineEquipmentSwitch("blade", ["down", "up"]);
    const switches = equipmentBindings({ switches: [power, blade] }, [
      {
        switch: power,
        get: () => "off",
        set: (state) => {
          expectTypeOf(state).toEqualTypeOf<"off" | "on">();
        },
      },
      {
        switch: blade,
        get: () => "down",
        set: (state) => {
          expectTypeOf(state).toEqualTypeOf<"down" | "up">();
        },
      },
    ]);
    expectTypeOf(switches.state(blade)).toEqualTypeOf<
      "down" | "up" | undefined
    >();
    expect(switches.cycle(power)).toBe(true);
    expect(switches.cycle(blade)).toBe(true);
  });
});
