import { BUILD_SPEC } from "../spec";

export type AnnouncedNames = readonly string[];
export const EMPTY_ANNOUNCED_NAMES: AnnouncedNames = [];

export function withAnnounced(
  state: AnnouncedNames,
  names: readonly string[],
): Readonly<{ state: AnnouncedNames; dropped: boolean }> {
  const kept = new Set(state);
  let dropped = false;
  for (const name of names) {
    if (kept.has(name)) continue;
    if (kept.size >= BUILD_SPEC.placerAnnouncedMemoryLimit) {
      dropped = true;
      break;
    }
    kept.add(name);
  }
  return { state: kept.size === state.length ? state : [...kept], dropped };
}
