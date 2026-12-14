import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";
import { checkComponent } from "./suvPlateComponent";

checkComponent("center", {
  count: 22,
  allocation: 36,
  assemblies: {},
  cubes: "21aac32041179e4dbec9a10c1fd78b2c468ab59916444bb5af6f12ea2fb56366",
  tags: "e0b11bad552aed85e5954a5175ce1d60c3477bfca9f29a3209c0fa2b59424021",
});

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `
import sys
sys.path.insert(0, "tools")
import suv_plate_center as center
import suv_plate_export as export
from suv_plate_model import SuvKit
from cube_tilt import corners

def build(module):
    kit = SuvKit().area("interior")
    module.build(kit)
    return list(zip(kit.cubes, kit.tags, strict=True))

def points(cube):
    shape, _ = export.plate_export.convert(cube, export.FRAME)
    return [(-x, y, z) for x, y, z in corners(shape)]

stack = build(center)
`;

it("keeps the fixed centre plates inside their zones and ahead of the dash", async () => {
  await worker.run(`${setup}
from suv_plate_cockpit import SCREEN, SLOT_VENT, CLIMATE, SWITCHES, DASH_FACE_Z
zones = (SCREEN, SLOT_VENT, CLIMATE, SWITCHES)
eps = 1e-6
assert len(stack) <= center.ALLOCATION == 36
grouped = [cube._replace(group=tag.assembly) for cube, tag in stack]
assert export.passes.assembly_counts(grouped, center.ASSEMBLIES, export.FRAME) == center.ASSEMBLIES
for cube, tag in stack:
    assert tag.pass_ == export.Pass.FIXED
    assert set(cube.tex.rgba[3::4]) <= {0, 255}
    for x, y, z in points(cube):
        assert z > DASH_FACE_Z, (tag, z)
        assert any(a-eps <= x <= b+eps and c-eps <= y <= d+eps for a,b,c,d in zones), (tag, x, y)
`);
});

it("keeps exported centre plates clear of the dashboard", async () => {
  await worker.run(`${setup}
import suv_plate_dash as dash

def bounds(cube):
    return [(min(axis), max(axis)) for axis in map(tuple, zip(*points(cube)))]

for dash_cube, dash_tag in build(dash):
    dash_bounds = bounds(dash_cube)
    for stack_cube, stack_tag in stack:
        assert any(
            dash_max < stack_min - 1e-6 or stack_max < dash_min - 1e-6
            for (dash_min, dash_max), (stack_min, stack_max) in zip(dash_bounds, bounds(stack_cube))
        ), (dash_tag.region, stack_tag.region)
`);
});

it("keeps the aligned stack clear of every steering rim segment from the driver's eye", async () => {
  await worker.run(`${setup}
from itertools import combinations
import suv_plate_steering as steering
from suv_plate_interior_kit import RUBBER

def project(point):
    x, y, z = point
    return ((x - 7.3) / (-2.4 - z), (y - 32.32) / (-2.4 - z))

def separated(a, b):
    # All point pairs include every convex hull edge, even when a segment is seen end-on.
    for polygon in (a, b):
        for (x, y), (u, v) in combinations(polygon, 2):
            def interval(points):
                values = [(v-y)*px - (u-x)*py for px, py in points]
                return min(values), max(values)
            low, high = interval(a)
            left, right = interval(b)
            if high < left or right < low:
                return True
    return False

region = "interior_steering.solid." + "_".join(map(str, RUBBER))
rim = [list(map(project, points(c))) for c,t in build(steering) if t.region == region]
assert len(rim) == 24
previous = None
for name in ("screen", "vent", "climate", "switches"):
    panel, = [c for c,t in stack if t.region == "interior.center." + name]
    # corners() uses bit 2 for the positive local Z face.
    assert panel.basis[2][2] > 0
    quad = list(map(project, points(panel)[4:]))
    assert all(separated(quad, segment) for segment in rim), name
    if previous is not None:
        assert abs(panel.center[0] - previous.center[0]) < 1e-6
        assert separated(quad, list(map(project, points(previous)))), name
    previous = panel
`);
});
