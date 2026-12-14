import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Triple, turn, turnedCorners } from "../../support/geometry";
import {
  areaCubes,
  bone,
  extent,
  near,
  registry,
  swatch,
  swatchName,
} from "./helpers";

describe("camper model assets (ADR 0067)", () => {
  const cab = areaCubes("cab");
  it("keeps the shipped body envelope and the windshield sill", () => {
    const points = cab
      .filter(({ owner }) => owner.name === "body")
      .flatMap(({ owner, cube }) => turnedCorners(owner, cube));
    const bounds = [0, 1, 2].flatMap((axis) => {
      const values = points.map((p) => p[axis] ?? NaN);
      return [Math.min(...values), Math.max(...values)];
    });
    for (const [i, v] of [-23.25, 23.25, 15.7, 35, -56.819, -41].entries())
      expect(Math.abs((bounds[i] ?? NaN) - v)).toBeLessThanOrEqual(0.25);
    const heights = cab.flatMap(({ owner, cube }) =>
      turnedCorners(owner, cube).map((p) => p[1]),
    );
    expect(Math.max(...heights)).toBeCloseTo(35, 8);
    expect(heights.some((y) => Math.abs(y - 34.89999) < 1e-8)).toBe(true);
  });

  it("preserves steering cubes, swatches, and signed region-relative faces across repacks", () => {
    const records = areaCubes("steering").map(({ owner, cube }) => {
      const faces = Object.entries(cube.uv).map(([side, face]) => {
        const {
          uv: [u, v],
          uv_size: [w, h],
        } = face;
        const swatch = swatchName(face);
        if (swatch) return [side, swatch, 0, 0, w, h];
        const region = registry.regions.find(
          ([, x, y, width, height]) =>
            x <= Math.min(u, u + w) &&
            Math.max(u, u + w) <= x + width &&
            y <= Math.min(v, v + h) &&
            Math.max(v, v + h) <= y + height,
        );
        if (!region) throw new Error(`Unmapped steering face at ${u},${v}`);
        const [name, x, y] = region;
        return [side, name, u - x, v - y, w, h];
      });
      return { bone: owner.name, ...cube, uv: faces };
    });
    // Pinned from the 147 shipped steering cubes before the dashboard rebuild.
    expect(records).toHaveLength(147);
    expect(
      createHash("sha256").update(JSON.stringify(records)).digest("hex"),
    ).toBe("edd6350be08b139211f337d3167b32263947c6458890be0a0bf0ff7d39ed3c89");
  });

  it("keeps both pedals at the driver's feet", () => {
    const pedals = cab.map((e) => e.cube).filter((c) => swatch(c, "black"));
    expect(pedals).toMatchObject([
      {
        origin: [-15, 17, -47.5],
        size: [2.5, 2.5, 0.5],
        rotation: [-25, 0, 0],
        pivot: [0, 17, -47],
      },
      {
        origin: [-10.5, 16.5, -47],
        size: [2, 4.5, 0.4],
        rotation: [-30, 0, 0],
        pivot: [0, 16.5, -46.8],
      },
    ]);
  });

  it("removes the obsolete black ledge above the new dashboard shelf", () => {
    expect(
      (bone("body").cubes ?? []).filter(
        (c) =>
          !c.rotation &&
          near(c.origin[1], 35.65) &&
          near(c.size[0], 0.5) &&
          near(c.size[1], 0.25),
      ),
    ).toHaveLength(0);
  });

  it("puts the steering wheel and column on the right in front of the driver", () => {
    const steering = bone("steering");
    expect(steering.pivot).toEqual([-14.29, 38.491, -42.8]);
    expect(steering.cubes?.length).toBeGreaterThan(0);
    for (const cube of steering.cubes ?? []) {
      expect((cube.origin[0] ?? 0) + (cube.size[0] ?? 0) / 2).toBeLessThan(0);
    }
  });

  it("keeps the steering wheel inside its rim (sightline)", () => {
    const steering = bone("steering");
    const wheel = steering.cubes ?? [];
    expect(wheel.length).toBeGreaterThan(100);
    for (const cube of wheel) {
      const localCenter = turn(
        cube.origin.map((v, i) => v + (cube.size[i] ?? 0) / 2) as Triple,
        (cube.pivot ?? [0, 0, 0]) as Triple,
        (cube.rotation ?? [0, 0, 0]) as Triple,
      );
      const center = turn(
        localCenter,
        steering.pivot as Triple,
        steering.rotation as Triple,
      );
      expect(Math.abs(center[0] + 14.29)).toBeLessThanOrEqual(6.33);
      const rimCenter: Triple = [
        -14.29,
        38.491 - (0.76 * Math.sqrt(3)) / 2,
        -42.8 - 0.76 / 2,
      ];
      const across = center[0] - rimCenter[0];
      const up =
        (center[1] - rimCenter[1]) * 0.5 -
        ((center[2] - rimCenter[2]) * Math.sqrt(3)) / 2;
      expect(Math.hypot(across, up)).toBeLessThanOrEqual(6.34);
    }
  });

  it("ends the steering column at the firewall beneath the raised dash (#422)", () => {
    const ranges = JSON.parse(
      readFileSync("tests/packs/fixtures/camper-areas.json", "utf8"),
    );
    const first = ranges.steering.body[0];
    const columns = (bone("body").cubes ?? []).slice(first, first + 2);
    expect(columns).toHaveLength(2);
    const shaft = columns[0];
    expect(shaft).toBeDefined();
    if (!shaft) return;
    const start = shaft.pivot as Triple;
    const end = turn(
      [start[0] + (shaft.size[0] ?? 0), start[1], start[2]],
      start,
      shaft.rotation as Triple,
    );
    expect(start[1]).toBeLessThan(25);
    expect(start[2]).toBeLessThan(-50);
    expect(end[0]).toBeCloseTo(-14.29, 2);
    expect(end[1]).toBeCloseTo(35.2, 2);
    expect(end[2]).toBeCloseTo(-44.7, 2);
  });

  it("removes the green engine cover between the cab seats", () => {
    const engineCovers = (bone("body").cubes ?? []).filter((cube) => {
      if (!swatch(cube, "dash") && !swatch(cube, "dash_pad")) return false;
      const [x0, x1] = extent(cube, 0);
      const [y0, y1] = extent(cube, 1);
      const [z0, z1] = extent(cube, 2);
      return (
        x0 >= -6 &&
        x1 <= 6 &&
        y0 >= 16 &&
        y1 <= 24.201 &&
        z0 >= -48 &&
        z1 >= -37
      );
    });
    expect(engineCovers).toEqual([]);
  });
});
