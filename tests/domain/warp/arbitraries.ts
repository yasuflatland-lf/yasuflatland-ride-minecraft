import * as fc from "fast-check";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { asWarpPointId } from "../../../src/domain/warp/ids";
import {
  parseWarpName,
  storedWarpName,
} from "../../../src/domain/warp/warpName";
import type { WarpPoint } from "../../../src/domain/warp/warpPoint";
import {
  addPoint,
  emptyRegistry,
  restorePoint,
} from "../../../src/domain/warp/warpRegistry";

export const removedSamples = [
  "\u200b",
  "\u202e",
  "\u2066",
  "\u0000",
  "\u0085",
  "\u2122",
  "\u203c",
  "\u3297",
  "😀",
  "🏽",
  "🇬",
  "\ufe0e",
  "\ufe0f",
  "\u20e3",
] as const;

export const rawWarpName = fc
  .array(
    fc.oneof(
      fc.string({ maxLength: 15 }),
      fc.constantFrom(
        ...removedSamples,
        "§a",
        "§😀",
        "  ",
        "\t\n",
        "\u00a0\u2003",
        "👍🏽",
        "👩‍🚀",
        "🇬🇧",
        "1\ufe0f\u20e3",
        "\u{20000}",
      ),
    ),
    { maxLength: 50 },
  )
  .map((parts) => parts.join(""));

export const cell = fc
  .record({
    x: fc.integer({ min: -1000, max: 1000 }),
    y: fc.integer({ min: -64, max: 320 }),
    z: fc.integer({ min: -1000, max: 1000 }),
  })
  .map(cellOf);
export const point: fc.Arbitrary<WarpPoint> = fc.record({
  id: fc.uuid().map(asWarpPointId),
  name: rawWarpName.map((s) => parseWarpName(s) ?? defaultName()),
  owner: fc.string(),
  dimension: fc
    .constantFrom("overworld", "nether", "the_end")
    .map(asDimensionId),
  cell,
});

function defaultName() {
  const name = parseWarpName("Warp");
  if (!name) throw Error("missing name");
  return name;
}

export const registry = fc.array(point, { maxLength: 100 }).map((points) =>
  points.reduce((reg, p, i) => {
    const name = parseWarpName(`${i} ${p.name}`);
    if (!name) throw Error("missing indexed name");
    const result = addPoint(reg, { ...p, name });
    return result.ok ? result.registry : reg;
  }, emptyRegistry()),
);

export const storedRegistry = fc
  .array(fc.tuple(point, rawWarpName), { minLength: 2, maxLength: 100 })
  .map((points) =>
    points.reduce((reg, [p, raw], i) => {
      const name =
        storedWarpName(i === 0 ? "Home😀" : i === 1 ? "Home" : raw) ?? p.name;
      const result = restorePoint(reg, {
        ...p,
        name,
        id: asWarpPointId(String(i)),
        cell: { ...p.cell, x: i },
      });
      return result.ok ? result.registry : reg;
    }, emptyRegistry()),
  );
