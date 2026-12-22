import * as fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../../support/pythonWorker";
import {
  areaCubes,
  bone,
  type Cube,
  cubeCenter,
  end,
  loadAtlas,
  readPng,
  swatch,
  swatchName,
  swatchUv,
} from "./helpers";

const python = startPythonWorker();
afterAll(() => python.close());
const { regions } = await loadAtlas(python);

describe("camper front panels (ADR 0226)", () => {
  const LEAN = (Math.atan(0.15) * 180) / Math.PI;
  const YAW = 8;
  const YAW_TAN = Math.tan((YAW * Math.PI) / 180);
  const BOTTOM = 8;
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  // The game's rotation order is Rz(-rz) * Ry(ry) * Rx(-rx) (ADR 0166).
  const turned = (cube: Cube, [x, y, z]: readonly [number, number, number]) => {
    const [rx = 0, ry = 0, rz = 0] = cube.rotation ?? [];
    const y1 = y * Math.cos(rad(-rx)) - z * Math.sin(rad(-rx));
    const z1 = y * Math.sin(rad(-rx)) + z * Math.cos(rad(-rx));
    const x2 = x * Math.cos(rad(ry)) + z1 * Math.sin(rad(ry));
    const z2 = -x * Math.sin(rad(ry)) + z1 * Math.cos(rad(ry));
    return [
      x2 * Math.cos(rad(-rz)) - y1 * Math.sin(rad(-rz)),
      x2 * Math.sin(rad(-rz)) + y1 * Math.cos(rad(-rz)),
      z2,
    ] as const;
  };
  const corners = (cube: Cube) => {
    const [px = 0, py = 0, pz = 0] = cube.pivot ?? [];
    return [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
      const [x, y, z] = turned(cube, [
        (cube.origin[0] ?? 0) + (n & 1 ? (cube.size[0] ?? 0) : 0) - px,
        (cube.origin[1] ?? 0) + (n & 2 ? (cube.size[1] ?? 0) : 0) - py,
        (cube.origin[2] ?? 0) + (n & 4 ? (cube.size[2] ?? 0) : 0) - pz,
      ]);
      return [px + x, py + y, pz + z] as const;
    });
  };
  const near = (a: number, b: number, tolerance = 0.01) =>
    Math.abs(a - b) <= tolerance;
  const front = areaCubes("front");
  const cubes = (name: string) =>
    front.filter(({ owner }) => owner.name === name).map(({ cube }) => cube);
  const faceCubes = front
    .map(({ cube }) => cube)
    .filter(
      (cube) =>
        near(cube.rotation?.[0] ?? 0, LEAN) &&
        near(Math.abs(cube.rotation?.[1] ?? 0), YAW) &&
        near(cube.rotation?.[2] ?? 0, 0),
    );
  const sideOf = (cube: Cube) =>
    Math.sign((cube.origin[0] ?? 0) + (cube.size[0] ?? 0) / 2);

  it("leans both panels at one slope and folds them like the windshield, nose forward", async () => {
    expect(faceCubes).toHaveLength(4);
    await fc.assert(
      fc.property(fc.constantFrom(...faceCubes), (cube) => {
        // Both rows of a panel turn the outer end back: the plan view is an obtuse isosceles triangle.
        const side = sideOf(cube);
        const [ux = 0, uy = 0, uz = 0] = turned(cube, [side, 0, 0]);
        expect(ux * side).toBeGreaterThan(0.99);
        expect(uy).toBeCloseTo(0, 6);
        expect(uz).toBeCloseTo(Math.sin(rad(YAW)), 3);
        const [, vy = 0, vz = 0] = turned(cube, [0, 1, 0]);
        expect(vz / vy).toBeCloseTo(-0.15 / Math.cos(rad(YAW)), 2);
      }),
    );
  });

  it("keeps every face cube on one plane per side, from the bumper to the sill", async () => {
    // The outer edge reaches z = -54.5 at the bumper and moves forward 0.15 per px of height.
    const planeZ = (x: number, y: number) =>
      -54.5 - 0.15 * (y - BOTTOM) + (Math.abs(x) - 24) * YAW_TAN;
    await fc.assert(
      fc.property(fc.constantFrom(...faceCubes), (cube) => {
        for (const [x, y, z] of corners(cube)) {
          const depth = z - planeZ(x, y);
          expect(depth).toBeGreaterThan(-0.85);
          expect(depth).toBeLessThan(1.1);
          expect(Math.abs(x)).toBeLessThan(24.2);
        }
      }),
    );
    const ys = faceCubes.flatMap((cube) => corners(cube).map(([, y]) => y));
    expect(Math.min(...ys)).toBeCloseTo(BOTTOM, 0);
    expect(Math.max(...ys)).toBeGreaterThan(33.9);
    expect(Math.max(...ys)).toBeLessThan(34.3);
  });

  it("keeps the source allocation, binary tiles and exact front_panels membership", async () => {
    await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
front = load_tool("camper_front")
built = front.build()
assert front.ALLOCATION == 400
assert all(set(c["uv"]) == {"north"} for c in built.assemblies["front_panels"])
bezels = [p.cube for p in front._pieces() if p.cube.group == "bezels"]
assert len(bezels) == 4
for side in (-1, 1):
    for x, h, lens, outer, _ in front.PODS:
        cx, cy, cz = front.panel_point(side, x, h, -.65)
        disc, = [c for c in bezels if c.center[:2] == (cx, cy)]
        assert cz - .15 < disc.center[2] < cz + .15
        tile = disc.tex
        for j in range(tile.h):
            for i in range(tile.w):
                dx = ((i + .5) / tile.w - .5) * disc.size[0]
                dy = ((j + .5) / tile.h - .5) * disc.size[1]
                if lens < (dx * dx + dy * dy) ** .5 < outer:
                    pixel = 4 * (j * tile.w + i)
                    assert min(tile.rgba[pixel:pixel + 4]) >= 190
assert sum(map(len, built.values())) <= front.ALLOCATION
assert front.ASSEMBLIES == {"front_panels": 4}
assert {name: len(cubes) for name, cubes in built.assemblies.items()} == front.ASSEMBLIES
compound = [c for cubes in built.values() for c in cubes if front.cube_tilt.axis_count(c) > 1]
assert compound == built.assemblies["front_panels"]
for piece in front._pieces():
    tile = piece.cube.tex
    if tile:
        assert set(tile.rgba[3::4]) <= {0, 255}
    if piece.assembly:
        assert piece.cube.group == "panels"
    if piece.material == front.Material.SLAT:
        # Count separate light runs in the tile between the fold and divider.
        def runs(low, high):
            lit = [tile.rgba[4 * (j * tile.w + tile.w // 4)] > 130 for j in range(tile.h)
                   if low <= 8 + (j + .5) * piece.cube.size[1] / tile.h < high]
            return sum(value and not previous for previous, value in zip([False] + lit, lit))
        assert (runs(8, 19), runs(19, 33)) == (12, 15)
`);
    expect(
      front
        .map(({ cube }) => cube)
        .filter((c) => (c.rotation ?? []).filter(Boolean).length > 1),
    ).toEqual(faceCubes);
  });

  it("preserves the body and mirror envelopes within a quarter pixel", () => {
    for (const [name, expected] of Object.entries({
      body: [-24.5, 24.5, 3, 64.1, -62.218, -47.5],
      mirror: [-30.3, 30.3, 35.2, 49.8, -50.9, -49.2],
    })) {
      const points = cubes(name).flatMap(corners);
      const bounds = [0, 1, 2].flatMap((axis) => {
        const values = points.map((p) => p[axis] ?? 0);
        return [Math.min(...values), Math.max(...values)];
      });
      for (const [i, value] of expected.entries())
        expect(Math.abs((bounds[i] ?? NaN) - value), name).toBeLessThanOrEqual(
          0.25,
        );
    }
  });

  it("keeps lamp boxes at their original centres and sizes in the switched and unlit groups", () => {
    const lamps = bone("headlights").cubes ?? [];
    for (const [name, count] of Object.entries({
      lens: 32,
      marker_amber: 9,
      marker_red: 40,
    }))
      expect(lamps.filter((c) => swatch(c, name))).toHaveLength(count);
    const check = (
      slot: string,
      at: number[],
      size: number[],
      count: number,
    ) => {
      const group = cubes(slot === "amber" ? "body" : "headlights").filter(
        (c) => swatch(c, slot) && at.every((v, i) => near(cubeCenter(c, i), v)),
      );
      expect(group, slot).toHaveLength(count);
      for (const c of group) expect(c.size).toEqual(size);
    };
    for (const sign of [-1, 1]) {
      check("lens", [sign * 17.716, 12.848, -56.774], [4.2, 0.414, 0.3], 16);
      check("amber", [sign * 13.854, 12.453, -57.257], [2.2, 0.217, 0.3], 16);
      check("amber", [sign * 24.125, 61.1, -50.5], [0.25, 1.4, 2.6], 1);
    }
    for (const x of [-21.5, -6, 0, 6, 21.5]) {
      check("marker_amber", [x, 64.3, -52.5], [x === 0 ? 2.4 : 1.4, 0.8, 1], 1);
      if (x !== 0) check("marker_amber", [x, 64.85, -52.5], [0.8, 0.3, 0.6], 1);
    }
  });

  it("drops the sill from the windshield base to the panels' top edge", () => {
    const points = cubes("body")
      .filter(
        (c) =>
          Math.abs(c.rotation?.[0] ?? 0) > 15 &&
          cubeCenter(c, 1) > 34 &&
          cubeCenter(c, 1) < 36,
      )
      .flatMap(corners);
    for (const x of [-23, 0, 23]) {
      const local = points.filter(([px]) => Math.abs(px - x) < 1.1);
      expect(
        local.some(
          ([, y, z]) =>
            near(y, 34, 0.4) && near(z, -61.773 + Math.abs(x) * YAW_TAN, 0.6),
        ),
      ).toBe(true);
      expect(
        local.some(
          ([, y, z]) =>
            near(y, 35.9, 0.3) && near(z, -56.873 + Math.abs(x) * YAW_TAN, 0.6),
        ),
      ).toBe(true);
    }
  });

  it("stands the windshield panes upright, parallel to the panels' top edge", () => {
    const panes = bone("glass").cubes?.filter(
      (cube) => Math.abs(cube.rotation?.[1] ?? 0) === YAW,
    );
    expect(panes).toHaveLength(2);
    for (const cube of panes ?? []) {
      expect(cube.size).toEqual([22.519, 13.5, 0.2]);
      expect(cube.origin).toEqual([
        sideOf(cube) > 0
          ? Number((0.7 / Math.cos(rad(YAW))).toFixed(3))
          : -23.226,
        36,
        -56.673,
      ]);
      expect(cube.rotation?.[0]).toBe(0);
      expect(cube.rotation?.[2]).toBe(0);
      const points = corners(cube);
      const inner = points.reduce((a, b) =>
        Math.abs(a[0] ?? 0) < Math.abs(b[0] ?? 0) ? a : b,
      );
      const outer = points.reduce((a, b) =>
        Math.abs(a[0] ?? 0) > Math.abs(b[0] ?? 0) ? a : b,
      );
      expect(inner[2] ?? 0).toBeLessThan((outer[2] ?? 0) - 2.5);
    }
  });

  it("ends the cab-over in a straight V from the centre at (52, -62) to both walls at (56, -59)", () => {
    const upper = [...cubes("body_cutout"), ...cubes("body")].filter(
      (c) => near(c.rotation?.[0] ?? 0, -36.87) && c.size[0] === 48,
    );
    expect(upper).toHaveLength(2);
    const points = upper.flatMap(corners);
    for (const [, y, z] of points)
      expect(Math.abs(z - (-53 - 0.75 * (64 - y)))).toBeLessThan(0.1);
    expect(Math.min(...points.map(([, y]) => y))).toBeCloseTo(52, 1);
    expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(64, 1);
    const mask = upper.find((c) => cubes("body_cutout").includes(c));
    const face = mask?.uv.north;
    if (!face) throw new Error("Missing cab-over V cutout");
    const {
      uv: [u, v],
      uv_size: [w, h],
    } = face;
    const { pixels, width } = readPng("textures/entity/yasu_ride/camper");
    // Check the visible edge, since the plate's rectangular bounds include transparent corners.
    for (let col = 0; col < w; col++) {
      let rows = 0;
      while (rows < h && pixels[((v + rows) * width + u + col) * 4 + 3]) rows++;
      const x = 48 * ((col + 0.5) / w - 0.5);
      const y = 56 - (4 * rows) / h;
      expect(Math.abs(y - (52 + Math.abs(x) / 6))).toBeLessThan(0.16);
    }
    const band = cubes("body").flatMap(corners);
    expect(
      band.some(
        ([x, y, z]) =>
          Math.abs(x) < 0.4 && near(y, 52, 0.2) && near(z, -62, 0.2),
      ),
    ).toBe(true);
    for (const side of [-1, 1]) {
      for (let rise = 0; rise < 4; rise += 0.5) {
        // The skin slopes back, so the top of each chord has the least clearance.
        const top = 52 + rise + 0.5;
        const skinZ = -62 + 0.75 * (top - 52);
        const inner = band.filter(
          ([x, y]) => near(x, side * 6 * rise) && near(y, top),
        );
        const clearance = Math.min(...inner.map(([, , z]) => z)) - skinZ;
        expect(clearance).toBeGreaterThan(0);
        expect(clearance).toBeLessThan(0.2);
      }
      expect(
        points.some(
          ([x, y, z]) =>
            near(x, side * 24) && near(y, 56, 0.03) && near(z, -59, 0.03),
        ),
      ).toBe(true);
    }
  });

  it("meets the roof at the same height without a slit", () => {
    const roofLip = cubes("body").find(
      (c) =>
        c.size[0] === 48 && near(c.rotation?.[0] ?? 0, 90) && end(c, 1) > 64,
    );
    if (!roofLip) throw new Error("Missing cab-over roof plate");
    expect(Math.max(...corners(roofLip).map(([, y]) => y))).toBeCloseTo(64, 3);
    expect(Math.max(...corners(roofLip).map(([, , z]) => z))).toBeCloseTo(
      -47.5,
      3,
    );
  });

  it("replaces the plain square behind the door with the water fill, placard, and lamp", () => {
    const body = bone("body").cubes ?? [];
    const parts = body.filter(
      (cube) =>
        (cube.origin[0] ?? 0) < -24 &&
        (cube.origin[2] ?? 0) >= 11.5 &&
        end(cube, 2) <= 16.5 &&
        (cube.origin[1] ?? 0) >= 10 &&
        end(cube, 1) <= 26,
    );
    const colour = (cube: Cube) => swatchName(cube.uv.east);
    expect(new Set(parts.map(colour))).toEqual(
      new Set(["panel", "grille", "slat", "chrome"]),
    );
    const frame = parts.filter(
      (cube) => colour(cube) === "panel" && !cube.rotation,
    );
    const frameY = frame.flatMap((cube) => [cube.origin[1] ?? 0, end(cube, 1)]);
    // The frame straddles the skirt's top edge at y = 15, as on the photo.
    expect(Math.min(...frameY)).toBeLessThan(15);
    expect(Math.max(...frameY)).toBeGreaterThan(15);
    const ring = parts.filter((cube) => cube.rotation);
    // A 24-bar ring, the round lamp's two 16-bar discs, and the filler cap disc.
    expect(ring).toHaveLength(24 + 3 * 16);
    expect(
      body.some(
        (cube) =>
          cube.origin[1] === 13 &&
          cube.size[1] === 6 &&
          cube.origin[2] === 10 &&
          cube.size[2] === 7,
      ),
    ).toBe(false);
  });

  it("frames the entry door in riveted aluminium with three hinges and a latch plate", () => {
    const body = bone("body").cubes ?? [];
    const colour = (cube: Cube) => swatchName(cube.uv.north);
    const trim = body.filter(
      (cube) =>
        end(cube, 0) <= -24 &&
        (cube.origin[0] ?? 0) < -24.1 &&
        (cube.origin[2] ?? 0) >= -9.2 &&
        end(cube, 2) <= 8.2 &&
        (cube.origin[1] ?? 0) >= 8.5 &&
        end(cube, 1) <= 57,
    );
    const jambs = trim.filter(
      (cube) => colour(cube) === "aluminium" && (cube.size[1] ?? 0) > 40,
    );
    expect(jambs).toHaveLength(3);
    const knuckles = trim.filter(
      (cube) => colour(cube) === "grille" && cube.size[1] === 0.5,
    );
    expect(knuckles).toHaveLength(6);
    const rivets = trim.filter(
      (cube) => colour(cube) === "slat" && cube.size[1] === 0.18,
    );
    expect(rivets).toHaveLength(18);
    const plate = (bone("door_entry").cubes ?? []).filter(
      (cube) =>
        colour(cube) === "aluminium" &&
        cube.size[1] === 2.7 &&
        cube.origin[2] === 4.5,
    );
    expect(plate).toHaveLength(1);
  });

  it("builds the fold-out step from thin panels, open at the back", () => {
    const body = bone("body").cubes ?? [];
    const step = body.filter(
      (cube) =>
        end(cube, 0) <= -24 &&
        (cube.origin[0] ?? 0) < -24.5 &&
        (cube.origin[1] ?? 0) >= 3.5 &&
        end(cube, 1) <= 8 &&
        (cube.origin[2] ?? 0) >= -6.5 &&
        end(cube, 2) <= 7.5,
    );
    expect(step.length).toBeGreaterThan(20);
    for (const cube of step) {
      const thinnest = Math.min(
        cube.size[0] ?? 0,
        cube.size[1] ?? 0,
        cube.size[2] ?? 0,
      );
      expect(thinnest).toBeLessThanOrEqual(0.5);
    }
    // No plate closes the space between the tread and the body at the wall.
    const backPlate = step.filter(
      (cube) => (cube.size[1] ?? 0) > 2 && (cube.size[2] ?? 0) > 2,
    );
    expect(backPlate).toHaveLength(0);
  });

  it("builds the rear storage hatches with a rounded rail, five louver columns, and latch knobs", () => {
    const body = bone("body").cubes ?? [];
    const colour = (cube: Cube) => swatchName(cube.uv.north);
    // The hatch is on the right side only; the left rear wall stays plain.
    for (const outer of [-1]) {
      const hatch = body.filter((cube) => {
        const x = outer < 0 ? (cube.origin[0] ?? 0) : end(cube, 0);
        return (
          x * outer >= 24 &&
          (cube.origin[2] ?? 0) >= 42 &&
          end(cube, 2) <= 56 &&
          (cube.origin[1] ?? 0) >= 8 &&
          end(cube, 1) <= 28
        );
      });
      const louvers = hatch.filter(
        (cube) => colour(cube) === "panel" && cube.size[1] === 0.3,
      );
      expect(louvers).toHaveLength(22);
      const dividers = hatch.filter(
        (cube) => colour(cube) === "panel" && cube.size[2] === 0.25,
      );
      expect(dividers).toHaveLength(4);
      const knobs = hatch.filter(
        (cube) => colour(cube) === "slat" && cube.size[1] === 0.8,
      );
      expect(knobs).toHaveLength(3);
      const rail = hatch.filter((cube) => colour(cube) === "aluminium");
      const widths = rail.map((cube) => cube.size[2] ?? 0);
      expect(Math.min(...widths)).toBeLessThan(Math.max(...widths));
    }
  });

  it("leaves the left rear wall without a hatch and puts every mirror part in the PBR mirror bone", () => {
    const body = bone("body").cubes ?? [];
    expect(
      body.filter(
        (c) =>
          swatchName(c.uv.north) === "aluminium" &&
          end(c, 0) >= 24 &&
          (c.origin[2] ?? 0) >= 42 &&
          end(c, 2) <= 56 &&
          (c.origin[1] ?? 0) >= 8 &&
          end(c, 1) <= 28,
      ),
    ).toEqual([]);
    const mirror = bone("mirror");
    expect(mirror.parent).toBe("body");
    expect(mirror.cubes).toHaveLength(2 * 6);
    const chrome = regions.find(([name]) => name === "mirror_chrome");
    if (!chrome) throw new Error("Missing mirror chrome");
    const [, u, v, w, h] = chrome;
    for (const cube of cubes("mirror"))
      for (const face of Object.values(cube.uv)) {
        expect(face.uv[0]).toBeGreaterThanOrEqual(u);
        expect(face.uv[1]).toBeGreaterThanOrEqual(v);
        expect(face.uv[0] + face.uv_size[0]).toBeLessThanOrEqual(u + w);
        expect(face.uv[1] + face.uv_size[1]).toBeLessThanOrEqual(v + h);
      }
  });

  it("paints the wall below the entry door like the skirt beside it", () => {
    const body = bone("body").cubes ?? [];
    const tan = swatchUv("tan");
    const outermostAt = (y: number, z: number) =>
      body
        .filter(
          (cube) =>
            !cube.rotation &&
            (cube.origin[1] ?? 0) <= y &&
            end(cube, 1) >= y &&
            (cube.origin[2] ?? 0) <= z &&
            end(cube, 2) >= z &&
            (cube.origin[0] ?? 0) < -23,
        )
        .reduce((a, b) => ((a.origin[0] ?? 0) < (b.origin[0] ?? 0) ? a : b));
    for (const z of [-6, 0, 6]) {
      // y = 11.3 is above the door threshold plate.
      expect(outermostAt(11.3, z).uv.north?.uv, `z=${z}`).toEqual(tan);
    }
  });

  it("starts every grille row exactly on the nose so the panels leave no gap", () => {
    for (const cube of faceCubes) {
      const points = corners(cube);
      for (const y of [8, 34]) {
        const edge = points.filter(([, py]) => near(py, y, 0.25));
        const xs = edge.map(([x]) => x * sideOf(cube));
        expect(Math.min(...xs)).toBeLessThanOrEqual(0);
        expect(Math.max(...xs)).toBeGreaterThan(23.4);
        const nose = edge.find(([x]) => Math.abs(x) < 1);
        expect(nose?.[2]).toBeCloseTo(-54.5 - 0.15 * (y - 8) - 24 * YAW_TAN, 0);
      }
    }
  });

  it("mirrors the left panel onto the right one", () => {
    const centre = (cube: Cube) => {
      const points = corners(cube);
      return [0, 1, 2].map(
        (axis) =>
          points.reduce((sum, point) => sum + (point[axis] ?? 0), 0) / 8,
      );
    };
    const right = faceCubes.filter((cube) => sideOf(cube) > 0).map(centre);
    const left = faceCubes.filter((cube) => sideOf(cube) < 0).map(centre);
    expect(left).toHaveLength(right.length);
    for (const [x = 0, y = 0, z = 0] of left) {
      expect(
        right.some(
          ([rx = 0, ry = 0, rz = 0]) =>
            near(rx, -x) && near(ry, y) && near(rz, z),
        ),
        `mirror of ${x},${y},${z}`,
      ).toBe(true);
    }
  });
});
