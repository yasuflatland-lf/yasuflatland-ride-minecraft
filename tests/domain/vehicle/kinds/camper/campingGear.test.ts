import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  asCampingGear,
  CAMPING_GEAR_IDS,
  HANGING_GEAR_IDS,
  LEGACY_GEAR_IDS,
} from "../../../../../src/domain/vehicle/kinds/camper/campingGear";

const spec: { id: string; hanging: boolean }[] = JSON.parse(
  readFileSync("tools/camping_gear.json", "utf8"),
);

it("matches tools/camping_gear.json item for item and in which items hang (ADR 0093, 0097)", () => {
  expect(CAMPING_GEAR_IDS).toEqual(spec.map((g) => g.id));
  expect([...HANGING_GEAR_IDS]).toEqual(
    spec.filter((g) => g.hanging).map((g) => g.id),
  );
});

it("reads every current gear id unchanged", () => {
  for (const id of CAMPING_GEAR_IDS) expect(asCampingGear(id)).toBe(id);
});

it("drops lava_lamp, oil_lamp and lantern", () => {
  for (const id of ["lava_lamp", "oil_lamp", "lantern"])
    expect(asCampingGear(id)).toBeUndefined();
});

it("drops unknown ids, including inherited object keys", async () => {
  await fc.assert(
    fc.property(
      fc
        .oneof(
          fc.string(),
          fc.constantFrom("constructor", "toString", "__proto__"),
        )
        .filter(
          (id) =>
            !spec.some((gear) => gear.id === id) &&
            !Object.hasOwn(LEGACY_GEAR_IDS, id),
        ),
      (id) => {
        expect(asCampingGear(id)).toBeUndefined();
      },
    ),
  );
});

it("resolves saved ids only to the current catalog", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(
        fc.string(),
        fc.constantFrom(...CAMPING_GEAR_IDS, ...Object.keys(LEGACY_GEAR_IDS)),
      ),
      (saved) => {
        const result = asCampingGear(saved);
        expect(result === undefined || CAMPING_GEAR_IDS.includes(result)).toBe(
          true,
        );
      },
    ),
  );
});
