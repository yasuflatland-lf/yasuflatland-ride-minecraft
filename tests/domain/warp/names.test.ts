import * as fc from "fast-check";
import { expect, it } from "vitest";
import { WARP_SPEC } from "../../../src/domain/warp/spec";
import {
  defaultWarpName,
  parseWarpName,
  type WarpName,
  warpNameKey,
} from "../../../src/domain/warp/warpName";

it("trims and bounds names by code points", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 0, max: 0x10ffff }), { maxLength: 100 }),
      (codes) => {
        const raw = `  ${String.fromCodePoint(...codes)}  `;
        const expected = Array.from(raw.trim())
          .slice(0, WARP_SPEC.nameMaxLength)
          .join("")
          .trimEnd();
        expect(parseWarpName(raw)).toBe(expected || undefined);
      },
    ),
  );
});

it("keeps parsed names stable when truncation ends on whitespace", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: WARP_SPEC.nameMaxLength - 1 }),
      (length) => {
        const raw = `${"a".repeat(length)}${" ".repeat(WARP_SPEC.nameMaxLength - length)}tail`;
        const name = parseWarpName(raw);
        expect(name).toBeDefined();
        expect(parseWarpName(name ?? "")).toBe(name);
      },
    ),
  );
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

it("uses NFKC followed by lower-casing for any parsed Unicode name", async () => {
  await fc.assert(
    fc.property(fc.string({ unit: "grapheme" }).map(parseWarpName), (name) => {
      if (!name) return;
      const wide = name.replace(/[a-zA-Z]/g, (letter) =>
        String.fromCodePoint(letter.charCodeAt(0) + 0xfee0),
      ) as WarpName;
      expect(warpNameKey(name)).toBe(name.normalize("NFKC").toLowerCase());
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
