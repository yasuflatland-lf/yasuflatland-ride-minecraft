import type { ItemReturn } from "../../../domain/shared/giveBack";
import type { PlayerId } from "../../../domain/shared/ids";

export interface ItemReturns<Id, Hitter = PlayerId | undefined> {
  itemReturnOf(id: Id, hitter: Hitter): ItemReturn | undefined;
  returnItem(itemReturn: ItemReturn): void;
}
