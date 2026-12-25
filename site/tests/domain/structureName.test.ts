import * as fc from "fast-check";
import { expect, test } from "vitest";
import {
  parseStructureName,
  suggestStructureName,
} from "../../lib/domain/structureName";

test("valid structure names parse without modification", async () => {
  await fc.assert(
    fc.property(
      fc.string({
        unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789_-"),
        minLength: 1,
        maxLength: 64,
        size: "max",
      }),
      (raw) => {
        expect(parseStructureName(raw)).toEqual({ ok: true, value: raw });
      },
    ),
  );
});

test.each([
  ["", "empty"],
  ["a".repeat(65), "tooLong"],
  ["A".repeat(65), "tooLong"],
  ["House", "invalidCharacters"],
  ["my house", "invalidCharacters"],
  ["house\n", "invalidCharacters"],
])("rejects %j with %s", (raw, error) => {
  expect(parseStructureName(raw)).toEqual({ ok: false, error });
});

test("structure names accept the maximum length", () => {
  const raw = "a".repeat(64);
  expect(parseStructureName(raw)).toEqual({ ok: true, value: raw });
});

const fileNameArb = fc.oneof(
  fc.string({ unit: "binary", maxLength: 256, size: "max" }),
  fc.string({ maxLength: 256, size: "max" }),
);
const takenArb = fc
  .array(
    fc.oneof(
      fc.string(),
      fc.integer({ min: 1, max: 8 }).map((n) => `structure_${n}`),
    ),
  )
  .map((names) => new Set(names));

test("every suggestion parses for any file name and taken names", async () => {
  await fc.assert(
    fc.property(fileNameArb, takenArb, (fileName, taken) => {
      const value = suggestStructureName(fileName, taken);
      expect(parseStructureName(value)).toEqual({ ok: true, value });
    }),
    { examples: [[".mcstructure", new Set<string>()]] },
  );
});

test("names without letters or digits use the first free number", async () => {
  const stem = fc.string({
    unit: fc.constantFrom("_", "-", " ", ".", "\u5bb6", "\u00e9"),
  });
  await fc.assert(
    fc.property(
      stem,
      fc.constantFrom("", ".MCSTRUCTURE"),
      takenArb,
      (name, extension, taken) => {
        const value = suggestStructureName(name + extension, taken);
        expect(value).toMatch(/^structure_[1-9]\d*$/);
        expect(taken.has(value)).toBe(false);
        const n = Number(value.slice("structure_".length));
        for (let k = 1; k < n; k++)
          expect(taken.has(`structure_${k}`)).toBe(true);
      },
    ),
  );
});

test("a suggestion with a letter or digit is unchanged even when taken", async () => {
  await fc.assert(
    fc.property(fileNameArb, takenArb, (fileName, taken) => {
      const stem = fileName.replace(/\.mcstructure$/i, "").toLowerCase();
      fc.pre(/[a-z0-9]/.test(stem.replace(/[^a-z0-9_-]+/g, "_").slice(0, 64)));
      const value = suggestStructureName(fileName, new Set());
      expect(suggestStructureName(fileName, new Set([...taken, value]))).toBe(
        value,
      );
    }),
  );
});

test.each([
  ["Sunny Poolside.mcstructure", "sunny_poolside"],
  ["HOUSE.MCSTRUCTURE", "house"],
  ["a".repeat(100), "a".repeat(64)],
  ["\u00e9\u00f1", "structure_1"],
  [".mcstructure", "structure_1"],
  ["\u5bb6.mcstructure", "structure_1"],
  ["\u5bb6\u5bb62.mcstructure", "_2"],
  [`${"_".repeat(64)}a`, "structure_1"],
  ["house.mcstructure.mcstructure", "house_mcstructure"],
  ["a.mcstructure.bak", "a_mcstructure_bak"],
  ["A  / B--C", "a_b--c"],
])("suggests %j as %j", (fileName, expected) => {
  expect(suggestStructureName(fileName, new Set())).toBe(expected);
});
