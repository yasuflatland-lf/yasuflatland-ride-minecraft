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
  lamps: (Cube & { inner: number[]; outer: number[]; buriedSamples: number })[];
  lampHeight: number;
};

beforeAll(async () => {
  model = JSON.parse(
    await worker.run(`
import itertools, json, math, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, dot, mul, sub
from sportsboat_hull import build, flank_paint
from sportsboat_hull_form import section

def cube_points(cube, width_steps, height_steps, depth_steps):
    for signs in itertools.product(width_steps, height_steps, depth_steps):
        yield tuple(center + sum(sign * size * axis[i] / 2
                                for sign, size, axis in zip(signs, cube.size, cube.basis))
                    for i, center in enumerate(cube.center))

ends = (-1, 1)
grid = tuple(step / 20 for step in range(-20, 21))

class HullKit(Kit):
    def __init__(self):
        super().__init__()
        self.flank = []

    def quad(self, a, b, c, d, paint, **options):
        start = len(self.cubes)
        super().quad(a, b, c, d, paint, **options)
        if paint is flank_paint:
            self.flank.extend(self.cubes[start:])

def local_coordinates(point, cube):
    delta = sub(point, cube.center)
    return tuple(dot(delta, axis) / size for axis, size in zip(cube.basis, cube.size))

def opaque_texel(cube, x, y):
    if cube.tex is None:
        return True
    w, h, rgba = cube.tex
    i = min(w - 1, max(0, math.floor((x + 0.5) * w)))
    j = min(h - 1, max(0, math.floor((y + 0.5) * h)))
    return rgba[(j * w + i) * 4 + 3] > 0

def inside_opaque_cube(point, cube):
    x, y, z = local_coordinates(point, cube)
    return max(abs(x), abs(y), abs(z)) <= 0.5 and opaque_texel(cube, x, y)

def signed_offset(point, outward, plates):
    distances = []
    for plate in plates:
        normal = plate.basis[2]
        along_ray = dot(outward, normal)
        # Kit.flat winding may point inward on one side of the hull.
        face_depth = math.copysign(plate.size[2] / 2, along_ray)
        distance = (dot(sub(point, plate.center), normal) - face_depth) / along_ray
        hit = sub(point, mul(outward, distance))
        x, y, _ = local_coordinates(hit, plate)
        if max(abs(x), abs(y)) <= 0.5 and opaque_texel(plate, x, y):
            distances.append(distance)
    # At overlapping plate edges, use the outermost opaque face.
    return min(distances)

def lamp_geometry(cube):
    outer_points = list(cube_points(cube, grid, grid, (1,)))
    min_z = min(p[2] for p in outer_points)
    max_z = max(p[2] for p in outer_points)
    nearby_hull = []
    for part in hull:
        half_span = sum(abs(axis[2]) * size / 2 for axis, size in zip(part.basis, part.size))
        if part.center[2] + half_span >= min_z and part.center[2] - half_span <= max_z:
            nearby_hull.append(part)
    flank = [plate for plate in nearby_hull
             if plate in kit.flank and plate.center[0] * cube.center[0] > 0]

    return dict(center=cube.center, basis=cube.basis, size=cube.size, color=cube.color,
                inner=[signed_offset(p, cube.basis[2], flank)
                       for p in cube_points(cube, ends, ends, (-1,))],
                outer=[signed_offset(p, cube.basis[2], flank) for p in outer_points],
                buriedSamples=sum(any(inside_opaque_cube(p, part) for part in nearby_hull)
                                  for p in outer_points))

kit = HullKit()
build(kit)
hull = [cube for cube in kit.cubes if cube.group == "hull"]
hull_corners = [point for cube in hull for point in cube_points(cube, ends, ends, ends)]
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
    expect(lamp.buriedSamples).toBe(0);
    for (const distance of lamp.inner) {
      expect(Math.abs(distance)).toBeLessThanOrEqual(0.05);
    }
    for (const distance of lamp.outer) {
      expect(distance).toBeGreaterThanOrEqual(0.005);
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
