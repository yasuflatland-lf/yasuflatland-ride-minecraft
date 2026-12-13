import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import { defined } from "../support/defined";
import { type Bone, turnedCorners } from "../support/geometry";

const parts: Bone[] = ["", "_paint", "_glass", "_lit"].flatMap(
  (suffix) =>
    JSON.parse(
      readFileSync(
        `packs/yasu_ride_rp/models/entity/yasu_ride/suv${suffix}.geo.json`,
        "utf8",
      ),
    )["minecraft:geometry"][0].bones,
);
it("keeps the 63.1 px wheelbase and 33.8 px track about the model origin", () => {
  for (const side of ["l", "r"])
    for (const axle of ["f", "r"]) {
      const name = `wheel_${axle}${side}`;
      const wheel = defined(
        parts.find((b) => b.name === name),
        name,
      );
      expect(wheel.pivot).toEqual([
        side === "l" ? 16.9 : -16.9,
        9.17,
        axle === "f" ? -31.55 : 31.55,
      ]);
    }
});

it("rounds the exported shell and wheel extents up to the enclosing gameplay probes", () => {
  const points = (pattern: RegExp) =>
    parts
      .filter((b) => pattern.test(b.name))
      .flatMap((b) => (b.cubes ?? []).flatMap((c) => turnedCorners(b, c)));
  const shell = points(/^(body$|door_)/);
  const body = [...shell, ...points(/^(headlights|tail_lights)$/)];
  const road = [...body, ...points(/^wheel_/)];
  const up = (pixels: number) => Math.ceil((pixels / 16) * 100) / 100;
  expect(up(Math.max(...shell.map(([x]) => Math.abs(x))))).toBe(
    SUV_SPEC.hitboxFront,
  );
  expect(up(Math.max(...body.map(([, , z]) => -z)))).toBe(SUV_SPEC.bodyFront);
  expect(up(Math.max(...road.map(([x]) => Math.abs(x))))).toBe(
    SUV_SPEC.bodyHalfWidth,
  );
  expect(Math.max(...shell.map(([, y]) => y)) / 16).toBeLessThanOrEqual(
    SUV_SPEC.carHeight + 0.3,
  );
});
