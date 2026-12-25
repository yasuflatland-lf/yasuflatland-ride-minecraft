import { BUILD_SPEC } from "../spec";
import type { StructureHandle } from "../structure/handle";
import type { StructureInfo } from "../structure/info";
import type { StructureName } from "./structureName";

export function pickerRows(
  input: Readonly<{
    engine: readonly StructureInfo[];
    announced: readonly StructureName[];
    typed: readonly StructureHandle[];
    resolve: (name: string) => StructureInfo | undefined;
  }>,
): StructureInfo[] {
  const engine = input.engine.slice(0, BUILD_SPEC.placerListLimit);
  const listed = new Set(engine.map((row) => row.name));
  function takeUnlisted(name: string): StructureInfo | undefined {
    const row = input.resolve(name);
    if (!row || listed.has(row.name)) return undefined;
    listed.add(row.name);
    return row;
  }

  const announced: StructureInfo[] = [];
  for (const name of [...input.announced].sort()) {
    if (announced.length === BUILD_SPEC.placerAnnouncedListLimit) break;
    const row = takeUnlisted(name);
    if (row) announced.push(row);
  }

  const typed: StructureInfo[] = [];
  for (const name of input.typed) {
    if (engine.length + typed.length === BUILD_SPEC.placerListLimit) break;
    if (listed.has(name)) continue;
    const row = takeUnlisted(name);
    if (row) typed.push(row);
  }

  const main = [...engine, ...announced];
  // Without announcements the engine rows keep the catalog's order.
  if (input.announced.length > 0) main.sort(byName);
  return [...main, ...typed];
}

function byName(a: StructureInfo, b: StructureInfo): number {
  if (a.name === b.name) return 0;
  return a.name < b.name ? -1 : 1;
}
