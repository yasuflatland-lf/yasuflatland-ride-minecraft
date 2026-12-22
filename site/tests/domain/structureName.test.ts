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

test("every suggested name is empty or accepted by the parser", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(
        fc.string({ unit: "binary", maxLength: 256, size: "max" }),
        fc.string({ maxLength: 256, size: "max" }),
      ),
      fc.constantFrom("", ".mcstructure"),
      (name, extension) => {
        const suggested = suggestStructureName(name + extension);
        if (suggested !== "") {
          expect(parseStructureName(suggested)).toEqual({
            ok: true,
            value: suggested,
          });
        }
      },
    ),
  );
});

test.each([
  ["Sunny Poolside.mcstructure", "sunny_poolside"],
  ["HOUSE.MCSTRUCTURE", "house"],
  ["a".repeat(100), "a".repeat(64)],
  ["\u00e9\u00f1", "_"],
  [".mcstructure", ""],
  ["house.mcstructure.mcstructure", "house_mcstructure"],
  ["a.mcstructure.bak", "a_mcstructure_bak"],
  ["A  / B--C", "a_b--c"],
])("suggests %j as %j", (fileName, expected) => {
  expect(suggestStructureName(fileName)).toBe(expected);
});
