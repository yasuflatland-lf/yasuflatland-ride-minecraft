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

def cube(index, centre, size, degrees=0, *, bone='body', metal=0.0):
    c, t = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    matrix = (c, t, 0, 0, -t, c, 0, 0, 0, 0, 1, 0, *centre, 1)
    face = s.SnapshotFace('py', 0x3167C4, 0.7, metal, 0, 1.0, False, 0.5, None, None)
    return s.SnapshotCube(index, bone, ('root', bone), size, matrix,
                          (None, None, face, None, None, None))

def louvres(origin=(0, 0, 0), count=10, *, metal=0.0):
    x, y, z = origin
    return tuple(cube(i + 1, (x + i * 0.9, y, z), (0.35, 0.08, 2), (-1)**i * 9, metal=metal)
                 for i in range(count))
`;

const platePrelude = `${prelude}
# Right and down follow the view from outside each face.
outside_axes = {
    'px': ((0, 1), (2, -1), (1, -1)),
    'nx': ((0, -1), (2, 1), (1, -1)),
    'py': ((1, 1), (0, 1), (2, 1)),
    'ny': ((1, -1), (0, 1), (2, -1)),
    'pz': ((2, 1), (0, 1), (1, -1)),
    'nz': ((2, -1), (0, -1), (1, -1)),
}

def coloured_cube(index, centre, size, colour):
    block = cube(index, centre, size)
    faces = tuple(block.faces[2]._replace(face=face, color=colour) for face in detail.FACES)
    return block._replace(faces=faces)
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

it("classifies synthetic runs by bone, spacing, shape, and tilt", async () => {
  await python.run(`${prelude}
for bone, size, pitch, tilt, expected in (
    ('wheel_fl', (0.35, 0.08, 2), 0.9, 0, 'lugs'),
    ('body', (0.35, 0.08, 2), 0.9, 0, 'slots'),
    ('body', (0.6, 0.08, 2), 0.9, 0, 'bands'),
    ('body', (0.5, 0.1, 9), 1.6, 0, 'ribs'),
    ('body', (0.9, 0.07, 12), 2.5, 1.2, 'ribs'),
):
    row = tuple(cube(i, (i * pitch, 0, 0), size, tilt, bone=bone) for i in range(5))
    feature, = detail.find_repeated(row)
    assert feature.kind == expected, (expected, feature)

discs = tuple(cube(i, (0, i * 1.6, 0), (2.9, 0.45, 2.9), (-1)**i * 9) for i in range(5))
feature, = detail.find_repeated(discs)
assert feature.kind == 'springs', feature
`);
});

it("requires at least two cubes in a repeated run", async () => {
  await python.run(`${prelude}
try:
    detail.find_repeated(louvres(), min_count=1)
except ValueError:
    pass
else:
    raise AssertionError('expected ValueError for min_count=1')
`);
});

it("falls back to an available source face when the outward slot is empty", async () => {
  await python.run(`${prelude}
block = cube(0, (0, 0, 0), (1, 1, 1))
assert detail._source_face(block, 0, 1) is block.faces[2]
assert detail._source_face(block._replace(faces=(None,) * 6), 0, 1) is None
`);
});

it("renders the outside view and places the plate on each outward face", async () => {
  const coordinate = fc.integer({ min: -20, max: 20 });
  const smallWidth = fc.integer({ min: 1, max: 3 });
  const heights = fc
    .integer({ min: 2, max: 4 })
    .chain((height) =>
      fc.tuple(fc.constant(height), fc.integer({ min: 1, max: height - 1 })),
    );
  await fc.assert(
    fc.asyncProperty(
      fc.tuple(coordinate, coordinate, coordinate),
      smallWidth,
      smallWidth,
      heights,
      async (origin, redWidth, gap, [height, blueHeight]) => {
        await python.run(
          `${platePrelude}
origin, red_width, gap, height, blue_height = json.load(sys.stdin)
width = red_width + gap + 2
identity = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0)

def image_cube(index, coordinates, colour, directions):
    centre = [offset + 0.5 for offset in origin]
    size = [1, 1, 1]
    for (axis, sign), (start, end), extent in zip(directions, coordinates, (width, height)):
        midpoint = (start + end) / 2
        centre[axis] = origin[axis] + (midpoint if sign > 0 else extent - midpoint)
        size[axis] = end - start
    return coloured_cube(index, centre, tuple(size), colour)

assert set(detail.FACES) == set(outside_axes)
for face, ((axis, sign), right, down) in outside_axes.items():
    red = image_cube(0, ((0, red_width), (0, height)), 0xFF0000, (right, down))
    blue = image_cube(1, ((red_width + gap, width), (0, blue_height)), 0x0000FF, (right, down))
    cubes = (red, blue)
    plane = [i for i in range(3) if i != axis]
    plane_sizes = {right[0]: width, down[0]: height}
    plate = detail.PlateSpec(face, tuple(plane_sizes[i] for i in plane), 'plate_test')
    w, h, rgba = detail.render_plate(cubes, plate)
    assert (w, h) == (width * 4, height * 4), face
    assert len(rgba) == w * h * 4, face
    for y in range(h):
        for x in range(w):
            if x < red_width * 4:
                expected = (255, 0, 0, 255)
            elif x >= (red_width + gap) * 4 and y < blue_height * 4:
                expected = (0, 0, 255, 255)
            else:
                expected = (0, 0, 0, 0)
            offset = (y * w + x) * 4
            assert tuple(rgba[offset:offset + 4]) == expected, (face, x, y)

    box = detail._enclose(detail._bounds(detail._corners(block)) for block in cubes)
    baked = detail._plate_cube(cubes, plate, box, (0.7, 0.0, 0))
    depth = detail.PLATE_DEPTH_PX
    outward_centre = box.hi[axis] - depth / 2 if sign > 0 else box.lo[axis] + depth / 2
    assert math.isclose(baked.matrix[12 + axis], outward_centre), face
    assert baked.size[axis] == depth, face
    for i in plane:
        assert baked.matrix[12 + i] == (box.lo[i] + box.hi[i]) / 2, face
        assert baked.size[i] == box.hi[i] - box.lo[i], face
    assert baked.matrix[:12] == identity, face
    assert [slot for slot, painted in zip(detail.FACES, baked.faces) if painted is not None] == [face]
`,
          JSON.stringify([origin, redWidth, gap, height, blueHeight]),
        );
      },
    ),
    { numRuns: 15 },
  );
});

it("paints the nearest cube over the farther cube for every face and both index orders", async () => {
  await python.run(`${platePrelude}
for face, ((axis, sign), _, _) in outside_axes.items():
    size = tuple(1 if i == axis else 2 for i in range(3))
    outer_centre = tuple(sign * 2 if i == axis else 0 for i in range(3))
    plate = detail.PlateSpec(face, (2, 2), 'plate_test')
    for outer_index in (0, 1):
        outer = coloured_cube(outer_index, outer_centre, size, 0x0000FF)
        inner = coloured_cube(1 - outer_index, (0, 0, 0), size, 0xFF0000)
        w, h, rgba = detail.render_plate((outer, inner), plate)
        assert (w, h) == (8, 8), face
        assert rgba == bytes((0, 0, 255, 255)) * (w * h), (face, outer_index)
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

it("rejects two individually safe rows when their joint removal exposes the silhouette", async () => {
  await python.run(`${prelude}
slab = cube(0, (0, -0.5, 0), (20, 1, 10))
row_a = tuple(cube(i + 1, (i, 3, 0), (0.5, 6, 0.5)) for i in range(4))
row_b = tuple(cube(i + 5, (i, 3, 0.75), (0.5, 6, 0.5)) for i in range(4))
original = s.Snapshot((slab, *row_a, *row_b), {})
move_a = detail.DetailMove(detail.Feature('row_a', (1, 2, 3, 4), 'ribs'),
                           detail.PlateSpec('py', (3.5, 0.5), 'plate_a'))
move_b = detail.DetailMove(detail.Feature('row_b', (5, 6, 7, 8), 'ribs'),
                           detail.PlateSpec('py', (3.5, 0.5), 'plate_b'))
for move in (move_a, move_b):
    assert len(detail.apply_moves(original, [move]).cubes) == 6, move.feature.name

try:
    detail.apply_moves(original, [move_a, move_b])
except ValueError as error:
    assert 'moves together define the silhouette' in str(error), error
else:
    raise AssertionError('expected ValueError for joint silhouette')
`);
});

it("preserves shared outward metalness and rejects mixed plate material", async () => {
  await python.run(`${prelude}
slab = cube(0, (4, -0.5, 0), (20, 1, 10))
row = louvres((0, 0.1, 0), metal=0.15)
original = s.Snapshot((slab, *row), {})
feature, = detail.find_repeated(original.cubes)
plate = detail.plate_for(feature, original)
move = detail.DetailMove(feature, plate)
result = detail.apply_moves(original, [move])
face, = (face for face in result.cubes[1].faces if face is not None)
assert face.metalness == 0.15

first = row[0]
different = first._replace(faces=(None, None, first.faces[2]._replace(metalness=0.3), None, None, None))
mixed = original._replace(cubes=(slab, different, *row[1:]))
try:
    detail.apply_moves(mixed, [move])
except ValueError as error:
    assert str(error) == f'{feature.name}: mixed material on plate', error
else:
    raise AssertionError('expected ValueError for mixed material')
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

it("bakes each safe frozen candidate in place and preserves the other cubes", async () => {
  await python.run(`${prelude}
snapshot = s.load()
features = detail.find_repeated(snapshot.cubes)
springs = (2320, 2334, 2371, 2385)
ribs = (3800, 3820)
assert {feature.cube_indices[0]: feature.kind for feature in features} == {
    **dict.fromkeys(springs, 'springs'), **dict.fromkeys(ribs, 'ribs'), 4208: 'bands',
}
assert all(feature.kind != 'louvres' for feature in features)

for feature, candidate in zip(features, detail.candidate_report(features, snapshot)):
    if candidate['silhouette']:
        continue
    indices = feature.cube_indices
    first = indices[0]
    plate = detail.plate_for(feature, snapshot)
    result = detail.apply_moves(snapshot, [detail.DetailMove(feature, plate)])
    assert len(result.cubes) == len(snapshot.cubes) - len(indices) + 1, feature.name
    face, = (face for face in result.cubes[first].faces if face is not None)
    before = [block._replace(index=0) for i, block in enumerate(snapshot.cubes) if i not in indices]
    after = [block._replace(index=0) for i, block in enumerate(result.cubes) if i != first]
    assert after == before, feature.name
    if first in springs:
        assert (face.roughness, face.metalness) == (0.5, 0), feature.name
    elif first in ribs:
        assert face.metalness == 0.15, feature.name
    elif first == 4208:
        assert (face.roughness, face.metalness) == (0.4, 0.3), feature.name
`);
});
