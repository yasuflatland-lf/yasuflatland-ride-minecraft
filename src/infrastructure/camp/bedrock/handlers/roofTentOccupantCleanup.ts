import { system, world } from "@minecraft/server";
import type { LeaveRoofTent } from "../../../../application/camp/leaveRoofTent";
import type { RoofTentOccupantWorld } from "../../../../application/camp/ports/roofTentOccupant";
import type { RoofTentId } from "../../../../domain/camp/ids";
import { keptClaim } from "../../../../domain/camp/roofTent/occupancy";
import { ROOF_TENT_SPEC } from "../../../../domain/camp/spec";
import { asPlayerId, type PlayerId } from "../../../../domain/shared/ids";
import { seconds, ticks } from "../../../../domain/shared/ticks";
import { playerById } from "../../../shared/players";

const RESTORE_SCAN_TICKS = ticks(20);
const ENTRY_GRACE_TICKS = ticks(10);
const MAX_RESEAT_ATTEMPTS = 40;
const OFFLINE_GRACE_TICKS = seconds(30);

export function registerRoofTentOccupantCleanup(
  leave: LeaveRoofTent,
  occupants: RoofTentOccupantWorld,
  loadedTents: () => readonly RoofTentId[] = () => [],
): (playerId: PlayerId, tentId: RoofTentId) => void {
  // Occupancy is persisted on the tent, but this map is not, so a script reload or
  // a server restart loses it. The scan below rebuilds it from the loaded tents.
  const tracked = new Map<
    PlayerId,
    {
      tentId: RoofTentId;
      released: boolean;
      offlineTicks: number;
      trackedTicks: number;
      reseatAttempts: number;
    }
  >();
  const track = (playerId: PlayerId, tentId: RoofTentId) => {
    if (tracked.get(playerId)?.tentId !== tentId)
      tracked.set(playerId, {
        tentId,
        released: false,
        offlineTicks: 0,
        trackedTicks: 0,
        reseatAttempts: 0,
      });
  };
  let ticks = 0;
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
    if (ticks++ % RESTORE_SCAN_TICKS === 0) restore();
    for (const [playerId, entry] of tracked) {
      if (occupants.occupantOf(entry.tentId) !== playerId) {
        occupants.reveal(playerId);
        tracked.delete(playerId);
        continue;
      }
      const player = playerById(playerId);
      if (!player?.isValid) {
        // A restored occupant may still be joining; only a long absence frees the tent.
        if (++entry.offlineTicks > OFFLINE_GRACE_TICKS) cleanup(playerId);
        continue;
      }
      entry.offlineTicks = 0;
      // Require release before another sneak so the entry gesture cannot eject.
      if (!player.isSneaking) entry.released = true;
      else if (entry.released) {
        cleanup(playerId);
        continue;
      }
      const seated = occupants.isSeated(playerId, entry.tentId);
      if (seated === undefined) continue;
      // A toggled mobile sneak button stays latched after the dismount press, so the
      // grace must not wait for a release: an unseated rider leaves after it.
      const inEntryGrace = entry.trackedTicks < ENTRY_GRACE_TICKS;
      if (
        seated &&
        entry.trackedTicks % ROOF_TENT_SPEC.concealRefreshTicks === 0
      )
        occupants.conceal(playerId);
      entry.trackedTicks++;
      if (!seated) {
        if (inEntryGrace && entry.reseatAttempts < MAX_RESEAT_ATTEMPTS) {
          entry.reseatAttempts++;
          occupants.moveInside(playerId, entry.tentId);
        } else cleanup(playerId);
      }
    }
  }, 1);
  return track;
}
