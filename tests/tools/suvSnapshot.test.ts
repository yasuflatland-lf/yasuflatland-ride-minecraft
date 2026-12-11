import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const template = "tools/templates/suv_rubicon";
const python = startPythonWorker();
afterAll(() => python.close());

it("matches the recorded digest of the decompressed export", () => {
  const frozen = readFileSync(`${template}/FROZEN.md`, "utf8");
  const digest = frozen.match(/^cubes\.json sha256 ([0-9a-f]{64})$/m)?.[1];
  expect(digest).toBe(
    "91b80bf58b5a862b7ac83daa2920eb56d9d49fd2fe7ecb5be9f88f6c3bb2f591",
  );
  const bytes = gunzipSync(readFileSync(`${template}/cubes.json.gz`));
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(digest);
});

it("loads typed cubes, spike faces and region metadata and preserves every cube in the game frame", async () => {
  const result = await python.run(`
import gzip, json, math, sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, 'tools')
from tool_loader import load_tool
s = load_tool('suv_snapshot')
tilt = load_tool('cube_tilt')
snapshot = s.load()
with gzip.open(s.TEMPLATE_DIR / 'cubes.json.gz', 'rt', encoding='utf-8') as source:
    raw_cubes = json.load(source)['cubes']
assert len(raw_cubes) == len(snapshot.cubes)
assert type(snapshot) is s.Snapshot and type(snapshot.cubes) is tuple
assert len(snapshot.cubes) == 4553
assert type(snapshot.pivots) is dict
assert all(type(p) is tuple and len(p) == 3 for p in snapshot.pivots.values())

wheels = dict.fromkeys(('wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'), 441)
doors = dict(door_fl=23, door_fr=23, door_rl=19, door_rr=19)
groups = dict(spare=443, interior=199, headlights=8, **wheels, **doors)
assert sum(c.groups == ('root', 'body') for c in snapshot.cubes) == 2055
for group, count in groups.items():
    bone = 'body' if group in ('spare', 'interior') else group
    assert len(s.select(snapshot, group=group, bone=bone)) == count, group
assert s.select(snapshot, group='body') == snapshot.cubes
assert s.select(snapshot, group='interior', bone='headlights') == ()
assert s.select(snapshot, exclude_group='spare') == tuple(c for c in snapshot.cubes if 'spare' not in c.groups)

assert set(snapshot.pivots) == {'root', 'body', 'headlights', 'exhaust', *wheels, *doors,
                                'seat_0', 'seat_1', 'seat_2', 'seat_3'}
driver = s.to_game_point(snapshot.pivots['seat_0'])
assert driver == (-7.3, 20.6, -2.4)
assert driver[2] < s.to_game_point(snapshot.pivots['seat_2'])[2] == 17.8
shipped = Path('packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json')
if shipped.is_file():
    bones = json.loads(shipped.read_bytes())['minecraft:geometry'][0]['bones']
    seat = next(b for b in bones if b['name'] == 'seat_0')
    assert seat['pivot'][0] < 0

regions = set()
game_cubes = []
for index, cube in enumerate(snapshot.cubes):
    assert type(cube) is s.SnapshotCube and cube.index == index
    assert all(type(v) is tuple for v in (cube.groups, cube.matrix, cube.size, cube.faces))
    raw = raw_cubes[index]
    assert cube.bone == raw['bone'] and cube.groups == tuple(raw['groups'])
    assert cube.size == tuple(raw['size']) and cube.matrix == tuple(raw['matrixWorld'])
    assert len(cube.faces) == 6 == len(raw['faces'])
    for name, face, raw_face in zip(('px', 'nx', 'py', 'ny', 'pz', 'nz'), cube.faces, raw['faces']):
        assert (face is None) == (raw_face is None)
        if face is not None:
            assert type(face) is s.SnapshotFace and face.face == name == raw_face['face']
            assert (face.color, face.roughness, face.metalness, face.emissive) == (
                raw_face['color'], raw_face['roughness'], raw_face['metalness'], raw_face['emissive'])
            assert (face.opacity, face.transparent, face.alpha_test) == (
                raw_face['opacity'], raw_face['transparent'], raw_face['alphaTest'])
            assert face.map == raw_face.get('map') and face.map_meta == raw_face.get('mapMeta')
            if face.map is not None:
                assert type(face.map_meta) is dict and face.map_meta
                regions.add(face.map)
    game = s.to_game_cube(cube)
    game_cubes.append(game)
    assert set(game) == ({'origin', 'size', 'pivot', 'rotation'} if any(game.get('rotation', []))
                         else {'origin', 'size'})
    corners = tilt.corners(game)
    for n in range(8):
        local = [size * (((n >> j) & 1) - 0.5) for j, size in enumerate(raw['size'])]
        m = raw['matrixWorld']
        world = [m[12+i] + sum(m[4*j+i] * local[j] for j in range(3)) for i in range(3)]
        # Mirroring x exchanges the two local x endpoints in cube_tilt's bit order.
        expected = (-world[0], world[1], world[2])
        assert math.dist(corners[n ^ 1], expected) < 0.01, (index, n, expected, corners[n ^ 1])

assert len(regions) == 1394
assert regions == {p.stem for p in (s.TEMPLATE_DIR / 'regions').glob('*.png') if p.is_file()}
compound = tilt.compound_cubes(game_cubes)
tilt.assert_axes(game_cubes, {'suv_snapshot': compound},
                 {'suv_snapshot': {'owner': 'suv_snapshot', 'cubes': 3112}})
print(json.dumps(Counter(tilt.axis_count(c) for c in game_cubes)))
`);
  expect(JSON.parse(result)).toEqual({ 0: 326, 1: 1115, 2: 1548, 3: 1564 });
});

it("chooses the sparsest Euler branch and folds locked axes into one turn", async () => {
  await python.run(`
import sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
s = load_tool('suv_snapshot')
tilt = load_tool('cube_tilt')
for rotation, expected in [
    ([180, 40, 180], [0, 140, 0]),
    ([150, 30, 140], [-30, 150, -40]),
    ([25, 90, 60], [0, 90, 35]),
    ([25, -90, 60], [0, -90, 85]),
]:
    r = tilt.cube_matrix(rotation)
    signs = (-1, 1, 1)
    matrix = tuple(r[i][j] * signs[i] * signs[j] if i < 3 else 0
                   for j in range(3) for i in range(4)) + (0, 0, 0, 1)
    cube = s.SnapshotCube(0, 'body', (), (2, 4, 6), matrix, ())
    assert s.to_game_cube(cube)['rotation'] == expected, rotation
`);
});
