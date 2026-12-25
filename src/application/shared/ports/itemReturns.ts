import type { ItemReturn } from "../../../domain/shared/giveBack";

export interface ItemReturns<Id> {
  itemReturnOf(id: Id): ItemReturn | undefined;
  returnItem(itemReturn: ItemReturn): void;
}
