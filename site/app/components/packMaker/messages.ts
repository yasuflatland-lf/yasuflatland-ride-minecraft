import type { IssueCode } from "../../../lib/application/packInput";
import { LIMITS } from "../../../lib/domain/limits";
import type { StructureSize } from "../../../lib/domain/structureSize";

const messages: Record<IssueCode, string | null> = {
  "packName.empty": null,
  "structures.empty": null,
  "packName.tooLong": "Use 32 characters or fewer.",
  "packName.invalidCharacters":
    "Start with a lowercase letter, then use lowercase letters, digits or underscores.",
  "packName.reserved": "This name is reserved. Choose another.",
  "structures.tooMany": `A pack holds up to ${LIMITS.maxStructures} structures. Remove some.`,
  "structures.totalTooLarge": "The files total more than 128 MB. Remove some.",
  "structure.name.empty": "Enter a name.",
  "structure.name.tooLong": "Use 64 characters or fewer.",
  "structure.name.invalidCharacters":
    "Use lowercase letters, digits, underscores or hyphens.",
  "structure.name.duplicate": "Another structure has this name.",
  "structure.file.wrongExtension": "Not a .mcstructure file.",
  "structure.file.tooLarge": "Larger than 32 MB.",
  "structure.file.unreadable": "This is not a readable structure file.",
};

export const OVERSIZE_NOTE = "Larger than 64x384x64. Minecraft may refuse it.";

export function messageFor(code: IssueCode): string | null {
  return messages[code];
}

const KiB = 1024;
const MiB = KiB * KiB;

export function formatBytes(n: number): string {
  return n < MiB
    ? `${Math.max(1, Math.ceil(n / KiB))} KB`
    : `${(n / MiB).toFixed(1)} MB`;
}

export function formatSize({ x, y, z }: StructureSize): string {
  return `${x}x${y}x${z}`;
}
