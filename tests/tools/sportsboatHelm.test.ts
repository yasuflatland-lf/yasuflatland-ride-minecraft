import { afterAll, beforeAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

type Group = "console" | "helm";
type Vector = [number, number, number];
type Bounds = { count: number; min: Vector; max: Vector };
let model: {
  bounds: Record<Group, Bounds>;
  displayFaces: { planeDistance: number; edgeOffsets: number[] }[];
};

beforeAll(async () => {
  model = JSON.parse(
    await worker.run(`import itertools, json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit, add, dot, mul, sub
from sportsboat_helm import build
from sportsboat_model import DISPLAY

kit = Kit()
build(kit)

def corners(cube):
    for signs in itertools.product((-0.5, 0.5), repeat=3):
        yield [
            cube.center[i] + sum(sign * size * axis[i]
                                 for sign, size, axis in zip(signs, cube.size, cube.basis))
            for i in range(3)
        ]

bounds = {}
for group in ("console", "helm"):
    cubes = [cube for cube in kit.cubes if cube.group == group]
    axes = list(zip(*(corner for cube in cubes for corner in corners(cube))))
    bounds[group] = {"count": len(cubes), "min": list(map(min, axes)), "max": list(map(max, axes))}

display_faces = []
gauge_background = bytes((8, 22, 44, 255))
for cube in kit.cubes:
    if cube.group != "helm" or cube.tex is None:
        continue
    # The gauge background identifies the painted plate among the helm textures.
    rgba = cube.tex.rgba
    if not any(rgba[i:i + 4] == gauge_background for i in range(0, len(rgba), 4)):
        continue
    width_axis, height_axis, plate_normal = cube.basis
    facing = 1 if dot(plate_normal, DISPLAY["normal"]) > 0 else -1
    width, height, thickness = cube.size
    face_center = add(cube.center, mul(plate_normal, facing * thickness / 2))
    offset = sub(DISPLAY["center"], face_center)
    display_faces.append({
        "planeDistance": abs(dot(offset, plate_normal)),
        "edgeOffsets": [abs(dot(offset, width_axis)) - width / 2,
                        abs(dot(offset, height_axis)) - height / 2],
    })

print(json.dumps({"bounds": bounds, "displayFaces": display_faces}))
`),
  );
});

const expectedBounds: ({ group: Group } & Bounds)[] = [
  { group: "console", count: 3, min: [-18, 12, 11], max: [18, 24.5, 23] },
  {
    group: "helm",
    count: 461,
    min: [5.15, 17.2, 4.67],
    max: [20.16, 27.4, 16.32],
  },
];

it.each(expectedBounds)(
  "pins the $group cube count and corner bounds",
  ({ group, count, min, max }) => {
    const bounds = model.bounds[group];
    expect(bounds.count).toBe(count);
    for (const axis of [0, 1, 2] as const) {
      expect(Math.abs(bounds.min[axis] - min[axis])).toBeLessThanOrEqual(0.05);
      expect(Math.abs(bounds.max[axis] - max[axis])).toBeLessThanOrEqual(0.05);
    }
  },
);

it("contains the display center on the front face of the painted plate", () => {
  expect(model.displayFaces).toHaveLength(1);
  for (const { planeDistance, edgeOffsets } of model.displayFaces) {
    expect(planeDistance).toBeLessThanOrEqual(0.1);
    for (const offset of edgeOffsets) {
      expect(offset).toBeLessThanOrEqual(0.1);
    }
  }
});
