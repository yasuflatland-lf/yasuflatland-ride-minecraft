import { z } from "zod";
import { LIMITS } from "../domain/limits";
import {
  duplicateIndexes,
  type PackContents,
  type PackStructure,
} from "../domain/packContents";
import { type PackNameError, parsePackName } from "../domain/packName";
import { readStructureSize } from "../domain/structureFile";
import {
  parseStructureName,
  type StructureNameError,
} from "../domain/structureName";

export type RawStructure = Readonly<{
  fileName: string;
  byteLength: number;
  bytes: Uint8Array;
  name: string;
}>;

export type RawPackInput = Readonly<{
  packName: string;
  structures: readonly RawStructure[];
}>;

export type IssueCode =
  | `packName.${PackNameError}`
  | "structures.empty"
  | "structures.tooMany"
  | "structures.totalTooLarge"
  | `structure.name.${StructureNameError}`
  | "structure.name.duplicate"
  | "structure.file.wrongExtension"
  | "structure.file.tooLarge"
  | "structure.file.unreadable";

export const packInputSchema = z.transform<RawPackInput, PackContents>(
  (input, ctx) => {
    function issue(message: IssueCode, ...path: (string | number)[]) {
      ctx.addIssue({ code: "custom", message, path });
    }

    const packName = parsePackName(input.packName);
    if (!packName.ok) issue(`packName.${packName.error}`, "packName");

    const rows = input.structures;
    if (!rows.length) issue("structures.empty", "structures");
    if (rows.length > LIMITS.maxStructures)
      issue("structures.tooMany", "structures");
    const total = rows.reduce((sum, row) => sum + row.byteLength, 0);
    if (total > LIMITS.maxTotalBytes)
      issue("structures.totalTooLarge", "structures");

    const duplicates = new Set(duplicateIndexes(rows.map((row) => row.name)));
    const structures: PackStructure[] = [];
    rows.forEach((row, i) => {
      const name = parseStructureName(row.name);
      if (!name.ok)
        issue(`structure.name.${name.error}`, "structures", i, "name");
      else if (duplicates.has(i))
        issue("structure.name.duplicate", "structures", i, "name");

      if (!row.fileName.toLowerCase().endsWith(".mcstructure")) {
        issue("structure.file.wrongExtension", "structures", i, "file");
      } else if (row.byteLength > LIMITS.maxFileBytes) {
        issue("structure.file.tooLarge", "structures", i, "file");
      } else {
        const size = readStructureSize(row.bytes);
        if (!size.ok)
          issue("structure.file.unreadable", "structures", i, "file");
        else if (name.ok)
          structures.push({
            name: name.value,
            size: size.value,
            bytes: row.bytes,
          });
      }
    });
    if (!packName.ok || ctx.issues.length) return z.NEVER;
    return { packName: packName.value, structures };
  },
);
