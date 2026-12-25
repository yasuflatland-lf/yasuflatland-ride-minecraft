import * as fc from "fast-check";
import { expect, it } from "vitest";
import { admitFiles, type FileMeta } from "../../lib/application/fileAdmission";
import { packInputSchema } from "../../lib/application/packInput";
import { LIMITS } from "../../lib/domain/limits";

const file = fc.record({
  fileName: fc.oneof(
    fc.string(),
    fc.constantFrom("a.mcstructure", "B.MCSTRUCTURE"),
  ),
  byteLength: fc.oneof(
    fc.nat(LIMITS.maxTotalBytes * 2),
    fc.constantFrom(
      0,
      1,
      LIMITS.maxFileBytes,
      LIMITS.maxFileBytes + 1,
      LIMITS.maxTotalBytes,
      LIMITS.maxTotalBytes + 1,
    ),
  ),
});
const total = (files: readonly FileMeta[]) =>
  files.reduce((sum, f) => sum + f.byteLength, 0);
const small = { fileName: "a.mcstructure", byteLength: 1 };
const rows = fc.oneof(
  fc
    .array(file)
    .filter(
      (files) =>
        total(files) <= LIMITS.maxTotalBytes &&
        files.length <= LIMITS.maxStructures,
    ),
  fc
    .nat(LIMITS.maxStructures)
    .map((length) => Array<FileMeta>(length).fill(small)),
);
const batch = fc.array(file);

it("keeps existing and admitted rows within both limits", async () => {
  await fc.assert(
    fc.property(rows, batch, (existing, incoming) => {
      const { read } = admitFiles(existing, incoming);
      const all = [...existing, ...incoming.slice(0, read.length)];
      expect(all.length).toBeLessThanOrEqual(LIMITS.maxStructures);
      expect(total(all)).toBeLessThanOrEqual(LIMITS.maxTotalBytes);
    }),
  );
});

it("stops at the first violation and counts the entire remaining batch", async () => {
  await fc.assert(
    fc.property(rows, batch, (existing, incoming) => {
      const { read, notAdded } = admitFiles(existing, incoming);
      if (!notAdded) {
        expect(read).toHaveLength(incoming.length);
        return;
      }
      expect(notAdded.count).toBeGreaterThan(0);
      expect(notAdded.count).toBe(incoming.length - read.length);
      const next = [...existing, ...incoming.slice(0, read.length + 1)];
      if (next.length > LIMITS.maxStructures)
        expect(notAdded.reason).toBe("tooMany");
      else {
        expect(notAdded.reason).toBe("totalTooLarge");
        expect(total(next)).toBeGreaterThan(LIMITS.maxTotalBytes);
      }
    }),
    {
      examples: [
        [
          Array(LIMITS.maxStructures).fill(small),
          [{ ...small, byteLength: LIMITS.maxTotalBytes }],
        ],
        [[], [{ ...small, byteLength: LIMITS.maxTotalBytes + 1 }, small]],
      ],
    },
  );
});

it("skips reads exactly for the schema's extension and file size errors", async () => {
  await fc.assert(
    fc.property(rows, batch, (existing, incoming) => {
      const { read } = admitFiles(existing, incoming);
      read.forEach((flag, i) => {
        const result = packInputSchema.safeParse({
          packName: "pack",
          structures: [{ ...incoming[i], name: "a", bytes: new Uint8Array() }],
        });
        const skip = result.error?.issues.some(
          ({ message }) =>
            message === "structure.file.wrongExtension" ||
            message === "structure.file.tooLarge",
        );
        expect(flag).toBe(!skip);
      });
    }),
  );
});

it("admits only the first 100 of 101 small files", () => {
  expect(admitFiles([], Array(101).fill(small))).toEqual({
    read: Array(100).fill(true),
    notAdded: { count: 1, reason: "tooMany" },
  });
});
