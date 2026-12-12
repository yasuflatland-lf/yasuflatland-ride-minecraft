import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Shipped cubes over geometry.yasu_ride.scooter, .scooter_paint and .scooter_lit. */
const SHIPPED_CUBES = { ceiling: 1955, target: 2000 } as const;

it("ships exactly the ratchet's scooter cube count", () => {
  const cubes = ["scooter", "scooter_paint", "scooter_lit"].flatMap((name) => {
    const pack: {
      "minecraft:geometry": { bones: { cubes?: unknown[] }[] }[];
    } = JSON.parse(
      readFileSync(
        `packs/yasu_ride_rp/models/entity/yasu_ride/${name}.geo.json`,
        "utf8",
      ),
    );
    return pack["minecraft:geometry"].flatMap((geometry) =>
      geometry.bones.flatMap((bone) => bone.cubes ?? []),
    );
  });
  expect(cubes.length).toBe(SHIPPED_CUBES.ceiling);
});

it("keeps the shipped cube ceiling within the 2,000 cube target", () => {
  expect(SHIPPED_CUBES.ceiling).toBeLessThanOrEqual(SHIPPED_CUBES.target);
});
