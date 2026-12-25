import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  formatBytes,
  formatSize,
  messageFor,
  notAddedMessage,
  OVERSIZE_NOTE,
} from "../../app/components/packMaker/messages";
import type { IssueCode } from "../../lib/application/packInput";
import { LIMITS } from "../../lib/domain/limits";

const MiB = 1024 * 1024;

it("hides only the empty pack name and empty list issues", () => {
  const visible = {
    "packName.empty": false,
    "packName.tooLong": true,
    "packName.invalidCharacters": true,
    "packName.reserved": true,
    "structures.empty": false,
    "structures.tooMany": true,
    "structures.totalTooLarge": true,
    "structure.name.empty": true,
    "structure.name.tooLong": true,
    "structure.name.invalidCharacters": true,
    "structure.name.duplicate": true,
    "structure.file.wrongExtension": true,
    "structure.file.tooLarge": true,
    "structure.file.unreadable": true,
  } satisfies Record<IssueCode, boolean>;
  for (const code of Object.keys(visible) as IssueCode[]) {
    if (visible[code]) expect(messageFor(code)).toMatch(/\S/);
    else expect(messageFor(code)).toBeNull();
  }
});

it("quotes the domain limits", () => {
  expect(messageFor("packName.tooLong")).toBe(
    `Use ${LIMITS.packNameMaxLength} characters or fewer.`,
  );
  expect(messageFor("structure.name.tooLong")).toBe(
    `Use ${LIMITS.structureNameMaxLength} characters or fewer.`,
  );
  expect(messageFor("structures.tooMany")).toBe(
    "A pack holds up to 100 structures. Remove some.",
  );
  expect(messageFor("structures.totalTooLarge")).toBe(
    `The files total more than ${LIMITS.maxTotalBytes / MiB} MB. Remove some.`,
  );
  expect(messageFor("structure.file.tooLarge")).toBe(
    `Larger than ${LIMITS.maxFileBytes / MiB} MB.`,
  );
  expect(OVERSIZE_NOTE).toBe(
    `Larger than ${formatSize(LIMITS.engineMaxSize)}. Minecraft may refuse it.`,
  );
});

it("formats file lengths and dimensions", () => {
  expect(formatBytes(0)).toBe("1 KB");
  expect(formatBytes(1)).toBe("1 KB");
  expect(formatBytes(30_720)).toBe("30 KB");
  expect(formatBytes(MiB - 1)).toBe("1024 KB");
  expect(formatBytes(MiB)).toBe("1.0 MB");
  expect(formatBytes(1_258_291)).toBe("1.2 MB");
  expect(formatSize({ x: 19, y: 10, z: 15 })).toBe("19x10x15");
});

it("rounds up below one MiB and rounds to the nearest tenth above it", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(fc.nat(MiB - 1), fc.integer({ min: MiB, max: 2 ** 32 })),
      (bytes) => {
        const text = formatBytes(bytes);
        if (bytes < MiB) {
          expect(text).toMatch(/^[1-9]\d* KB$/);
          const upper = Number.parseInt(text, 10) * 1024;
          expect(upper).toBeGreaterThanOrEqual(bytes);
          expect(upper - 1024).toBeLessThan(Math.max(bytes, 1));
        } else {
          expect(text).toMatch(/^\d+\.\d MB$/);
          expect(
            Math.abs(Number.parseFloat(text) - bytes / MiB),
          ).toBeLessThanOrEqual(0.05 + 1e-9);
        }
      },
    ),
    { examples: [[1_310_720], [1_835_008]] },
  );
});

it("preserves positive dimensions in axis order", async () => {
  const dimension = fc.integer({ min: 1 });
  await fc.assert(
    fc.property(dimension, dimension, dimension, (x, y, z) => {
      expect(formatSize({ x, y, z }).split("x").map(Number)).toEqual([x, y, z]);
    }),
  );
});

it.each([
  ["tooMany", `${LIMITS.maxStructures} structures`],
  ["totalTooLarge", `${LIMITS.maxTotalBytes / MiB} MB of files`],
] as const)("reports singular and plural omissions for %s", (reason, limit) => {
  expect(notAddedMessage({ reason, count: 1 })).toBe(
    `1 file was not added. A pack holds up to ${limit}.`,
  );
  expect(notAddedMessage({ reason, count: 3 })).toBe(
    `3 files were not added. A pack holds up to ${limit}.`,
  );
});
