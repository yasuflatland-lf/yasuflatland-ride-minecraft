import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("builds the fridge within its plate allocation with binary alpha and no assemblies", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
fridge = load_tool("camper_fridge")
area = fridge.build()
assert sum(map(len, area.values())) <= fridge.ALLOCATION == 250
assert fridge.ASSEMBLIES == area.assemblies == {}
cutouts = set()
for piece in fridge._pieces():
    assert piece.assembly is None
    tile = piece.cube.tex
    if tile:
        alpha = set(tile.rgba[3::4])
        assert alpha <= {0, 255}
        if 0 in alpha:
            cutouts.add(piece.bone)
assert cutouts == {"body_cutout", "fridge_top_door", "fridge_bottom_door"}
assert cutouts <= set(fridge.camper_plates.CUTOUT_BONES)
`);
});
