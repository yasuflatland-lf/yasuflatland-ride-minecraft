import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  asToolItemId,
  defineStock,
  itemsToGive,
  type Supply,
  stockOf,
  TOOLBOX_GROUPS,
} from "../../../src/domain/toolbox/stock";

const item = (id: string, supply: Supply = "single") => ({
  id: asToolItemId(id),
  supply,
});

it("preserves group and item order and resupplies only vehicles and warp blocks", async () => {
  const list = fc.uniqueArray(fc.string(), { minLength: 1 });
  await fc.assert(
    fc.property(
      fc.record({
        vehicles: list,
        building: list,
        warpTool: fc.string(),
        warpBlock: fc.string(),
        equipment: list,
      }),
      (raw) => {
        const ids = {
          vehicles: raw.vehicles.map((id) => `v:${id}`),
          building: raw.building.map((id) => `b:${id}`),
          warpTool: `tool:${raw.warpTool}`,
          warpBlock: `block:${raw.warpBlock}`,
          equipment: raw.equipment.map((id) => `e:${id}`),
        };
        const { vehicles, building, warpTool, warpBlock, equipment } = ids;
        const stock = stockOf(ids);
        expect(Object.keys(stock)).toEqual(TOOLBOX_GROUPS);
        expect(
          Object.values(stock).map((group) => group.map((entry) => entry.id)),
        ).toEqual([vehicles, building, [warpTool, warpBlock], equipment]);
        const repeat = new Set([...vehicles, warpBlock]);
        for (const entry of Object.values(stock).flat())
          expect(entry.supply).toBe(repeat.has(entry.id) ? "each" : "single");
      },
    ),
  );
});

const groups = {
  vehicles: [item("v")],
  building: [item("b")],
  warp: [item("w")],
  equipment: [item("e")],
};

it("keeps each and missing single items in their original order", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          carried: fc.boolean(),
          supply: fc.constantFrom("each", "single"),
        }),
      ),
      (rows) => {
        const items = rows.map(({ supply }, index) =>
          item(String(index), supply),
        );
        const carried = new Set(
          rows.flatMap((row, index) => (row.carried ? [String(index)] : [])),
        );
        const result = itemsToGive(items, carried);
        let next = 0;
        for (const entry of items) {
          if (entry.supply === "single" && carried.has(entry.id))
            expect(result).not.toContain(entry.id);
          else expect(result[next++]).toBe(entry.id);
        }
        expect(result).toHaveLength(next);
      },
    ),
  );
});

it("rejects empty groups and repeated IDs within or across groups", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...TOOLBOX_GROUPS),
      fc.constantFrom(...TOOLBOX_GROUPS),
      (group, other) => {
        expect(() => defineStock({ ...groups, [group]: [] })).toThrow(/Empty/);
        expect(() =>
          defineStock({
            ...groups,
            [group]: [...groups[group], ...groups[other]],
          }),
        ).toThrow(/Duplicate/);
      },
    ),
  );
});

it("freezes the stock, groups and items", () => {
  const stock = defineStock(groups);
  expect(Object.isFrozen(stock)).toBe(true);
  for (const group of TOOLBOX_GROUPS) {
    expect(Object.isFrozen(stock[group])).toBe(true);
    expect(stock[group].every(Object.isFrozen)).toBe(true);
  }
});
