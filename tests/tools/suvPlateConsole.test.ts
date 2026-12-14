import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";
import { checkComponent } from "./suvPlateComponent";

checkComponent("console", {
  count: 15,
  allocation: 15,
  assemblies: {
    interior_console: 1,
  },
  cubes: "9c444835d02ba22186d499f0748434df0bc574aac946ec3298293ae3a1061754",
  tags: "f8e49fca033cec884b57538ef3d9985d4c28cb41f826a7930571e4c46e5b61a9",
});

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `
import sys
sys.path.insert(0, "tools")
import suv_plate_interior as cabin
from suv_plate_model import SuvKit

def build(module):
    kit = SuvKit().area("interior")
    module.build(kit)
    return list(zip(kit.cubes, kit.tags, strict=True))

def bounds(cube):
    for i, center in enumerate(cube.center):
        radius = sum(abs(axis[i]) * width / 2 for axis, width in zip(cube.basis, cube.size))
        yield center - radius, center + radius

console = build(cabin.console)
`;

it("keeps the whole console clear of both buckets and the dashboard assemblies", async () => {
  await worker.run(
    setup +
      `
for module in (cabin.seats, cabin.dash, cabin.center, cabin.cluster, cabin.steering):
    other = build(module)
    for cube, tag in console:
        limits = list(bounds(cube))
        assert max(map(abs, limits[0])) <= 2.5, tag
        for part, part_tag in other:
            if part_tag.assembly == "interior_bench":
                continue
            assert any(hi <= start or end <= lo for (lo, hi), (start, end)
                       in zip(limits, bounds(part))), (tag, part_tag)
`,
  );
});

it("mounts a shorter, thinner transfer lever on the passenger side", async () => {
  await worker.run(
    setup +
      `
parts = {tag.region.removeprefix("interior.console."): list(bounds(cube))
         for cube, tag in console}
for suffix in (".stem", ".grip", ""):
    transfer, shift = (parts[name + suffix] for name in ("transfer", "shift"))
    assert transfer[0][1] < 0 < sum(shift[0])
    assert transfer[1][1] < shift[1][1]
    for axis in (0, 2):
        assert transfer[axis][1] - transfer[axis][0] < shift[axis][1] - shift[axis][0]
for name in ("shift", "transfer"):
    stem, grip, cap = (parts[name + suffix] for suffix in (".stem", ".grip", ""))
    assert stem[1][1] >= grip[1][0] and grip[1][1] >= cap[1][0]
`,
  );
});

it("rasterizes the transfer labels in clean four-texel strokes", async () => {
  await worker.run(
    setup +
      `
from pixel_font import FONT
from suv_plate_console import BLACK, WHITE

cap = next(cube for cube, tag in console if tag.region == "interior.console.transfer")
width, height, rgba = cap.tex
assert (width, height) == (64, 64)
for letter, x, y in (("H", 36, 36), ("L", 16, 8)):
    for row, glyph in enumerate(reversed(FONT[letter])):
        for col, pixel in enumerate(glyph):
            expected = bytes((*(WHITE if pixel == "#" else BLACK), 255))
            for dy in range(4):
                start = ((y + 4 * row + dy) * width + x + 4 * col) * 4
                assert rgba[start:start + 16] == expected * 4, (letter, row, col, dy)
`,
  );
});
