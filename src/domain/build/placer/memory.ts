import { clamp } from "../../shared/vec";
import { FACINGS, type Facing } from "../rotation/facing";
import { BUILD_SPEC } from "../spec";

export type Placement = Readonly<{ front: Facing | undefined; lift: number }>;
export const DEFAULT_FRONT: Facing = "south";
export const DEFAULT_PLACEMENT: Placement = { front: undefined, lift: 0 };
export type PlacerMemoryState = readonly (Placement & {
  readonly name: string;
  readonly typed: boolean;
})[];
export const EMPTY_PLACER_MEMORY: PlacerMemoryState = [];

export function placementOf(state: PlacerMemoryState, name: string): Placement {
  const entry = state.find((e) => e.name === name);
  return entry ? { front: entry.front, lift: entry.lift } : DEFAULT_PLACEMENT;
}

export function withPlacement(
  state: PlacerMemoryState,
  name: string,
  placement: Placement,
): PlacerMemoryState {
  const typed = state.find((e) => e.name === name)?.typed ?? false;
  return updated(state, { ...placement, name, typed });
}

export function withTyped(
  state: PlacerMemoryState,
  name: string,
): PlacerMemoryState {
  return updated(state, { ...placementOf(state, name), name, typed: true });
}

export function typedNames(state: PlacerMemoryState): string[] {
  return state.filter((e) => e.typed).map((e) => e.name);
}

function updated(
  state: PlacerMemoryState,
  entry: PlacerMemoryState[number],
): PlacerMemoryState {
  return [entry, ...state.filter((e) => e.name !== entry.name)].slice(
    0,
    BUILD_SPEC.placerMemoryLimit,
  );
}

export function encodePlacerMemory(state: PlacerMemoryState): string {
  return JSON.stringify(
    state.map(({ name, front, lift, typed }) => [
      name,
      front ?? "",
      lift,
      typed ? 1 : 0,
      1,
    ]),
  );
}

export function decodePlacerMemory(raw: unknown): PlacerMemoryState {
  if (typeof raw !== "string") return EMPTY_PLACER_MEMORY;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY_PLACER_MEMORY;
  }
  if (!Array.isArray(parsed)) return EMPTY_PLACER_MEMORY;
  const entries: PlacerMemoryState[number][] = [];
  const seen = new Set<string>();
  for (const tuple of parsed) {
    if (!Array.isArray(tuple)) continue;
    const [name, front, lift, typed, version] = tuple;
    const unset = version === 1 ? front === "" : front === DEFAULT_FRONT;
    if (
      typeof name !== "string" ||
      !name ||
      seen.has(name) ||
      (!unset && !FACINGS.includes(front)) ||
      !Number.isInteger(lift)
    )
      continue;
    seen.add(name);
    entries.push({
      name,
      front: unset ? undefined : front,
      typed: typed === 1,
      lift: clamp(lift, -BUILD_SPEC.placeLiftLimit, BUILD_SPEC.placeLiftLimit),
    });
    if (entries.length === BUILD_SPEC.placerMemoryLimit) break;
  }
  return entries;
}
