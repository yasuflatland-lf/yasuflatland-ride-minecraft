import { LIMITS } from "./limits";
import { err, ok, type Result } from "./result";

export type StructureName = string & { readonly __brand: "StructureName" };
export type StructureNameError = "empty" | "tooLong" | "invalidCharacters";

export function parseStructureName(
  raw: string,
): Result<StructureName, StructureNameError> {
  if (raw.length === 0) return err("empty");
  if (raw.length > LIMITS.structureNameMaxLength) return err("tooLong");
  if (!/^[a-z0-9_-]+$/.test(raw)) return err("invalidCharacters");
  return ok(raw as StructureName);
}

export function suggestStructureName(
  fileName: string,
  taken: ReadonlySet<string>,
): string {
  const name = fileName
    .replace(/\.mcstructure$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, LIMITS.structureNameMaxLength);
  if (/[a-z0-9]/.test(name)) return name;
  let n = 1;
  while (taken.has(`structure_${n}`)) n++;
  return `structure_${n}`;
}
