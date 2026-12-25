import type { Brand } from "../../shared/ids";
import { BUILD_SPEC } from "../spec";

export type StructureName = Brand<string, "StructureName">;

export const RESERVED_STRUCTURE_NAMESPACES = [
  "yasu_build",
  "yasu_ride",
] as const;

export function packOf(name: string): string {
  const separator = name.indexOf(":");
  return separator < 0 ? "mystructure" : name.slice(0, separator);
}

export function parseStructureName(raw: string): StructureName | undefined {
  const name = raw.trim();
  if (!name || name.length > BUILD_SPEC.placerNameMaxLength) return undefined;
  return name as StructureName;
}

export function isReservedStructureName(name: StructureName): boolean {
  return RESERVED_STRUCTURE_NAMESPACES.some((namespace) =>
    name.startsWith(`${namespace}:`),
  );
}

export function borrowableStructureName(
  raw: string,
): StructureName | undefined {
  const name = parseStructureName(raw);
  return name && !isReservedStructureName(name) ? name : undefined;
}
