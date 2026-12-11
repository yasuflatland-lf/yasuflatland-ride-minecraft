import { readFileSync } from "node:fs";
import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
const prelude = `
import json, math, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
detail = load_tool('suv_detail')
s = load_tool('suv_snapshot')

def cube(index, centre, size, degrees=0):
    c, t = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    matrix = (c, t, 0, 0, -t, c, 0, 0, 0, 0, 1, 0, *centre, 1)
    face = s.SnapshotFace('py', 0x3167C4, 0.7, 0.0, 0, 1.0, False, 0.5, None, None)
    return s.SnapshotCube(index, 'body', ('root', 'body'), size, matrix,
                          (None, None, face, None, None, None))

def louvres(origin=(0, 0, 0), count=10):
    x, y, z = origin
    return tuple(cube(i + 1, (x + i * 0.9, y, z), (0.35, 0.08, 2), (-1)**i * 9)
                 for i in range(count))
`;

afterAll(() => python.close());

it("finds alternating louvres at a constant pitch and skips irregular rows and touching cubes", async () => {
  await python.run(`${prelude}
row = louvres()
assert detail.find_repeated(row) == [detail.Feature('louvres_body_1', tuple(range(1, 11)), 'louvres')]
irregular = tuple(cube(i, (x, 0, 0), (0.35, 0.08, 2), (-1)**i * 9)
                  for i, x in enumerate((0, 0.7, 1.6, 2.7, 3.4, 4.25, 5.3, 6, 6.8, 7.92)))
wall = tuple(cube(i, (i, 0, 0), (1, 0.08, 2)) for i in range(10))
assert detail.find_repeated(irregular) == []
assert detail.find_repeated(wall) == []
`);
});

it("chains matching row centres and merges adjacent runs of different widths", async () => {
  await python.run(`${prelude}
ribs = tuple(cube(4 * row + i, (i * 4.8, i * 0.04, z), (0.5, 0.1, width))
             for row, (z, width) in enumerate(((0, 8), (8.52, 9), (18.04, 10)))
             for i in range(4))
assert detail.find_repeated(ribs[::-1]) == [detail.Feature('ribs_body_0', tuple(range(12)), 'ribs')]
`);
});

it("replaces a run with one cutout plate across model positions and run lengths", async () => {
  const coordinate = fc.integer({ min: -32, max: 32 });
  await fc.assert(
    fc.asyncProperty(
      fc.tuple(coordinate, coordinate, coordinate),
      fc.integer({ min: 4, max: 12 }),
      async (origin, count) => {
        await python.run(
          `${prelude}
(x, y, z), count = json.load(sys.stdin)
slab = cube(0, (x + 5, y - 0.5, z), (20, 1, 10))
row = louvres((x, y + 0.1, z), count)
other = cube(count + 1, (x + 5, y - 0.5, z), (1, 1, 1))
original = s.Snapshot((slab, *row, other), {'body': (x, y, z)})
feature, = detail.find_repeated(original.cubes)
plate = detail.plate_for(feature, original)
assert plate.face == 'py'
move = detail.DetailMove(feature, plate)
result = detail.apply_moves(original, [move])
assert detail.apply_moves(original, []) is original
assert len(result.cubes) == len(original.cubes) - count + 1
assert [c.index for c in result.cubes] == list(range(len(result.cubes)))
assert result.pivots is original.pivots
assert result.cubes[0] == slab and result.cubes[2] == other._replace(index=2)
baked = result.cubes[1]
assert baked.bone == row[0].bone and baked.groups == row[0].groups
assert baked.matrix[:12] == detail.IDENTITY[:12]
assert baked.size[1] == detail.PLATE_DEPTH_PX
assert math.isclose(baked.matrix[13] + baked.size[1] / 2,
                    y + 0.1 + math.sin(math.radians(9)) * 0.35 / 2
                    + math.cos(math.radians(9)) * 0.08 / 2)
assert sum(face is not None for face in baked.faces) == 1
face = baked.faces[2]
assert face.face == 'py' and face.color == 0xFFFFFF and face.roughness == 0.7
assert face.map == plate.region and face.alpha_test == 0.5 and face.transparent
meta = face.map_meta
rgba = meta['rgba']
assert (meta['w'], meta['h']) == (math.ceil(plate.size_px[0] * 4), 8)
assert len(rgba) == meta['w'] * meta['h'] * 4
assert set(zip(rgba[::4], rgba[1::4], rgba[2::4], rgba[3::4])) == {
    (0, 0, 0, 0), (0x31, 0x67, 0xC4, 255)
}
`,
          JSON.stringify([origin, count]),
        );
      },
    ),
    { numRuns: 20 },
  );
});

it("reports silhouette relief and rejects silhouette, overlap, and invalid plate moves", async () => {
  await python.run(`${prelude}
slab = cube(0, (4, -0.5, 0), (20, 1, 10))
row = louvres((0, 0.1, 0))
bump = cube(11, (4, 1.5, 0), (2, 3, 2))
original = s.Snapshot((slab, *row, bump), {})
feature, = detail.find_repeated(original.cubes)
silhouette = detail.Feature('bump', (11,), 'bands')
assert [entry['silhouette'] for entry in detail.candidate_report([feature, silhouette], original)] == [False, True]
plate = detail.plate_for(feature, original)
move = detail.DetailMove(feature, plate)

for moves, message in (
    ([detail.DetailMove(silhouette, detail.plate_for(silhouette, original))], 'silhouette'),
    ([move, move], 'share cubes'),
    ([move._replace(feature=feature._replace(cube_indices=(-1,)))], 'invalid cube indices'),
    ([move._replace(plate=plate._replace(face='up'))], 'invalid plate face'),
    ([move._replace(plate=plate._replace(size_px=(1, 1)))], 'plate size'),
):
    try:
        detail.apply_moves(original, moves)
    except ValueError as error:
        assert message in str(error), error
    else:
        raise AssertionError(f'expected ValueError for {message}')
`);
});

it("matches the generated report for the frozen snapshot", async () => {
  const fixture = readFileSync(
    "tests/tools/fixtures/suv-detail-candidates.json",
    "utf8",
  );
  const result = await python.run(`${prelude}
snapshot = s.load()
features = detail.find_repeated(snapshot.cubes)
report = detail.candidate_report(features, snapshot)
for feature, candidate in zip(features, report):
    if not candidate['silhouette']:
        plate = detail.plate_for(feature, snapshot)
        cubes = tuple(snapshot.cubes[index] for index in feature.cube_indices)
        width, height, rgba = detail.render_plate(cubes, plate)
        assert len(rgba) == width * height * 4 and any(rgba[3::4]), feature.name
print(json.dumps(report))
`);
  expect(JSON.parse(result)).toEqual(JSON.parse(fixture));
});
