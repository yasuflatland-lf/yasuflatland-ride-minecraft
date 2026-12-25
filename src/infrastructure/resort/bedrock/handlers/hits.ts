import type { TakeBackParasol } from "../../../../application/resort/takeBackParasol";
import type { Repaint } from "../../../../application/shared/repaint";
import { asParasolId, type ParasolId } from "../../../../domain/resort/ids";
import { subscribeGearHits } from "../../../shared/gear/gearHits";
import { BEACH_PARASOL } from "../../identifiers";

export function registerParasolHits(
  takeBack: TakeBackParasol,
  repaint: Repaint<ParasolId>,
): void {
  subscribeGearHits({
    idOf: (entity) =>
      entity.typeId === BEACH_PARASOL ? asParasolId(entity.id) : undefined,
    onDye: ({ id, player, tick, paint }) =>
      repaint.execute({ entityId: id, playerId: player, tick, paint }),
    onHit: ({ id, player, tick }) => takeBack.execute({ id, player, tick }),
    defer: true,
  });
}
