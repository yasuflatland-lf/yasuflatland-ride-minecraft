import { system, world } from "@minecraft/server";
import type { LeaveRoofTent } from "../../../../application/camp/leaveRoofTent";
import type { RoofTentOccupantWorld } from "../../../../application/camp/ports/roofTentOccupant";
import type { RoofTentId } from "../../../../domain/camp/ids";
import { keptClaim } from "../../../../domain/camp/roofTent/occupancy";
import {
  NEW_OCCUPANT_WATCH,
  type OccupantWatch,
  watchOccupant,
} from "../../../../domain/camp/roofTent/occupantWatch";
import { ROOF_TENT_SPEC } from "../../../../domain/camp/spec";
import { asPlayerId, type PlayerId } from "../../../../domain/shared/ids";
import { playerById } from "../../../shared/players";

export function registerRoofTentOccupantCleanup(
  leave: LeaveRoofTent,
  occupants: RoofTentOccupantWorld,
  loadedTents: () => readonly RoofTentId[] = () => [],
): (playerId: PlayerId, tentId: RoofTentId) => void {
  // Occupancy is persisted on the tent, but this map is not, so a script reload or
  // a server restart loses it. The scan below rebuilds it from the loaded tents.
  const tracked = new Map<
    PlayerId,
    { tentId: RoofTentId; watch: OccupantWatch }
  >();
  const track = (playerId: PlayerId, tentId: RoofTentId) => {
    if (tracked.get(playerId)?.tentId !== tentId)
      tracked.set(playerId, { tentId, watch: NEW_OCCUPANT_WATCH });
  };
  let ticksUntilRestore: number | undefined;
  const restore = () => {
    for (const tentId of loadedTents()) {
      occupants.syncCeiling(tentId);
      const occupant = occupants.occupantOf(tentId);
      if (occupant === undefined) continue;
      const entry = tracked.get(occupant);
      if (entry && entry.tentId !== tentId) {
        const { keep, release } = keptClaim(
          entry.tentId,
          tentId,
          occupants.isSeated(occupant, tentId),
        );
        occupants.setOccupant(release, undefined);
        if (keep !== tentId) continue;
      }
      track(occupant, tentId);
    }
  };
  const cleanup = (playerId: PlayerId) => {
    const entry = tracked.get(playerId);
    if (!entry) return;
    tracked.delete(playerId);
    if (occupants.occupantOf(entry.tentId) === playerId)
      leave.execute({ playerId, tentId: entry.tentId });
    else occupants.reveal(playerId);
  };
  world.afterEvents.playerLeave.subscribe((ev) =>
    cleanup(asPlayerId(ev.playerId)),
  );
  world.afterEvents.entityDie.subscribe((ev) => {
    if (ev.deadEntity.typeId === "minecraft:player")
      cleanup(asPlayerId(ev.deadEntity.id));
  });
  world.afterEvents.playerDimensionChange.subscribe((ev) =>
    cleanup(asPlayerId(ev.player.id)),
  );
  system.runInterval(() => {
    if (!ticksUntilRestore) {
      restore();
      ticksUntilRestore = ROOF_TENT_SPEC.restoreScanTicks;
    }
    ticksUntilRestore--;
    for (const [playerId, entry] of tracked) {
      const { tentId } = entry;
      const player = playerById(playerId);
      const online = player?.isValid === true;
      const { watch, effect } = watchOccupant(entry.watch, {
        recorded: occupants.occupantOf(tentId) === playerId,
        online,
        sneaking: online && player.isSneaking,
        seated: occupants.isSeated(playerId, tentId),
      });
      if (watch) entry.watch = watch;
      if (effect === "drop") {
        occupants.reveal(playerId);
        tracked.delete(playerId);
      } else if (effect === "leave") cleanup(playerId);
      else if (effect === "reseat") occupants.moveInside(playerId, tentId);
      else if (effect === "conceal") occupants.conceal(playerId);
    }
  });
  return track;
}
