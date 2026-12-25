import { TABLE_SPEC } from "../../domain/camp/spec";
import type { TableId } from "../../domain/camp/table";
import type { PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import type { TableWorld } from "./ports/table";

export class HitTable {
  private readonly takeBack;

  constructor(private readonly world: TableWorld) {
    this.takeBack = gearTakeBack<
      TableId,
      PlayerId | undefined,
      "somethingOnTop"
    >({
      rule: TABLE_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.removeTable(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      refusal: (id) =>
        this.world.itemsOnTable(id) > 0 ? "somethingOnTop" : undefined,
      showRefusal: (player) => this.world.showOvenOnTop(player),
    });
  }

  execute(cmd: {
    tableId: TableId;
    tick: number;
    playerId?: PlayerId;
  }): boolean {
    return this.takeBack.hit(cmd.tableId, cmd.tick, cmd.playerId) === "taken";
  }
}
