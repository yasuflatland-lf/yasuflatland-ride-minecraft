import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  defineStock,
  itemsToGive,
  type Supply,
  TOOLBOX_GROUPS,
  type ToolItemId,
} from "../../../src/domain/toolbox/stock";

const item = (id: string, supply: Supply = "single") => ({
  id: id as ToolItemId,
  supply,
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
