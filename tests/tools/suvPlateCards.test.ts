import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";
import { checkComponent } from "./suvPlateComponent";

checkComponent("cards", {
  count: 22,
  allocation: 22,
  assemblies: {
    interior_front_card: 5,
    interior_rear_card: 9,
  },
  cubes: "60d1017faf3e220a0ad921a9bbff4e32b46197025c4c86a8e326684db72ad3bd",
  tags: "4a57b1c28ef63e7c79e938b6fa100f6ba12a4f4656cb9cb751cc735cc0ba656c",
});

const worker = startPythonWorker();
afterAll(() => worker.close());

it("keeps each card on its door and shares fixed art across mirrored pairs", async () => {
  await worker.run(`
from math import ceil
import sys
sys.path.insert(0, "tools")
from plate_passes import Pass
from suv_plate_cards import build
from suv_plate_model import SuvKit

kit = SuvKit().area("interior")
build(kit)
assert len(kit.cubes) == len(kit.tags) <= 22

pairs = list(zip(kit.cubes, kit.tags))
for name, left_bone, right_bone, start, end, tile_bytes in (
    ("front_card", "door_fl", "door_fr", 0, 5, 97_908),
    ("rear_card", "door_rl", "door_rr", 5, 11, 83_448),
):
    left = pairs[start:end]
    right = pairs[start + 11:end + 11]
    for i, ((l, lt), (r, rt)) in enumerate(zip(left, right)):
        assert (l.group, r.group) == (left_bone, right_bone)
        assert l.tex == r.tex
        assert lt == rt and lt.pass_ == Pass.FIXED
        assert set(l.tex[2][3::4]) <= {0, 255}
        if i == 0:
            assert lt.region == f"interior.{name}.trim"
            assert lt.density == 10
            assert l.tex[:2] == tuple(ceil(length * 10) for length in l.size[:2])
            assert len(l.tex[2]) == tile_bytes
        else:
            assert lt.density == 3
`);
});
