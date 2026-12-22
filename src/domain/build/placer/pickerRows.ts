import { BUILD_SPEC } from "../spec";
import type { StructureHandle } from "../structure/handle";
import type { StructureInfo } from "../structure/info";

export function pickerRows(
  input: Readonly<{
    engine: readonly StructureInfo[];
    announced: readonly string[];
    typed: readonly StructureHandle[];
    resolve: (name: string) => StructureInfo | undefined;
  }>,
): StructureInfo[] {
  const entries = input.engine.slice(0, BUILD_SPEC.placerListLimit);
  const engineCount = entries.length;
  const seen = new Set(entries.map((e) => e.name));
  if (input.announced.length > 0) {
    for (const name of [...input.announced].sort()) {
      const info = input.resolve(name);
      if (!info || seen.has(info.name)) continue;
      entries.push(info);
      seen.add(info.name);
      if (entries.length - engineCount === BUILD_SPEC.placerAnnouncedListLimit)
        break;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  let typedSlots = BUILD_SPEC.placerListLimit - engineCount;
  for (const name of input.typed) {
    if (typedSlots === 0) break;
    if (seen.has(name)) continue;
    const info = input.resolve(name);
    if (!info || seen.has(info.name)) continue;
    entries.push(info);
    seen.add(info.name);
    typedSlots--;
  }
  return entries;
}
