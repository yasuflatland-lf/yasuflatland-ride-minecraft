import type { NotAdded } from "../../../lib/application/fileAdmission";
import type { IssueCode } from "../../../lib/application/packInput";
import { LIMITS } from "../../../lib/domain/limits";
import type { StructureSize } from "../../../lib/domain/structureSize";

const KiB = 1024;
const MiB = KiB * KiB;

const messages: Record<IssueCode, string | null> = {
  "packName.empty": null,
  "structures.empty": null,
  "packName.tooLong": `Use ${LIMITS.packNameMaxLength} characters or fewer.`,
  "packName.invalidCharacters":
    "Start with a lowercase letter, then use lowercase letters, digits or underscores.",
  "packName.reserved": "This name is reserved. Choose another.",
  "structures.tooMany": `A pack holds up to ${LIMITS.maxStructures} structures. Remove some.`,
  "structures.totalTooLarge": `The files total more than ${LIMITS.maxTotalBytes / MiB} MB. Remove some.`,
  "structure.name.empty": "Enter a name.",
  "structure.name.tooLong": `Use ${LIMITS.structureNameMaxLength} characters or fewer.`,
  "structure.name.invalidCharacters":
    "Use lowercase letters, digits, underscores or hyphens.",
  "structure.name.duplicate": "Another structure has this name.",
  "structure.file.wrongExtension": "Not a .mcstructure file.",
  "structure.file.tooLarge": `Larger than ${LIMITS.maxFileBytes / MiB} MB.`,
  "structure.file.unreadable": "This is not a readable structure file.",
};

export const OVERSIZE_NOTE = `Larger than ${formatSize(LIMITS.engineMaxSize)}. Minecraft may refuse it.`;

export function notAddedMessage({ count, reason }: NotAdded): string {
  const subject = count === 1 ? "1 file was" : `${count} files were`;
  const limit =
    reason === "tooMany"
      ? `${LIMITS.maxStructures} structures`
      : `${LIMITS.maxTotalBytes / MiB} MB of files`;
  return `${subject} not added. A pack holds up to ${limit}.`;
}

export function messageFor(code: IssueCode): string | null {
  return messages[code];
}

export function formatBytes(n: number): string {
  return n < MiB
    ? `${Math.max(1, Math.ceil(n / KiB))} KB`
    : `${(n / MiB).toFixed(1)} MB`;
}

export function formatSize({ x, y, z }: StructureSize): string {
  return `${x}x${y}x${z}`;
}
