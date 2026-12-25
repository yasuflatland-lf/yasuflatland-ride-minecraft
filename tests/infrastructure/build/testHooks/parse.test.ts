import * as fc from "fast-check";
import { expect, it } from "vitest";
import { FACINGS } from "../../../../src/domain/build/rotation/facing";
import type { BlockFace } from "../../../../src/domain/shared/blockFace";
import {
  parseBlockFace,
  parseFacing,
} from "../../../../src/infrastructure/build/testHooks/parse";

const faces: readonly BlockFace[] = [
  "up",
  "down",
  "north",
  "south",
  "east",
  "west",
];

const facing = fc.constantFrom(...FACINGS);

it("parses facing names", async () => {
  await fc.assert(
    fc.property(facing, (f) => {
      expect(parseFacing(f.toUpperCase())).toBe(f);
    }),
  );
  await fc.assert(
    fc.property(
      fc
        .string()
        .filter(
          (s) => !FACINGS.includes(s.toLowerCase() as (typeof FACINGS)[number]),
        ),
      (s) => {
        expect(parseFacing(s)).toBeUndefined();
      },
    ),
  );
});

it("parseBlockFace round-trips all six faces in any letter case", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.boolean(), { minLength: 5, maxLength: 5 }),
      (upper) => {
        for (const face of faces) {
          const mixed = [...face]
            .map((letter, i) => (upper[i] ? letter.toUpperCase() : letter))
            .join("");
          expect(parseBlockFace(mixed)).toBe(face);
        }
      },
    ),
  );
});

it("parseBlockFace rejects every string other than a case-insensitive face", async () => {
  await fc.assert(
    fc.property(
      fc
        .string()
        .filter((value) => !faces.some((face) => face === value.toLowerCase())),
      (value) => {
        expect(parseBlockFace(value)).toBeUndefined();
      },
    ),
  );
});
