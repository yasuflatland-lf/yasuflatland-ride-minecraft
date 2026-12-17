import type { ToolboxStock } from "./stock";

export type CarriedSlot = number | "offhand";
export type CarriedStack = Readonly<{
  slot: CarriedSlot;
  id: string;
  amount: number;
}>;

export function planPutAway(
  stacks: readonly CarriedStack[],
  stock: ToolboxStock,
  box: { id: string; heldSlot: CarriedSlot | undefined },
): { clear: readonly CarriedSlot[]; count: number } {
  const stockIds = new Set<string>(
    Object.values(stock).flatMap((items) => items.map((item) => item.id)),
  );
  const boxes = stacks.filter((stack) => stack.id === box.id);
  const keep = boxes.find((stack) => stack.slot === box.heldSlot) ?? boxes[0];
  const clear: CarriedSlot[] = [];
  let count = 0;
  for (const stack of stacks) {
    if (stack.id === box.id) {
      if (stack.slot !== keep?.slot) clear.push(stack.slot);
    } else if (stockIds.has(stack.id)) {
      clear.push(stack.slot);
      count += stack.amount;
    }
  }
  return { clear, count };
}
