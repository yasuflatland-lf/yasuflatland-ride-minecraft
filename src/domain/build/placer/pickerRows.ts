import { BUILD_SPEC } from "../spec";
import type { StructureHandle } from "../structure/handle";
import type { StructureInfo } from "../structure/info";

export function pickerRows(
  input: Readonly<{
    engine: readonly StructureInfo[];
    typed: readonly StructureHandle[];
    resolve: (name: string) => StructureInfo | undefined;
  }>,
): StructureInfo[] {
  const entries = input.engine.slice(0, BUILD_SPEC.placerListLimit);
  if (entries.length === BUILD_SPEC.placerListLimit) return entries;
  const seen = new Set(entries.map((e) => e.name));
  for (const name of input.typed) {
    if (seen.has(name)) continue;
    const info = input.resolve(name);
    if (!info || seen.has(info.name)) continue;
    entries.push(info);
    seen.add(info.name);
    if (entries.length === BUILD_SPEC.placerListLimit) break;
  }
  return entries;
}
