import { BUILD_SPEC } from "../spec";
import type { StructureHandle } from "../structure/handle";
import type { StructureInfo } from "../structure/info";
import { packOf, type StructureName } from "./structureName";

type PickerInput = Readonly<{
  engine: readonly StructureInfo[];
  announced: readonly StructureName[];
  typed: readonly StructureHandle[];
  resolve: (name: string) => StructureInfo | undefined;
}>;

export type PickerFirstStep = Readonly<{
  packs: readonly string[];
  direct: readonly StructureInfo[];
  typed: readonly StructureInfo[];
}>;

export function pickerFirstStep(input: PickerInput): PickerFirstStep {
  const announced = new Set<string>(input.announced);
  const packs = [...new Set(input.announced.map(packOf))]
    .sort()
    .slice(0, BUILD_SPEC.placerPackListLimit);
  const inPack = (name: string) => packs.includes(packOf(name));
  const direct = input.engine
    .filter((row) => !inPack(row.name))
    .sort(byName)
    .slice(0, BUILD_SPEC.placerListLimit);
  const listed = new Set<string>(direct.map((row) => row.name));
  const typed: StructureInfo[] = [];
  for (const name of input.typed) {
    if (direct.length + typed.length === BUILD_SPEC.placerListLimit) break;
    if (listed.has(name) || inPack(name) || announced.has(name)) continue;
    const row = input.resolve(name);
    if (!row || listed.has(row.name) || inPack(row.name)) continue;
    listed.add(row.name);
    typed.push(row);
  }
  return { packs, direct, typed };
}

export function packRows(input: PickerInput, pack: string): StructureInfo[] {
  const engine = new Map<string, StructureInfo>();
  for (const row of input.engine) {
    if (packOf(row.name) === pack) engine.set(row.name, row);
  }
  const candidates = new Set(engine.keys());
  for (const name of input.announced) {
    if (packOf(name) === pack) candidates.add(name);
  }
  const rows = new Map<string, StructureInfo>();
  for (const name of [...candidates].sort((a, b) =>
    compare(fullId(a), fullId(b)),
  )) {
    if (rows.size === BUILD_SPEC.placerAnnouncedListLimit) break;
    if (rows.has(name)) continue;
    const row = engine.get(name) ?? input.resolve(name);
    if (row) rows.set(row.name, row);
  }
  return [...rows.values()].sort(byName);
}

// Bedrock resolves bare names under mystructure (ADR 0272). Order by the
// resulting ID before the lookup limit can exclude a row.
function fullId(name: string): string {
  return name.includes(":") ? name : `${packOf(name)}:${name}`;
}

function compare(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function byName(a: StructureInfo, b: StructureInfo): number {
  return compare(a.name, b.name);
}
