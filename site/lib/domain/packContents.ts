import { type StructureId, structureId } from "./packLayout";
import type { PackName } from "./packName";
import type { StructureName } from "./structureName";
import type { StructureSize } from "./structureSize";

export type PackStructure = Readonly<{
  name: StructureName;
  size: StructureSize;
  bytes: Uint8Array;
}>;

export type PackContents = Readonly<{
  packName: PackName;
  structures: readonly PackStructure[];
}>;

export function structureIds(contents: PackContents): StructureId[] {
  return contents.structures.map(({ name }) =>
    structureId(contents.packName, name),
  );
}

export function duplicateIndexes(values: readonly string[]): number[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return values.flatMap((value, index) =>
    (counts.get(value) ?? 0) > 1 ? [index] : [],
  );
}
