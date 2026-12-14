import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";
import { checkComponent } from "./suvPlateComponent";

checkComponent("dash", {
  count: 13,
  allocation: 18,
  assemblies: {
    interior_dash: 2,
  },
  cubes: "3674664bac86c75284429424012d362b64bd0bf5066bef567dd5898a0a893a7b",
  tags: "8e2a3831bbd711638983f406f92db3ae74d34ea17acc21c570777c65f963d199",
});

const worker = startPythonWorker();
afterAll(() => worker.close());

it("keeps raised parts in front of the dash and clear of neighboring zones", async () => {
  await worker.run(`
from itertools import product
import sys
sys.path.insert(0, "tools")
from suv_plate_cockpit import CLIMATE, CLUSTER, DASH_FACE, DASH_FACE_Z, SCREEN, SLOT_VENT, SWITCHES
from suv_plate_dash import build
from suv_plate_model import SuvKit

kit = SuvKit().area("interior")
build(kit)
shell = [cube for cube, tag in zip(kit.cubes, kit.tags) if tag.assembly == "interior_dash"]
assert len(shell) == 6
for cube, tag in zip(kit.cubes, kit.tags):
    corners = [
        tuple(cube.center[i] + sum(s * axis[i] * size / 2
                                  for s, axis, size in zip(signs, cube.basis, cube.size))
              for i in range(3))
        for signs in product((-1, 1), repeat=3)
    ]
    xs, ys, zs = zip(*corners)
    assert max(ys) < 32.32, tag
    if cube in shell:
        continue
    assert min(zs) > DASH_FACE_Z, tag
    assert DASH_FACE.x0 <= min(xs) <= max(xs) <= DASH_FACE.x1, tag
    assert DASH_FACE.y0 <= min(ys) <= max(ys) <= DASH_FACE.y1, tag
    for zone in (SCREEN, SLOT_VENT, CLIMATE, SWITCHES, CLUSTER):
        assert max(xs) <= zone.x0 or min(xs) >= zone.x1 or max(ys) <= zone.y0 or min(ys) >= zone.y1, (tag, zone)
`);
});
