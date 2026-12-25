import type { RoofTentId } from "../../domain/camp/ids";
import { keptClaim } from "../../domain/camp/roofTent/occupancy";
import {
  NEW_OCCUPANT_WATCH,
  type OccupantWatch,
  watchOccupant,
} from "../../domain/camp/roofTent/occupantWatch";
import { ROOF_TENT_SPEC } from "../../domain/camp/spec";
import type { PlayerId } from "../../domain/shared/ids";
import type { LeaveRoofTent } from "./leaveRoofTent";
import type { RoofTentOccupantWorld } from "./ports/roofTentOccupant";
import type { RoofTentPlayers } from "./ports/roofTentPlayers";

export class WatchRoofTentOccupants {
  // Occupancy is persisted on the tent, but this map is not, so a script reload or
  // a server restart loses it. The scan below rebuilds it from the loaded tents.
  private readonly tracked = new Map<
    PlayerId,
    { tentId: RoofTentId; watch: OccupantWatch }
  >();
  private ticksUntilRestore: number | undefined;

  constructor(
    private readonly world: RoofTentOccupantWorld,
    private readonly leave: LeaveRoofTent,
    private readonly players: Pick<RoofTentPlayers, "isOnline" | "isSneaking">,
    private readonly loadedTents: () => readonly RoofTentId[],
  ) {}

  track(playerId: PlayerId, tentId: RoofTentId, freshEntry = false): void {
    // A menu exit and re-entry can both happen before the next watch tick.
    if (freshEntry || this.tracked.get(playerId)?.tentId !== tentId)
      this.tracked.set(playerId, { tentId, watch: NEW_OCCUPANT_WATCH });
  }

  private restore(): void {
    for (const tentId of this.loadedTents()) {
      this.world.syncCeiling(tentId);
      const occupant = this.world.occupantOf(tentId);
      if (occupant === undefined) continue;
      const entry = this.tracked.get(occupant);
      if (
        entry &&
        entry.tentId !== tentId &&
        this.world.occupantOf(entry.tentId) === occupant
      ) {
        const { keep, release } = keptClaim(
          entry.tentId,
          tentId,
          this.world.isSeated(occupant, tentId),
        );
        this.world.setOccupant(release, undefined);
        if (keep !== tentId) continue;
      }
      this.track(occupant, tentId);
    }
  }

  playerGone(playerId: PlayerId): void {
    const entry = this.tracked.get(playerId);
    if (!entry) return;
    this.tracked.delete(playerId);
    if (this.world.occupantOf(entry.tentId) === playerId)
      this.leave.execute({ playerId, tentId: entry.tentId });
    else this.world.reveal(playerId);
  }

  tick(): void {
    if (!this.ticksUntilRestore) {
      this.restore();
      this.ticksUntilRestore = ROOF_TENT_SPEC.restoreScanTicks;
    }
    this.ticksUntilRestore--;
    for (const [playerId, entry] of this.tracked) {
      const { tentId } = entry;
      const online = this.players.isOnline(playerId);
      const { watch, effect } = watchOccupant(entry.watch, {
        recorded: this.world.occupantOf(tentId) === playerId,
        online,
        sneaking: online && this.players.isSneaking(playerId),
        seated: this.world.isSeated(playerId, tentId),
      });
      if (watch) entry.watch = watch;
      if (effect === "drop") {
        this.world.reveal(playerId);
        this.tracked.delete(playerId);
      } else if (effect === "leave") this.playerGone(playerId);
      else if (effect === "reseat") this.world.reseat(playerId, tentId);
      else if (effect === "conceal") this.world.conceal(playerId);
    }
  }
}
