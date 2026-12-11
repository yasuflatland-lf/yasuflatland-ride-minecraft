import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import json, sys
sys.path.insert(0, 'tools')
import suv_reduce as r
from cube_reduce import drop_hidden_faces
from suv_snapshot import Snapshot, SnapshotCube, SnapshotFace

def cube(index, bone, centre, size, *, color=0, alpha=False):
    matrix = (1,0,0,0, 0,1,0,0, 0,0,1,0, *centre,1)
    faces = tuple(SnapshotFace(side, color, .88, 0, 0, 1, False,
                               .5 if alpha else 0, 'plate' if alpha else None, None)
                  for side in ('px','nx','py','ny','pz','nz'))
    groups = ('root', 'body') if bone == 'body' else ('root', 'body', bone)
    return SnapshotCube(index, bone, groups, size, matrix, faces)

def snapshot(*parts):
    return Snapshot(parts, dict.fromkeys(r.BONES, (0, 0, 0)))

def dropped(rule, *parts):
    model = r.geometry(snapshot(*parts))
    _, report = drop_hidden_faces(model, {rule: r.HIDDEN_FACE_RULES[rule]})
    return report.by_rule[rule]
`;

it("matches the fixture and maps each frozen cube to its output in bone order", async () => {
  const result = await python.run(`${setup}
source = r.suv_snapshot.load()
reduced, stats = r.reduce_with_statistics(source)
report = reduced.report
assert report._asdict() == stats['total']
assert report.cubes_after <= report.cubes_before == 4553
assert report.faces_after <= report.faces_before
assert all(report.by_rule[name] > 0 for name in r.HIDDEN_FACE_RULES)
assert len(reduced.index_map) == report.cubes_after
assert sorted(i for group in reduced.index_map for i in group) == list(range(4553))
outputs = [(bone['name'], cube) for bone in reduced.geometry['bones'] for cube in bone.get('cubes', [])]
for (bone, output), group in zip(outputs, reduced.index_map, strict=True):
    assert group and all(source.cubes[i].bone == bone for i in group)
    assert not any(key.startswith('_') for key in output)
assert [group for group in reduced.index_map if len(group) > 1] == [
    [2287,2288,2289,2290,2296], [4244,4331,4332], [4484,4497], [4486,4508]]
print(json.dumps(stats))
`);
  expect(JSON.parse(result)).toEqual(
    JSON.parse(
      readFileSync("tests/tools/fixtures/suv-reduce-report.json", "utf8"),
    ),
  );
}, 60_000);

it("puts the spike +x face on the east side of the mirrored game cube", async () => {
  await python.run(`${setup}
part = cube(0, 'body', (3, 0, 0), (1, 1, 1))
faces = list(part.faces)
faces[0] = faces[0]._replace(color=5)
model = r.geometry(snapshot(part._replace(faces=tuple(faces))))
body = model['bones'][1]['cubes'][0]
assert body['origin'][0] == -3.5
assert body['uv']['east']['material'][0] == 5
assert all(body['uv'][side]['material'][0] == 0 for side in ('west', 'up', 'down', 'south', 'north'))
`);
});

it("preserves every headlight and cutout face in the hidden-face pass", async () => {
  await python.run(`${setup}
model = r.geometry(r.suv_snapshot.load())
result, _ = drop_hidden_faces(model, r.HIDDEN_FACE_RULES)
def protected(model):
    return {c['_snapshot']: c['uv'] for b in model['bones'] for c in b.get('cubes', [])
            if c['cutout'] or b['name'] == 'headlights'}
assert protected(model) == protected(result)
`);
}, 60_000);

it("drops the skid underside while keeping rods, thick parts and raised plates", async () => {
  await python.run(`${setup}
parts = [cube(i, 'body', (i*10, y, 0), size) for i,(y,size) in enumerate([
    (10.5,(4,.45,4)), (10,(4,.2,.2)), (10,(4,1,4)), (13,(4,.45,4)), (10.92,(11.8,.11,2.75))])]
assert dropped('ground_plate_underside', *parts) == 1
`);
});

it("matches exactly the three skid panels of the frozen snapshot", async () => {
  await python.run(`${setup}
model = r.geometry(r.suv_snapshot.load())
hit = sorted(c['_snapshot'] for b in model['bones'] for c in b.get('cubes', [])
             if r.HIDDEN_FACE_RULES['ground_plate_underside'](c, 'down'))
assert hit == [2399, 2400, 2401], hit
`);
}, 60_000);

it("drops a pitched hardtop underside only when its normal points down and a body cube covers it", async () => {
  await python.run(`${setup}
import math
parts = []
for i, (degrees,y) in enumerate([(10,38), (80,38), (0,35)]):
    c = cube(i,'body',(i*20,y,0),(8,.45,4))
    a = math.radians(degrees)
    parts.append(c._replace(matrix=(1,0,0,0, 0,math.cos(a),math.sin(a),0,
                                    0,-math.sin(a),math.cos(a),0, *c.matrix[12:])))
    parts.append(cube(10 + i,'body',(i*20,y-1,0),(12,4,8)))
assert dropped('roof_underside', *parts) == 1
assert dropped('roof_underside', *parts[::2][:1]) == 0
`);
});

it("keeps the cabin ceiling visible from the seats and along a grid under the hardtop", async () => {
  await python.run(`${setup}
from cube_tilt import apply_matrix
from face_cull import _Box
from face_sides import FACE_SIDES

def prepare(model):
    return [(_Box(c), c['uv']) for b in model['bones'] for c in b.get('cubes', [])]

def first_hit(boxes, x, y, z):
    best = None
    for box, uv in boxes:
        p = box._transform(box.inverse, [x, y, z])
        q = box._transform(box.inverse, [x, y + 1, z])
        direction = [b - a for a, b in zip(p, q)]
        near, far, entry = -1e9, 1e9, None
        for axis in range(3):
            if abs(direction[axis]) < 1e-12:
                if not box.lo[axis] <= p[axis] <= box.hi[axis]:
                    break
                continue
            t0 = (box.lo[axis] - p[axis]) / direction[axis]
            t1 = (box.hi[axis] - p[axis]) / direction[axis]
            if min(t0, t1) > near:
                near, entry = min(t0, t1), (axis, 0 if direction[axis] > 0 else 1)
            far = min(far, max(t0, t1))
        else:
            if entry and 1e-9 < near < far:
                side = next(s for s in FACE_SIDES if (s.axis, s.end) == entry)
                if side.name in uv and (best is None or near < best[0]):
                    normal = apply_matrix(box.rotation, list(side.normal))
                    best = (near, side.name, normal[1])
    return best

source = r.suv_snapshot.load()
before = prepare(r.geometry(source))
after = prepare(r.reduce(source).geometry)
for x, z in ((-7.3, -2.4), (-9.8, 17.8)):
    hit = first_hit(after, x, 33, z)
    assert hit and hit[2] < -0.5 and 3 < hit[0] < 8, hit
checked = 0
for x in range(-12, 13, 3):
    for z in range(-24, 41, 4):
        expected = first_hit(before, x, 33, z)
        actual = first_hit(after, x, 33, z)
        assert (expected is None) == (actual is None), (x, z, expected, actual)
        if expected:
            assert abs(expected[0] - actual[0]) < 1e-6 and expected[1] == actual[1], (x, z, expected, actual)
            checked += expected[2] < -0.5
assert checked > 20, checked
`);
}, 120_000);

it("uses the union of adjoining opaque volumes in the same wheel", async () => {
  await python.run(`${setup}
wheel = 'wheel_fl'
target = cube(0,wheel,(0,1,0),(4,1,2))
def hidden(right, shift=0):
    parts = [target, cube(1,wheel,(-1,2,0),(2,1,2)), cube(2,right,(1+shift,2,0),(2,1,2))]
    model = r.geometry(snapshot(*parts))
    return r.HIDDEN_FACE_RULES['wheel_interior'](model['bones'][2]['cubes'][0], 'up')
assert hidden(wheel) and not hidden('wheel_fr') and not hidden(wheel, .1)
`);
});

it("identifies the liner by material and accepts a plain body occluder", async () => {
  await python.run(`${setup}
outer = cube(1,'body',(0,3,0),(4,2,4))
def count(color):
    return dropped('wheel_well_liner', cube(0,'body',(0,1,0),(2,2,2),color=color), outer)
assert count(0x232629) == 1 and count(0x232628) == 0
`);
});

it("preserves transparent-texel plates through rules, culling and merging", async () => {
  await python.run(`${setup}
parts = snapshot(cube(0,'body',(0,10,0),(2,.4,2), alpha=True),
                 cube(1,'body',(2,10,0),(2,.4,2), alpha=True),
                 cube(2,'body',(1,10,0),(6,2,4)))
original = r.geometry(parts)['bones'][1]['cubes']
result = r.reduce(parts)
assert result.index_map == [[0],[1],[2]]
for i in (0,1):
    plate = result.geometry['bones'][1]['cubes'][i]
    assert plate == {k:v for k,v in original[i].items() if not k.startswith('_')}
    assert plate['cutout'] and [f['uv'] for f in plate['uv'].values()] == [[i,j] for j in range(6)]
`);
});

it("attributes cubes hidden through a chain of occluders to the surviving owner", async () => {
  await python.run(`${setup}
def groups(*parts):
    result = r.reduce(snapshot(*parts))
    assert sorted(i for group in result.index_map for i in group) == list(range(len(parts)))
    return result.index_map
body = [cube(i,'body',(0,20,0),(size,size,size)) for i, size in enumerate((1,2,3))]
assert groups(*body) == [[0,1,2]]
wheel = [cube(i,'wheel_fl',(0,20,0),(size,size,size)) for i, size in enumerate((1,2))]
assert groups(*wheel) == [[0,1]]
liner = [cube(0,'body',(0,3,0),(2,2,2),color=0x232629), cube(1,'body',(0,3,0),(6,6,6))]
assert groups(*liner) == [[0,1]]
`);
});

it("keeps cutout cubes out of the merge and the buried-face cull", async () => {
  await python.run(`${setup}
import dataclasses
from cube_reduce import merge_coplanar_cubes
from face_cull import cull_buried_faces
unprotected = dataclasses.replace(r.POLICY, protected_cube=lambda bone, cube: False)
def body(*parts):
    model = r.geometry(snapshot(*parts))
    for part in model['bones'][1]['cubes']:
        for key in [k for k in part if k.startswith('_')]:
            del part[key]
    return {'description': model['description'], 'bones': [model['bones'][1]]}
pair = body(cube(0,'body',(0,10,0),(2,2,2)), cube(1,'body',(2,10,0),(2,2,2)))
for part in pair['bones'][0]['cubes']:
    part['cutout'] = True
assert merge_coplanar_cubes(pair, r.POLICY)[2] == [[0], [1]]
assert merge_coplanar_cubes(pair, unprotected)[2] == [[0, 1]]
buried = body(cube(0,'body',(0,10,0),(1,1,1), alpha=True), cube(1,'body',(0,10,0),(4,4,4)))
assert cull_buried_faces(buried, r.POLICY).removed_faces == 0
assert cull_buried_faces(buried, unprotected).removed_faces == 6
`);
});
