import { afterAll, assert, beforeAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

type Vector = [number, number, number];
type Cube = {
  center: Vector;
  basis: [Vector, Vector, Vector];
  size: Vector;
  color: Vector;
};

const worker = startPythonWorker();
afterAll(() => worker.close());

let model: {
  hull: { count: number; min: Vector; max: Vector };
  lamps: (Cube & { inner: number[]; outer: number[] })[];
  lampHeight: number;
};

beforeAll(async () => {
  model = JSON.parse(
    await worker.run(`
import itertools, json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, cross, dot, mirror_x, mul, sub
from sportsboat_hull import build
from sportsboat_hull_form import section

def corners(cube, depth_signs=(-1, 1)):
    for signs in itertools.product((-1, 1), (-1, 1), depth_signs):
        yield tuple(center + sum(sign * size * axis[i] / 2
                                for sign, size, axis in zip(signs, cube.size, cube.basis))
                    for i, center in enumerate(cube.center))

def flank_triangles(mirror):
    aft, middle, fore = map(section, (50, 52.4, 54))
    for a, b in ((aft, middle), (middle, fore)):
        c0, c1, r1, r0 = map(mirror, (a["C"], b["C"], b["R"], a["R"]))
        yield c0, c1, r1
        yield c0, r1, r0

def signed_offset(corner, outward, triangles):
    # Extend the inward ray behind its origin to measure buried corners as negative.
    for a, b, c in triangles:
        normal = cross(sub(b, a), sub(c, a))
        distance = dot(sub(corner, a), normal) / dot(outward, normal)
        hit = sub(corner, mul(outward, distance))
        if all(dot(cross(sub(q, p), sub(hit, p)), normal) >= 0
               for p, q in ((a, b), (b, c), (c, a))):
            return distance
    raise ValueError(f"Lens corner misses the bow flank: {corner}")

def lamp_geometry(cube):
    mirror = mirror_x if cube.center[0] < 0 else lambda p: p
    triangles = tuple(flank_triangles(mirror))

    def distances(depth_sign):
        return [signed_offset(corner, cube.basis[2], triangles)
                for corner in corners(cube, (depth_sign,))]

    return dict(center=cube.center, basis=cube.basis, size=cube.size, color=cube.color,
                inner=distances(-1), outer=distances(1))

kit = Kit()
build(kit)
hull = [cube for cube in kit.cubes if cube.group == "hull"]
hull_corners = [point for cube in hull for point in corners(cube)]
print(json.dumps(dict(
    hull=dict(count=len(hull), min=list(map(min, zip(*hull_corners))),
              max=list(map(max, zip(*hull_corners)))),
    lamps=[lamp_geometry(cube) for cube in kit.cubes if cube.group == "headlights"],
    lampHeight=section(52)["R"][1] - 1.5,
)))
`),
  );
});

it("preserves the reference hull cube count and corner bounds", () => {
  expect(model.hull.count).toBe(451);
  const bounds = [
    [model.hull.min, [-21.56, -0.76, -60.42]],
    [model.hull.max, [21.56, 25.54, 60.31]],
  ] as const;
  for (const [actual, expected] of bounds) {
    for (const axis of [0, 1, 2] as const) {
      expect(Math.abs(actual[axis] - expected[axis])).toBeLessThanOrEqual(0.05);
    }
  }
});

it("places two mirrored headlamps flush against the bow flank", () => {
  expect(model.lamps).toHaveLength(2);
  const [starboard, port] = [...model.lamps].sort(
    (a, b) => b.center[0] - a.center[0],
  );
  assert(starboard && port);
  expect(starboard.center[0]).toBeGreaterThan(0);

  for (const lamp of model.lamps) {
    expect(lamp.center[1]).toBeCloseTo(model.lampHeight, 6);
    expect(lamp.center[2]).toBeCloseTo(52, 6);
    expect(lamp.color).toEqual([214, 217, 220]);
    const size = [3, 1.2, 0.3] as const;
    for (const axis of [0, 1, 2] as const) {
      expect(lamp.size[axis]).toBeCloseTo(size[axis], 6);
      expect(Math.hypot(...lamp.basis[axis])).toBeCloseTo(1, 6);
    }
    expect(lamp.basis[0][1]).toBeCloseTo(0, 6);
    expect(lamp.basis[0][2]).toBeGreaterThan(0);
    expect(lamp.basis[1][1]).toBeGreaterThan(0);
    expect(lamp.basis[2][0] * lamp.center[0]).toBeGreaterThan(0);
    for (const distance of lamp.inner) {
      expect(Math.abs(distance)).toBeLessThanOrEqual(0.05);
    }
    for (const distance of lamp.outer) {
      expect(distance).toBeGreaterThan(0);
      expect(distance).toBeLessThanOrEqual(0.35);
    }
  }

  expect([port.center, ...port.basis]).toEqual(
    [starboard.center, ...starboard.basis].map(([x, y, z]) => [
      expect.closeTo(-x, 6),
      expect.closeTo(y, 6),
      expect.closeTo(z, 6),
    ]),
  );
});
