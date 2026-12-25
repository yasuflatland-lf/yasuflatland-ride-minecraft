import type { HitRule } from "../../domain/shared/hitCounter";
import type { PlayerId } from "../../domain/shared/ids";
import type { ItemReturns } from "./ports/itemReturns";
import { TakeBackByHits } from "./takeBackByHits";

interface GearTakeBackParts<
  Id,
  Player extends PlayerId | undefined,
  Reason extends string,
> {
  rule: HitRule;
  returns: ItemReturns<Id, Player>;
  remove(id: Id): void;
  showHitsLeft(id: Id, player: PlayerId, hitsLeft: number): void;
  showTaken?(player: PlayerId): void;
  key?(id: Id): string;
  refusal?(id: Id): Reason | undefined;
  showRefusal?(player: PlayerId, reason: Reason): void;
  release?(id: Id): void;
}

export function gearTakeBack<
  Id,
  Player extends PlayerId | undefined = PlayerId | undefined,
  Reason extends string = never,
>(
  parts: GearTakeBackParts<Id, Player, Reason>,
): TakeBackByHits<Id, Player, Reason> {
  return new TakeBackByHits({
    rule: parts.rule,
    key: parts.key,
    refusal: parts.refusal,
    showRefusal: parts.showRefusal,
    itemReturnOf: (id, player) => parts.returns.itemReturnOf(id, player),
    returnItem: (itemReturn) => parts.returns.returnItem(itemReturn),
    release: parts.release,
    remove: parts.remove,
    feedback: {
      remaining: parts.showHitsLeft,
      taken: parts.showTaken && ((_id, player) => parts.showTaken?.(player)),
    },
  });
}
