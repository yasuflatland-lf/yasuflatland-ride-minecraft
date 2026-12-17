import { type CarriedSlot, type CarriedStack, slotsOf } from "./carried";
import type { ToolboxStock, ToolItemId } from "./stock";

export function planPutAway(
  stacks: readonly CarriedStack[],
  stock: ToolboxStock,
  box: { id: ToolItemId; heldSlot: CarriedSlot | undefined },
): { clear: readonly CarriedSlot[]; count: number } {
  const stockIds = new Set<string>(
    Object.values(stock).flatMap((items) => items.map((item) => item.id)),
  );
  const boxSlots = slotsOf(stacks, box.id);
  const keep = boxSlots.find((slot) => slot === box.heldSlot) ?? boxSlots[0];
  const clear: CarriedSlot[] = [];
  let count = 0;
  for (const stack of stacks) {
    if (stack.id === box.id) {
      if (stack.slot !== keep) clear.push(stack.slot);
    } else if (stockIds.has(stack.id)) {
      clear.push(stack.slot);
      count += stack.amount;
    }
  }
  return { clear, count };
}
