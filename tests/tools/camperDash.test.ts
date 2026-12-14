import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { areaCubes } from "../packs/camper/helpers";
import {
  type Cube,
  type Triple,
  turn,
  turnedCorners,
} from "../support/geometry";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());
let dash: {
  cubes: Cube[];
  groups: Record<string, Cube[]>;
  geometry: {
    face_origin: Triple;
    face_normal: Triple;
    column_entry: Triple;
    shelf_y: number;
  };
};
beforeAll(async () => {
  dash = JSON.parse(
    await python.run(`import json,sys
from dataclasses import asdict
sys.path.insert(0,"tools")
from tool_loader import load_tool
cab=load_tool("camper_cab")
area=cab.build()
groups={}
cubes=[c for cs in area.values() for c in cs]
for c in cubes:
    groups.setdefault(getattr(c,"group","hardware"),[]).append(c)
print(json.dumps(dict(cubes=cubes,groups=groups,geometry=asdict(cab.dash.DASH_GEOMETRY))))`),
  );
});
const sub = (a: Triple, b: Triple): Triple => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rotated = (cube: Cube, p: Triple) =>
  turn(p, cube.pivot ?? [0, 0, 0], cube.rotation ?? [0, 0, 0]);

// Slabs are measured in each cube's local axes, including oblique end-cap pieces.
const prepare = (cube: Cube) => {
  const zero = rotated(cube, [0, 0, 0]);
  const axes = (
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as Triple[]
  ).map((p) => sub(rotated(cube, p), zero));
  return {
    axes,
    lo: cube.origin.map((v, i) => v + dot(zero, axes[i] as Triple)),
    size: cube.size,
  };
};
const hit = (eye: Triple, target: Triple, box: ReturnType<typeof prepare>) => {
  let lo = 0,
    hi = 1.00001;
  const direction = sub(target, eye);
  for (let i = 0; i < 3; i++) {
    const axis = box.axes[i] as Triple;
    const start = dot(eye, axis),
      velocity = dot(direction, axis);
    const min = box.lo[i] ?? 0,
      max = min + (box.size[i] ?? 0);
    if (Math.abs(velocity) < 1e-10) {
      if (start < min || start > max) return false;
    } else {
      const a = (min - start) / velocity,
        b = (max - start) / velocity;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
      if (lo > hi) return false;
    }
  }
  return hi > 0 && lo < 1.00001;
};

describe("camper shallow dash", () => {
  it("keeps instrument pixels identical when libm results move by one ulp", async () => {
    expect(
      JSON.parse(
        await python.run(`import json, math, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('camper_dash')
kit = load_tool('camper_kit')
expected = m.instrument_images()
functions = {name: getattr(math, name) for name in ('sin', 'cos', 'hypot')}
results = []
try:
    for direction in (-math.inf, math.inf):
        for name, function in functions.items():
            setattr(math, name, lambda *args, f=function, d=direction: math.nextafter(f(*args), d))
        results.append(m.instrument_images() == expected)
finally:
    for name, function in functions.items():
        setattr(math, name, function)
print(json.dumps(results))`),
      ),
    ).toEqual([true, true]);
  });

  it("uses binary plates within the cab allocation and declares the two leaning wall halves", async () => {
    await python.run(`
import sys
sys.path.insert(0,"tools")
from tool_loader import load_tool
cab=load_tool("camper_cab")
area=cab.build()
assert sum(map(len,area.values())) <= cab.ALLOCATION == 250
assert cab.ASSEMBLIES == {k:len(v) for k,v in area.assemblies.items()} == {"cab_firewall":2}
assert all(c.group=="firewall" for c in area.assemblies["cab_firewall"])
images=cab.dash.instrument_images()
for piece in cab._pieces():
    tile=piece.cube.tex
    alpha=set(tile.rgba[3::4])
    assert 255 in alpha and alpha <= {0,255}
    assert piece.bone == ("body_cutout" if 0 in alpha else "body")
    if piece.cube.group in images:
        image=images[piece.cube.group]
        assert tile.rgba==bytes(c for row in reversed(image) for pixel in reversed(row) for c in pixel)
assert cab.dash.CORE_TOP_Y==34.89999
assert cab.dash.COLUMN_HUB==(-14.29,35.2,-50.7)
assert cab.dash.DASH_SHIFT==6
`);
  });

  it("follows the windshield V with straight edges and seats both armrests flush", () => {
    const edges = (dash.groups.hardware ?? []).filter((c) => c.rotation?.[1]);
    expect(edges).toHaveLength(2);
    const ends = edges.flatMap((c) => {
      const [x, y, z] = c.origin;
      const points = [x, x + c.size[0]].map((u) =>
        rotated(c, [u, y + c.size[1], z]),
      );
      for (const [u, v, w] of points) {
        expect(v).toBeCloseTo(35, 5);
        expect(w).toBeCloseTo(
          -56.873 + Math.abs(u) * Math.tan((8 * Math.PI) / 180),
          3,
        );
      }
      return points;
    });
    expect(Math.min(...ends.map((p) => p[0]))).toBeCloseTo(-23.25, 2);
    expect(Math.max(...ends.map((p) => p[0]))).toBeCloseTo(23.25, 2);

    for (const side of [-1, 1]) {
      const trim = dash.cubes.filter(
        (c) => Math.sign(c.origin[0]) === side && !c.rotation,
      );
      const panel = trim.find((c) => c.origin[1] === 16);
      const arms = trim.filter((c) => c.origin[1] === 22);
      expect(arms).toHaveLength(1);
      const arm = arms[0];
      if (!panel || !arm) throw new Error("Missing door trim");
      const range = (c: Cube) =>
        [c.origin[0], c.origin[0] + c.size[0]].map(Math.abs);
      expect(Math.max(...range(arm))).toBeCloseTo(Math.min(...range(panel)), 5);
    }
  });

  it("keeps the gauges on the right and the radio and glove box on the left of the traced face", () => {
    const { face_normal: normal, face_origin: origin, shelf_y } = dash.geometry;
    expect(shelf_y).toBe(35);
    expect(origin[2]).toBeCloseTo(-50.592857, 5);
    expect((Math.atan2(normal[1], normal[2]) * 180) / Math.PI).toBeCloseTo(
      57.25,
      1,
    );
    for (const [name, x] of [
      ["SPEED", 12.7],
      ["QUAD", 18.8],
      ["RADIO", -5.8],
      ["glove box", -16.35],
      ["SMALL", 3.523374],
    ] as const) {
      const cube = dash.groups[name]?.[0];
      if (!cube?.pivot) throw new Error(name);
      expect(cube.pivot[0]).toBeCloseTo(x, 3);
      if (name === "SMALL") {
        expect(cube.rotation).toEqual([35, 0, 0]);
        continue;
      }
      const actual = sub(rotated(cube, [0, 0, 1]), rotated(cube, [0, 0, 0]));
      expect(dot(actual, normal)).toBeGreaterThan(Math.cos(Math.PI / 360));
      for (const p of turnedCorners({ name: "body" }, cube)) {
        expect(Math.abs(dot(sub(p, origin), normal))).toBeLessThan(0.5);
        expect(Math.abs(p[0])).toBeLessThanOrEqual(23.25);
        expect(p[1]).toBeGreaterThanOrEqual(32.2899);
      }
    }
  });

  it("opens the face at the right-hand column and closes it on either side", () => {
    const {
      column_entry: [x, y, z],
      face_normal: [, ny, nz],
    } = dash.geometry;
    expect(x).toBe(14.29);
    expect(y).toBeCloseTo(32.289909, 5);
    expect(z).toBeCloseTo(-46.380142, 5);
    const face = (dash.groups.fascia ?? []).map(prepare);
    const covered = (dx: number) =>
      face.some((box) =>
        hit(
          [x + dx, y + ny + 0.12 * nz, z + nz - 0.12 * ny],
          [x + dx, y - ny + 0.12 * nz, z - nz - 0.12 * ny],
          box,
        ),
      );
    expect([-0.4, -0.25, 0, 0.25, 0.4].map(covered)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it("closes the passenger end and shelf seam from the cabin and outside", () => {
    const shipped = areaCubes("cab").map((e) => e.cube);
    // These independent section datums come from the approved cab profile; they
    // include the shelf seam and the thin cap at the passenger side wall.
    const topZ = -50.59285714285714;
    const slope = 100 / 157;
    const axis = (y: number) => -44.7 + (y - 35.2) / Math.sqrt(3);
    const endY =
      (topZ + 35 / slope + 44.7 + 35.2 / Math.sqrt(3)) /
      (1 / slope + 1 / Math.sqrt(3));
    const eyes: Triple[] = [
      [-40, 38, -45],
      [-25, 57, -48],
      [-35, 40, -67],
      [-34, 23, -35],
      [-40, 34, -49],
      [40, 38, -45],
      [12.5, 44, -35],
    ];
    const targets: Triple[] = [];
    for (const x of [-23.24, -23.205, -23.19, -22.91, -22.89])
      for (const y of [
        23, 25, 27, 29, 31, 32.3, 34.85, 34.9, 34.93, 34.97, 34.99,
      ]) {
        const front =
          -61.738 +
          22.95 * Math.tan((8 * Math.PI) / 180) +
          0.15 * (34.05 - y) +
          5.7;
        const rear = y < endY ? axis(y) : topZ + (35 - y) / slope;
        for (let i = 0; i <= 8; i++)
          targets.push([x, y, front + 0.02 + ((rear - front - 0.04) * i) / 8]);
      }
    for (const [label, cubes] of [
      ["source", dash.cubes],
      ["shipped", shipped],
    ] as const) {
      const boxes = cubes.map(prepare);
      // The shipped model mirrors x, so mirror the rays to keep testing the passenger side.
      const frame = (point: Triple): Triple =>
        label === "shipped" ? [-point[0], point[1], point[2]] : point;
      const leaks: unknown[] = [];
      for (const eye of eyes)
        for (const target of targets)
          if (!boxes.some((box) => hit(frame(eye), frame(target), box)))
            leaks.push({ eye, target });
      expect(targets.length).toBeGreaterThan(400);
      expect(leaks.slice(0, 5), label).toEqual([]);
      expect(leaks, label).toHaveLength(0);
    }
  });
});
