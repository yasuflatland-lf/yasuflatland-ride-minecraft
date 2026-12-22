import * as fc from "fast-check";
import { expect, it } from "vitest";
import { planPutAway } from "../../../src/domain/toolbox/putAway";
import type {
  ToolboxStock,
  ToolItemId,
} from "../../../src/domain/toolbox/stock";

const boxId = "yasu_ride:toolbox" as ToolItemId;
const stockIds = ["ride:suv", "build:wand", "build:warp_block", "ride:nav"];
const stockItem = (id: string) => ({
  id: id as ToolItemId,
  supply: "single" as const,
});
const stock = {
  vehicles: [stockItem("ride:suv")],
  building: [stockItem("build:wand")],
  warp: [stockItem("build:warp_block")],
  equipment: [stockItem("ride:nav")],
} satisfies ToolboxStock;

const slot = fc.oneof(
  fc.integer({ min: 0, max: 35 }),
  fc.constant("offhand" as const),
);
const inventory = fc.uniqueArray(
  fc
    .record({
      slot,
      id: fc.constantFrom(
        ...stockIds,
        boxId,
        "minecraft:stone",
        "camp:tent",
        "resort:chair",
      ),
      amount: fc.integer({ min: 1, max: 64 }),
    })
    .map((stack) => (stack.id === boxId ? { ...stack, amount: 1 } : stack)),
  { selector: (stack) => stack.slot },
);

it("clears only stock and spare toolboxes and counts every removed stock item", async () => {
  await fc.assert(
    fc.property(
      inventory,
      fc.option(slot, { nil: undefined }),
      (stacks, heldSlot) => {
        const { clear, count } = planPutAway(stacks, stock, {
          id: boxId,
          heldSlot,
        });
        const kept = stacks.filter((stack) => !clear.includes(stack.slot));
        const carriedStock = stacks.filter((stack) =>
          stockIds.includes(stack.id),
        );
        const boxes = stacks.filter((stack) => stack.id === boxId);
        const heldBox = boxes.find((stack) => stack.slot === heldSlot);

        expect(kept.filter((stack) => stockIds.includes(stack.id))).toEqual([]);
        expect(kept.filter((stack) => stack.id === boxId)).toEqual(
          boxes.length ? [heldBox ?? boxes[0]] : [],
        );
        expect(kept.filter((stack) => stack.id !== boxId)).toEqual(
          stacks.filter(
            (stack) => stack.id !== boxId && !stockIds.includes(stack.id),
          ),
        );
        expect(count).toBe(
          carriedStock.reduce((sum, stack) => sum + stack.amount, 0),
        );
      },
    ),
  );
});
