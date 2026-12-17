import { it } from "vitest";
import { CABIN, checkComponent } from "./suvPlateComponent";

const worker = checkComponent("dash", {
  count: 13,
  allocation: 17,
  assemblies: {
    interior_dash: 2,
  },
  cubes: "2cf3d35520422e814190d6cd5553c79c85508a43ec69524e923b42ad2190a31a",
  tags: "8e2a3831bbd711638983f406f92db3ae74d34ea17acc21c570777c65f963d199",
});

it("keeps raised parts in front of the dash and clear of neighboring zones", async () => {
  await worker.run(`${CABIN}
import suv_plate_dash as dash
from suv_plate_cockpit import CLIMATE, CLUSTER, DASH_FACE, DASH_FACE_Z, SCREEN, SLOT_VENT, SWITCHES

parts = build(dash, textures=False)
shell = [cube for cube, tag in parts if tag.assembly == "interior_dash"]
assert len(shell) == 6
for cube, tag in parts:
    (left, right), (bottom, top), (back, _) = bounds(cube)
    assert top < 32.32, tag
    if tag.assembly == "interior_dash":
        continue
    assert back > DASH_FACE_Z, tag
    assert DASH_FACE.x0 <= left <= right <= DASH_FACE.x1, tag
    assert DASH_FACE.y0 <= bottom <= top <= DASH_FACE.y1, tag
    for zone in (SCREEN, SLOT_VENT, CLIMATE, SWITCHES, CLUSTER):
        assert right <= zone.x0 or left >= zone.x1 or top <= zone.y0 or bottom >= zone.y1, (tag, zone)
`);
});
