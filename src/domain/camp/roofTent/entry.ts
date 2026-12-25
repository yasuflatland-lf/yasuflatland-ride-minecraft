import { ROOF_TENT_SPEC } from "../spec";

export function pressOutcome(press: {
  fromFoot: boolean;
  isOccupant: boolean;
  sneaking: boolean;
  atFoot: boolean;
  inReach: boolean;
}): "enter" | "menu" | "sneakHint" | "ignore" {
  if (press.fromFoot)
    return press.sneaking && press.atFoot ? "enter" : "ignore";
  if (press.isOccupant) return "menu";
  if (!press.inReach) return "ignore";
  return press.sneaking ? "enter" : "sneakHint";
}

export interface FootWatch {
  readonly disarmed: boolean;
  readonly hintedAt: number | undefined;
}

export const NEW_FOOT_WATCH: FootWatch = Object.freeze({
  disarmed: false,
  hintedAt: undefined,
});

export function disarm(watch: FootWatch): FootWatch {
  return { ...watch, disarmed: true };
}

export function pollFoot(
  watch: FootWatch,
  seen: {
    sneaking: boolean;
    riding: boolean;
    atAnyFoot: boolean;
    freeTentAtFoot: boolean;
    seesHint: boolean;
    tick: number;
  },
): { watch: FootWatch; effect: "enter" | "sneakHint" | "none" } {
  if ((!seen.sneaking || !seen.atAnyFoot) && watch.disarmed)
    watch = { ...watch, disarmed: false };
  if (seen.riding) return { watch, effect: "none" };
  if (!seen.sneaking) {
    if (
      seen.seesHint &&
      (watch.hintedAt === undefined ||
        seen.tick - watch.hintedAt >= ROOF_TENT_SPEC.entryHintTicks)
    )
      return { watch: { ...watch, hintedAt: seen.tick }, effect: "sneakHint" };
  } else if (!watch.disarmed && seen.atAnyFoot && seen.freeTentAtFoot)
    return { watch, effect: "enter" };
  return { watch, effect: "none" };
}
