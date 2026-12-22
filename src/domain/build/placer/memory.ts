import { clamp } from "../../shared/vec";
import { FACINGS, type Facing } from "../rotation/facing";
import { BUILD_SPEC } from "../spec";

export type Placement = Readonly<{ front: Facing; lift: number }>;
export const DEFAULT_PLACEMENT: Placement = { front: "south", lift: 0 };
export type PlacerMemoryState = readonly (Placement & {
  readonly name: string;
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
  return [
    { ...placement, name },
    ...state.filter((e) => e.name !== name),
  ].slice(0, BUILD_SPEC.placerMemoryLimit);
}

export function encodePlacerMemory(state: PlacerMemoryState): string {
  return JSON.stringify(
    state.map(({ name, front, lift }) => [name, front, lift]),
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
  const entries: (Placement & { name: string })[] = [];
  const seen = new Set<string>();
  for (const tuple of parsed) {
    if (!Array.isArray(tuple)) continue;
    const [name, front, lift] = tuple;
    if (
      typeof name !== "string" ||
      !name ||
      seen.has(name) ||
      !FACINGS.includes(front) ||
      !Number.isInteger(lift)
    )
      continue;
    seen.add(name);
    entries.push({
      name,
      front,
      lift: clamp(lift, -BUILD_SPEC.placeLiftLimit, BUILD_SPEC.placeLiftLimit),
    });
    if (entries.length === BUILD_SPEC.placerMemoryLimit) break;
  }
  return entries;
}
