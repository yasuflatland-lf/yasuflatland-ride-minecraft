import type { RoofTentId } from "../../domain/camp/ids";
import { enter, releasedOnEntry } from "../../domain/camp/roofTent/occupancy";
import type { PlayerId } from "../../domain/shared/ids";
import type { RoofTentOccupantWorld } from "./ports/roofTentOccupant";

export class EnterRoofTent {
  constructor(private readonly world: RoofTentOccupantWorld) {}

  execute(cmd: { playerId: PlayerId; tentId: RoofTentId }): boolean {
    const occupant = this.world.occupantOf(cmd.tentId);
    if (enter({ occupant }, cmd.playerId) === undefined) {
      this.world.showMessage(cmd.playerId, "tent_occupied");
      return false;
    }
    for (const id of releasedOnEntry(
      cmd.tentId,
      this.world.occupiedBy(cmd.playerId),
    ))
      this.world.setOccupant(id, undefined);
    this.world.setOccupant(cmd.tentId, cmd.playerId);
    this.world.moveInside(cmd.playerId, cmd.tentId);
    this.world.conceal(cmd.playerId);
    return true;
  }
}
