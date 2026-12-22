import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import {
  type IssueCode,
  packInputSchema,
  type RawPackInput,
  type RawStructure,
} from "../../lib/application/packInput";
import { LIMITS } from "../../lib/domain/limits";
import type { PackContents } from "../../lib/domain/packContents";
import { encodeNbt } from "../support/nbt";

const packName = "house_pack";
const bytes = encodeNbt({ format_version: 1, size: { list: [2, 3, 4] } });
const row: RawStructure = {
  name: "a",
  fileName: "a.McStructure",
  bytes,
  byteLength: bytes.length,
};
function rows(count: number, byteLength = bytes.length) {
  return Array.from({ length: count }, (_, i) => ({
    ...row,
    name: String(i),
    byteLength,
  }));
}
function issues(structures: readonly RawStructure[], pack = packName) {
  const parsed = packInputSchema.safeParse({ packName: pack, structures });
  return parsed.error?.issues.map(({ message, path }) => [message, path]) ?? [];
}

describe("packInputSchema", () => {
  it("returns domain contents with the encoded dimensions and original bytes", () => {
    expectTypeOf<
      z.input<typeof packInputSchema>
    >().toEqualTypeOf<RawPackInput>();
    expectTypeOf<
      z.output<typeof packInputSchema>
    >().toEqualTypeOf<PackContents>();
    const contents = packInputSchema.parse({ packName, structures: [row] });
    expect(contents).toEqual({
      packName,
      structures: [{ name: "a", bytes, size: { x: 2, y: 3, z: 4 } }],
    });
    expect(contents.structures[0]?.bytes).toBe(bytes);
  });

  it.each<[string, IssueCode]>([
    ["", "packName.empty"],
    ["a".repeat(LIMITS.packNameMaxLength + 1), "packName.tooLong"],
    ["Bad", "packName.invalidCharacters"],
    ["minecraft", "packName.reserved"],
  ])("checks pack name %j", (name, code) => {
    expect(issues([row], name)).toEqual([[code, ["packName"]]]);
  });

  it.each<[string, IssueCode]>([
    ["", "structure.name.empty"],
    ["a".repeat(LIMITS.structureNameMaxLength + 1), "structure.name.tooLong"],
    ["Bad", "structure.name.invalidCharacters"],
  ])("checks row name %j", (name, code) => {
    expect(issues([{ ...row, name }])).toEqual([
      [code, ["structures", 0, "name"]],
    ]);
  });

  it("reports every valid duplicate even when a file fails", () => {
    expect(issues([row, row])).toEqual([
      ["structure.name.duplicate", ["structures", 0, "name"]],
      ["structure.name.duplicate", ["structures", 1, "name"]],
    ]);
    expect(issues([row, { ...row, bytes: new Uint8Array() }])).toEqual([
      ["structure.name.duplicate", ["structures", 0, "name"]],
      ["structure.name.duplicate", ["structures", 1, "name"]],
      ["structure.file.unreadable", ["structures", 1, "file"]],
    ]);
  });

  it("checks the row count at both ends", () => {
    expect(issues([])).toEqual([["structures.empty", ["structures"]]]);
    expect(issues(rows(LIMITS.maxStructures))).toEqual([]);
    expect(issues(rows(LIMITS.maxStructures + 1))).toEqual([
      ["structures.tooMany", ["structures"]],
    ]);
  });

  it("accepts both byte limits and rejects one extra byte overall", () => {
    const full = rows(
      LIMITS.maxTotalBytes / LIMITS.maxFileBytes,
      LIMITS.maxFileBytes,
    );
    expect(issues(full)).toEqual([]);
    expect(issues([...full, { ...row, byteLength: 1 }])).toEqual([
      ["structures.totalTooLarge", ["structures"]],
    ]);
  });

  it("reports only the first applicable file code", () => {
    const bad = { ...row, fileName: "a.txt", bytes: Uint8Array.of(1) };
    const tooLarge = {
      ...row,
      byteLength: LIMITS.maxFileBytes + 1,
      bytes: new Uint8Array(),
    };
    for (const file of [
      bad,
      { ...bad, byteLength: tooLarge.byteLength },
      { ...row, fileName: "a.mcstructure.bak" },
    ]) {
      expect(issues([file])).toEqual([
        ["structure.file.wrongExtension", ["structures", 0, "file"]],
      ]);
    }
    expect(issues([tooLarge])).toEqual([
      ["structure.file.tooLarge", ["structures", 0, "file"]],
    ]);
  });

  it("collects pack, list and independent row issues without flagging invalid names as duplicates", () => {
    expect(
      issues(
        [
          { ...row, name: "", byteLength: LIMITS.maxTotalBytes + 1 },
          { ...row, name: "", bytes: new Uint8Array() },
        ],
        "",
      ),
    ).toEqual([
      ["packName.empty", ["packName"]],
      ["structures.totalTooLarge", ["structures"]],
      ["structure.name.empty", ["structures", 0, "name"]],
      ["structure.file.tooLarge", ["structures", 0, "file"]],
      ["structure.name.empty", ["structures", 1, "name"]],
      ["structure.file.unreadable", ["structures", 1, "file"]],
    ]);
  });

  it("never throws and preserves the row count with unique names on success", async () => {
    const validRow = fc.record({
      name: fc.constantFrom("a", "b", "c", "d"),
      fileName: fc.constant(row.fileName),
      bytes: fc.constant(bytes),
      byteLength: fc.nat(LIMITS.maxFileBytes),
    });
    const arbitraryRow = fc.record({
      name: fc.oneof(fc.string(), fc.constant("a")),
      fileName: fc.oneof(fc.string(), fc.constant(row.fileName)),
      bytes: fc.oneof(fc.uint8Array(), fc.constant(bytes)),
      byteLength: fc.nat(),
    });
    const input = fc.record({
      packName: fc.oneof(
        { weight: 3, arbitrary: fc.constant(packName) },
        fc.string(),
      ),
      structures: fc.oneof(
        fc.array(validRow, { minLength: 1, maxLength: 4 }),
        fc.array(fc.oneof(validRow, arbitraryRow)),
      ),
    });
    await fc.assert(
      fc.property(input, (raw) => {
        const result = packInputSchema.safeParse(raw);
        if (result.success) {
          const names = result.data.structures.map((s) => s.name);
          expect(names).toHaveLength(raw.structures.length);
          expect(new Set(names).size).toBe(names.length);
        }
      }),
    );
  });
});
