import type { ItemPayment } from "../../../application/shared/ports/itemPayment";
import { asPlayerId, type PlayerId } from "../../../domain/shared/ids";

export const TEST_PLACER: PlayerId = /* @__PURE__ */ asPlayerId("test-hook");

export function freeOfCharge<W extends ItemPayment>(world: W): W {
  return Object.create(world, { isCreative: { value: () => true } });
}
