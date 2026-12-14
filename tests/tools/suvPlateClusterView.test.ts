import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";
import { CABIN } from "./suvPlateComponent";

const worker = startPythonWorker();
afterAll(() => worker.close());

it("keeps the gauges and display in sight through the wheel and below the visor", async () => {
  await worker.run(`${CABIN}
from itertools import product
from math import cos, radians, sin
import suv_plate_cluster as cluster
import suv_plate_dash as dash
import suv_plate_steering as steering
from plate_kit import dot, sub
from suv_plate_cockpit import CLUSTER, DASH_FACE_Z

eye = (7.3, 32.32, -2.4)

def blocks(cube, target):
    origin = [dot(sub(eye, cube.center), axis) for axis in cube.basis]
    direction = [dot(sub(target, eye), axis) for axis in cube.basis]
    near, far = 0, 1
    for start, delta, width in zip(origin, direction, cube.size):
        if abs(delta) < 1e-10:
            if abs(start) > width / 2:
                return False
            continue
        a, b = sorted(((-width / 2 - start) / delta, (width / 2 - start) / delta))
        near, far = max(near, a), min(far, b)
        if near > far:
            return False
    tex = cube.tex
    if tex is None:
        return True
    # Flat plates bind the same tile to both depth faces, with no edge UVs.
    for t in (near, far):
        i, j = [min(n - 1, max(0, int(n * (0.5 + (start + t * delta) / width))))
                for n, start, delta, width in zip((tex.w, tex.h), origin, direction, cube.size)]
        if tex.rgba[4 * (j * tex.w + i) + 3]:
            return True
    return False

dash_face, = [c for c, t in build(dash) if t.region == "interior.dash.dash2"]
dash_front = DASH_FACE_Z + dash_face.size[2] / 2

kit = SuvKit().area("interior")
cluster.build(kit)
for cube in kit.cubes:
    (left, right), (bottom, top), (back, _) = bounds(cube)
    assert CLUSTER.x0 - 1e-8 <= left and right <= CLUSTER.x1 + 1e-8
    assert CLUSTER.y0 - 1e-8 <= bottom and top <= CLUSTER.y1 + 1e-8
    assert back > dash_front

steering.build(kit)
face, = [c for c, t in zip(kit.cubes, kit.tags) if t.region == "interior.cluster.face"]
points = list(cluster.GAUGES)
for labels in cluster.NUMERALS:
    for label in labels:
        points.append((label.cu, label.cv))
        width = (4 * len(label.text) - 1) * label.height / 5
        points.extend((label.cu + u * width, label.cv + v * label.height)
                      for u, v in product((-0.5, 0.5), repeat=2))
for x, y in cluster.GAUGES:
    points.extend((x + 0.8 * cos(radians(a)), y + 0.8 * sin(radians(a))) for a in range(0, 360, 10))
d = cluster.DISPLAY
points.append(((d.u0 + d.u1) / 2, (d.v0 + d.v1) / 2))
points.extend(product((d.u0 + 0.05, d.u1 - 0.05), (d.v0 + 0.05, d.v1 - 0.05)))
for u, v in points:
    target = cluster.FACE.at(u, v)
    assert blocks(face, target), target
    for cube, tag in zip(kit.cubes, kit.tags):
        if cube is not face:
            assert not blocks(cube, target), (target, tag.region, cube.center)
`);
});

it("aligns the dial labels with their ticks and leaves space around each glyph", async () => {
  await worker.run(`
import sys
from itertools import combinations
from math import cos, hypot, radians, sin
sys.path.insert(0, "tools")
import suv_plate_cluster as cluster

density = cluster.DENSITY
zero = radians(222)
for (x, y), labels, maximum in zip(cluster.GAUGES, cluster.NUMERALS, (8, 100), strict=True):
    boxes = []
    for label in labels:
        a = radians(222 - 264 * int(label.text) / maximum)
        u, v = (label.cu - x) * density, (label.cv - y) * density
        for offset, axis in ((u, cos(a)), (v, sin(a))):
            assert abs(offset - cluster.LABEL_RADIUS * density * axis) <= 0.500001
            assert abs(offset % 1 - 0.5) < 1e-6
        w, h = 2 * len(label.text) - 0.5, label.height * density / 2
        boxes.append((u, v, w, h))
        # Bound the whole text rectangle against the hub, ticks and needle stroke.
        assert hypot(max(0, abs(u) - w), max(0, abs(v) - h)) > 0.16 * density
        assert hypot(abs(u) + w, abs(v) + h) < (0.96 - 0.067 / 2) * density
        along = u * cos(zero) + v * sin(zero) + w * abs(cos(zero)) + h * abs(sin(zero))
        across = abs(u * sin(zero) - v * cos(zero)) - w * abs(sin(zero)) - h * abs(cos(zero))
        assert max(-along, across) > 0.105 * density / 2
    for (u, v, w, h), (i, j, a, b) in combinations(boxes, 2):
        assert abs(u - i) > w + a or abs(v - j) > h + b
`);
});
