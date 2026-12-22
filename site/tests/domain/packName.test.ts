import * as fc from "fast-check";
import { expect, test } from "vitest";
import { parsePackName } from "../../lib/domain/packName";

const letters = "abcdefghijklmnopqrstuvwxyz";
const reserved = [
  "minecraft",
  "mystructure",
  "yasu_build",
  "yasu_ride",
  "yasu_ride_test",
];

test("valid pack names parse without modification unless reserved", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...letters),
      fc.string({
        unit: fc.constantFrom(...`${letters}0123456789_`),
        maxLength: 31,
        size: "max",
      }),
      (first, rest) => {
        const raw = first + rest;
        expect(parsePackName(raw)).toEqual(
          reserved.includes(raw)
            ? { ok: false, error: "reserved" }
            : { ok: true, value: raw },
        );
      },
    ),
  );
});

test.each(reserved)("rejects the reserved pack name %s", (name) => {
  expect(parsePackName(name)).toEqual({ ok: false, error: "reserved" });
});

test.each([
  ["", "empty"],
  ["a".repeat(33), "tooLong"],
  ["A".repeat(33), "tooLong"],
  ["House", "invalidCharacters"],
  ["1pack", "invalidCharacters"],
  ["my-pack", "invalidCharacters"],
  ["my pack", "invalidCharacters"],
  [" house", "invalidCharacters"],
  ["house\n", "invalidCharacters"],
])("rejects %j with %s", (raw, error) => {
  expect(parsePackName(raw)).toEqual({ ok: false, error });
});

test("pack names accept the maximum length", () => {
  const raw = "a".repeat(32);
  expect(parsePackName(raw)).toEqual({ ok: true, value: raw });
});
