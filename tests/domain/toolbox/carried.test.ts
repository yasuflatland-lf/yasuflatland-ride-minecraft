import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  type CarriedSlot,
  carriedIds,
  slotsOf,
} from "../../../src/domain/toolbox/carried";
import type { ToolItemId } from "../../../src/domain/toolbox/stock";

const toolId = fc.constantFrom(
  "yasu_ride:toolbox" as ToolItemId,
  "yasu_build:warp_block" as ToolItemId,
);
const stacks = fc.uniqueArray(
  fc.record({
    slot: fc.oneof(
      fc.integer({ min: 0, max: 35 }),
      fc.constant("offhand" as const),
    ),
    id: fc.oneof(toolId, fc.constant("minecraft:stone")),
    amount: fc.integer({ min: 1, max: 64 }),
  }),
  { selector: (stack) => stack.slot },
);

it("finds exactly the matching slots in stack order", async () => {
  await fc.assert(
    fc.property(stacks, toolId, (inventory, id) => {
      const expected: CarriedSlot[] = [];
      for (const stack of inventory) {
        if (stack.id === id) expected.push(stack.slot);
      }
      expect(slotsOf(inventory, id)).toEqual(expected);
    }),
  );
});

it("includes a carried ID exactly when it has a matching slot", async () => {
  await fc.assert(
    fc.property(stacks, toolId, (inventory, id) => {
      expect(carriedIds(inventory).has(id)).toBe(
        slotsOf(inventory, id).length > 0,
      );
    }),
  );
});
