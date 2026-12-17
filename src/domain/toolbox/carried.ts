import type { ToolItemId } from "./stock";

export type CarriedSlot = number | "offhand";
export type CarriedStack = Readonly<{
  slot: CarriedSlot;
  id: string;
  amount: number;
}>;

export function slotsOf(
  stacks: readonly CarriedStack[],
  id: ToolItemId,
): readonly CarriedSlot[] {
  return stacks.filter((stack) => stack.id === id).map((stack) => stack.slot);
}

export function carriedIds(
  stacks: readonly CarriedStack[],
): ReadonlySet<string> {
  return new Set(stacks.map((stack) => stack.id));
}
