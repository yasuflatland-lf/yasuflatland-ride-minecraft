import type { PackName } from "./packName";
import type { StructureName } from "./structureName";

export type StructureId = string & { readonly __brand: "StructureId" };

export function structureId(pack: PackName, name: StructureName): StructureId {
  return `${pack}:${name}` as StructureId;
}

export function structurePath(pack: PackName, name: StructureName): string {
  return `structures/${pack}/${name}.mcstructure`;
}
