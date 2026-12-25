import { BUILD_SPEC } from "../spec";
import type { StructureName } from "./structureName";

export type AnnouncedState = Readonly<{
  names: readonly StructureName[];
  dropped: boolean;
}>;

export const EMPTY_ANNOUNCED: AnnouncedState = { names: [], dropped: false };

export function withAnnounced(
  state: AnnouncedState,
  names: readonly StructureName[],
): AnnouncedState {
  const kept = new Set(state.names);
  let dropped = state.dropped;
  for (const name of names) {
    if (kept.has(name)) continue;
    if (kept.size >= BUILD_SPEC.placerAnnouncedMemoryLimit) {
      dropped = true;
      break;
    }
    kept.add(name);
  }
  return {
    names: kept.size === state.names.length ? state.names : [...kept],
    dropped,
  };
}
