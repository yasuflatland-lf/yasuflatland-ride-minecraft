import fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());
const run = (script: string) =>
  python.run(`
import sys, math
sys.path.insert(0, 'tools')
from tool_loader import load_tool
fit = load_tool('suv_seat_fit')
snapshot = load_tool('suv_snapshot')
tilt = load_tool('cube_tilt')
source = snapshot.load()
${script}
`);

it("clears the rider heads, torsos and the windshield plate and preserves untouched cabin geometry", async () => {
  await run(`
sat = tilt.boxes_intersect
fitted = {cube.index: cube for cube in fit.fit(source).cubes}
heads = []
top = 0.74 * 16 + (24 + 8.5) * 0.9375 - 0.4 * 16
half = 4.5 * 0.9375
for i in range(4):
    x, _, z = snapshot.to_game_point(source.pivots[f'seat_{i}'])
    reach = half + 0.5
    heads.append(tilt.corners(dict(origin=(x-reach, top-half*2-0.5, z-reach), size=(2*reach, 2*reach, 2*reach))))
plate = fit.windshield_plate(source)
torsos = [tilt.corners(dict(origin=lo, size=[b-a for a,b in zip(lo,hi)])) for lo,hi in fit.torso_boxes(source)]
for cube in fitted.values():
    points = tilt.corners(snapshot.to_game_cube(cube))
    if 'interior' in cube.groups:
        assert not sat(points, plate), cube.index
    if not fit.seat_drop(cube.index):
        assert all(not sat(points, torso) for torso in torsos), cube.index
for cube in snapshot.select(source, group='root/body/interior'):
    result = fitted[cube.index]
    points = tilt.corners(snapshot.to_game_cube(result))
    assert all(not sat(points, head) for head in heads), cube.index
    assert result.faces == cube.faces
    if cube.index in (4421, 4444, 4478, 4481):
        assert math.isclose(max(p[1] for p in points), 16.26, abs_tol=1e-6)
    if not fit.seat_drop(cube.index):
        original = tilt.corners(snapshot.to_game_cube(cube))
        boxes = [*fit.head_boxes(source), *fit.torso_boxes(source)]
        crossed = any(sat(original, tilt.corners(dict(origin=lo, size=[b-a for a,b in zip(lo,hi)]))) for lo,hi in boxes)
        if not crossed and not sat(original, fit.windshield_plate(source)) and cube.index != fit.CARGO_FLOOR:
            assert cube == result, cube.index
`);
});

it("keeps the front seat fittings against their bases and the rear pedestal above the skid plate", async () => {
  await run(`
fitted = {cube.index: cube for cube in fit.fit(source).cubes}
bounds = lambda index: tilt.bounds([snapshot.to_game_cube(fitted[index])])
for fitting, base in ((4441, 4419), (4464, 4442)):
    assert fit.seat_drop(fitting) == fit.FRONT_DROP
    fl, fh = bounds(fitting)
    bl, bh = bounds(base)
    assert all(fl[i] <= bh[i] and fh[i] >= bl[i] for i in range(3)), fitting
for index in range(4476, 4519):
    assert index not in fitted or bounds(index)[0][1] >= 10.45 - 1e-6, index
`);
});

it("clips the largest remaining slab with its far face fixed on either side of each axis", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 40 }),
      fc.integer({ min: 1, max: 40 }),
      async (width, depth) => {
        await run(`
cube = source.cubes[4421]
length = ${width} + ${depth}
for axis in range(3):
    for sign in (-1, 1):
        size = [2, 2, 2]
        size[axis] = length
        center = [0, 0, 0]
        center[axis] = sign * length / 2
        matrix = (*cube.matrix[:12], *snapshot.to_game_point(center), 1)
        original = cube._replace(size=tuple(size), matrix=matrix)
        lo, hi = [-100]*3, [100]*3
        if sign < 0: lo[axis] = -${depth}
        else: hi[axis] = ${depth}
        result = fit.clip(original, (lo, hi))
        assert result and result.size[axis] == ${width}
        before = tilt.bounds([snapshot.to_game_cube(original)])
        after = tilt.bounds([snapshot.to_game_cube(result)])
        far = int(sign > 0)
        assert after[far][axis] == before[far][axis]
        assert all(before[0][i] <= after[0][i] < after[1][i] <= before[1][i] for i in range(3))
`);
      },
    ),
    { numRuns: 12 },
  );
});
