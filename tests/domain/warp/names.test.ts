import * as fc from "fast-check";
import { expect, it } from "vitest";
import { WARP_SPEC } from "../../../src/domain/warp/spec";
import {
  defaultWarpName,
  parseWarpName,
  storedWarpName,
  type WarpName,
  warpNameKey,
} from "../../../src/domain/warp/warpName";
import { rawWarpName, removedSamples } from "./arbitraries";

it.each([
  ["Home\u200b", "Home"],
  ["My  Home", "My Home"],
  ["§aHome", "Home"],
  ["\u200b", undefined],
  ["§\u{20000}A§", "A"],
  ["1\ufe0f\u20e3#*\ufe0e", "1#*"],
  [`😀${"\u{20000}".repeat(31)} tail`, "\u{20000}".repeat(31)],
])("cleans %j", (raw, expected) => {
  expect(parseWarpName(raw)).toBe(expected);
});

it("produces stable bounded names without codes, controls, emoji or extra spaces", async () => {
  await fc.assert(
    fc.property(rawWarpName, (raw) => {
      const name = parseWarpName(raw);
      expect(parseWarpName(name ?? "")).toBe(name);
      if (name === undefined) return;
      const length = [...name].length;
      expect(length).toBeGreaterThanOrEqual(1);
      expect(length).toBeLessThanOrEqual(WARP_SPEC.nameMaxLength);
      expect(name).not.toMatch(/^\s|\s$/u);
      expect(name).not.toMatch(/[^\S ]/u);
      expect(name).not.toContain("  ");
      for (const c of name) {
        expect(c).not.toBe("§");
        expect(removedSamples).not.toContain(c);
      }
    }),
  );
});

it("parses whitespace-only names as undefined", async () => {
  await fc.assert(
    fc.property(fc.array(fc.constantFrom(" ", "\t", "\u3000")), (spaces) => {
      expect(parseWarpName(spaces.join(""))).toBeUndefined();
    }),
  );
});

function typedKey(raw: string) {
  const name = parseWarpName(raw);
  return name && warpNameKey(name);
}

it("ignores inserted decoration and wider whitespace runs in short names", async () => {
  await fc.assert(
    fc.property(
      rawWarpName,
      fc.nat(),
      fc.constantFrom(...removedSamples, "§a"),
      (raw, index, decoration) => {
        const chars = Array.from(raw);
        fc.pre(chars.length <= WARP_SPEC.nameMaxLength);
        const at = index % (chars.length + 1);
        fc.pre(chars[at - 1] !== "§");
        const decorated = [
          ...chars.slice(0, at),
          decoration,
          ...chars.slice(at),
        ].join("");
        expect(typedKey(decorated)).toBe(typedKey(raw));
        expect(typedKey(raw.replaceAll(" ", " \t\u00a0 "))).toBe(typedKey(raw));
      },
    ),
  );
});

it.each([
  ["Home\u2122", "home"],
  ["Home\u203c", "home"],
  ["Home\u3297", "home"],
  ["e\u200b\u0301", "\u00e9"],
])("matches stored and typed keys for %j", (raw, expected) => {
  const stored = storedWarpName(raw);
  const key = stored && warpNameKey(stored);
  expect(key).toBe(typedKey(raw));
  expect(key).toBe(expected);
});

it("matches legacy names to their cleaned keys before either length cut", async () => {
  await fc.assert(
    fc.property(rawWarpName, (raw) => {
      fc.pre(Array.from(raw).length <= WARP_SPEC.nameMaxLength);
      const stored = storedWarpName(raw);
      if (stored === undefined) {
        expect(raw).toMatch(/^\s*$/u);
      } else {
        expect(stored).not.toMatch(/^\s|\s$/u);
        const start = raw.indexOf(stored);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(raw.slice(0, start)).toMatch(/^\s*$/u);
        expect(raw.slice(start + stored.length)).toMatch(/^\s*$/u);
      }
      expect(stored && warpNameKey(stored)).toBe(
        typedKey(raw) ?? (stored ? "" : undefined),
      );
    }),
  );
});

it("matches the Unicode removal properties across all code points", () => {
  const whitespace = new Set([
    0x0009, 0x000a, 0x000b, 0x000c, 0x000d, 0x0020, 0x00a0, 0x1680, 0x2000,
    0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009,
    0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
  ]);
  const removed =
    /[\p{Cc}\p{Cf}\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}]|\ufe0e|\ufe0f|\u20e3/u;
  for (let i = 0; i <= 0x10ffff; i++) {
    const c = String.fromCodePoint(i);
    const expected =
      c === "§"
        ? "a"
        : whitespace.has(i)
          ? "a b"
          : removed.test(c)
            ? "ab"
            : `a${c}b`;
    const actual = parseWarpName(`a${c}b`);
    if (actual !== expected)
      expect(actual, `U+${i.toString(16)}`).toBe(expected);
  }
});

it("compares parsed ASCII names equally across case and letter width", async () => {
  await fc.assert(
    fc.property(fc.string().map(parseWarpName), (name) => {
      if (!name) return;
      const upper = name.toUpperCase() as WarpName;
      const wide = name.replace(/[a-zA-Z]/g, (letter) =>
        String.fromCodePoint(letter.charCodeAt(0) + 0xfee0),
      ) as WarpName;
      expect(warpNameKey(upper)).toBe(warpNameKey(name));
      expect(warpNameKey(wide)).toBe(warpNameKey(name));
    }),
  );
});

it("compares Unicode names across letter widths and cleans after NFKC", async () => {
  expect(typedKey(`\u00b4${"\ufb03".repeat(31)}`)).toBe(
    `\u0301${"ffi".repeat(31)}`,
  );
  await fc.assert(
    fc.property(fc.string({ unit: "grapheme" }).map(parseWarpName), (name) => {
      if (!name) return;
      const wide = name.replace(/[a-zA-Z]/g, (letter) =>
        String.fromCodePoint(letter.charCodeAt(0) + 0xfee0),
      ) as WarpName;
      expect(warpNameKey(wide)).toBe(warpNameKey(name));
    }),
  );
});

it("skips a full-width default name but distinguishes hiragana and katakana", () => {
  const wide = parseWarpName("\uff37\uff41\uff52\uff50 \uff11");
  const hiragana = parseWarpName("\u3042");
  const katakana = parseWarpName("\u30a2");
  if (!wide || !hiragana || !katakana) throw new Error("Invalid fixture names");
  expect(defaultWarpName([wide])).toBe("Warp 2");
  expect(warpNameKey(hiragana)).not.toBe(warpNameKey(katakana));
});

it("chooses the lowest free default number without colliding", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.tuple(
          fc.integer({ min: 1, max: 20 }),
          fc.integer({ min: 0, max: 15 }),
        ),
      ),
      fc.array(fc.string()),
      (numbers, other) => {
        const taken: WarpName[] = [
          ...numbers.map(([n, casing]) => {
            const prefix = Array.from("warp", (letter, i) =>
              casing & (1 << i) ? letter.toUpperCase() : letter,
            ).join("");
            return `${prefix} ${n}`;
          }),
          ...other,
        ].flatMap((s) => {
          const name = parseWarpName(s);
          return name ? [name] : [];
        });
        const name = defaultWarpName(taken);
        const keys = taken.map(warpNameKey);
        expect(keys).not.toContain(warpNameKey(name));
        const n = Number(name.slice(5));
        expect(name).toBe(`Warp ${n}`);
        expect(n).toBeGreaterThanOrEqual(1);
        for (let i = 1; i < n; i++) expect(keys).toContain(`warp ${i}`);
      },
    ),
  );
});
