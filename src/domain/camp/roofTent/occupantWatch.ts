import { ROOF_TENT_SPEC } from "../spec";

export interface OccupantWatch {
  readonly released: boolean;
  readonly trackedTicks: number;
}

export const NEW_OCCUPANT_WATCH: OccupantWatch = Object.freeze({
  released: false,
  trackedTicks: 0,
});

export interface OccupantSighting {
  readonly recorded: boolean;
  readonly online: boolean;
  readonly sneaking: boolean;
  /** An unloaded tent cannot report whether the occupant is seated. */
  readonly seated: boolean | undefined;
}

export type WatchEffect = "drop" | "leave" | "reseat" | "conceal" | "none";

export function watchOccupant(
  watch: OccupantWatch,
  seen: OccupantSighting,
): { readonly watch: OccupantWatch | undefined; readonly effect: WatchEffect } {
  if (!seen.recorded) return { watch: undefined, effect: "drop" };
  if (!seen.online) return { watch: undefined, effect: "leave" };

  // Require release before another sneak so the entry gesture cannot eject.
  if (seen.sneaking && watch.released)
    return { watch: undefined, effect: "leave" };
  const released = watch.released || !seen.sneaking;
  const { trackedTicks } = watch;
  if (seen.seated === undefined)
    return {
      watch: Object.freeze({ released, trackedTicks }),
      effect: "none",
    };

  // A toggled mobile sneak button stays latched after the dismount press, so the
  // grace must not wait for a release: an unseated rider leaves after it.
  if (!seen.seated && trackedTicks >= ROOF_TENT_SPEC.entryGraceTicks)
    return { watch: undefined, effect: "leave" };

  const next = Object.freeze({
    released,
    trackedTicks: trackedTicks + 1,
  });
  if (!seen.seated) return { watch: next, effect: "reseat" };
  const refresh = trackedTicks % ROOF_TENT_SPEC.concealRefreshTicks === 0;
  return { watch: next, effect: refresh ? "conceal" : "none" };
}
