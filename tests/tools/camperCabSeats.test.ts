import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("registers shared cloth and vinyl and builds independent cab seats", async () => {
  await python.run(`
import sys, json
from pathlib import Path
sys.path.insert(0, str(Path('tools').resolve()))
from tool_loader import load_tool
kit = load_tool('camper_kit')
seats = load_tool('camper_cab_seats')
first = seats.build()
assert isinstance(first, kit.AreaCubes)
assert list(first) == ['seat_0', 'seat_1']
assert sum(map(len, first.values())) <= seats.ALLOCATION == 200
assert seats.ASSEMBLIES == {name:len(cubes) for name,cubes in first.assemblies.items()} == {'cab_seats_back_rim':24}
assert set(first) <= set(seats.camper_plates.CUTOUT_BONES)
cutouts = set()
for piece in seats._pieces():
    if piece.assembly:
        assert piece.cube.group == 'cab_seats_back_rim' and piece.cube.tex is None
    tile = piece.cube.tex
    if tile:
        alpha = set(tile.rgba[3::4])
        assert alpha <= {0,255}
        if 0 in alpha:
            cutouts.add(piece.bone)
assert cutouts == set(first)
def regions(cubes):
    return {kit.LAYOUT.face_region(f) for c in cubes for f in c["uv"].values()}
assert regions(first['seat_0']) == regions(first['seat_1'])
snapshot = json.dumps(first)
first['seat_0'][0]['origin'][0] += 100
assert json.dumps(seats.build()) == snapshot
assert load_tool('region_atlas').audit(kit.LAYOUT, load_tool('region_atlas').render_atlas(kit.LAYOUT)) == []
`);
});

it("keeps transformed seat boxes clear of the dash, wheel, door armrests, and exposed lap belts", async () => {
  await python.run(`
import json, sys, math
from pathlib import Path
sys.path.insert(0, str(Path('tools').resolve()))
from tool_loader import load_tool
tilt = load_tool('cube_tilt')
model = json.loads(Path('packs/yasu_ride_rp/models/entity/yasu_ride/camper.geo.json').read_text())['minecraft:geometry'][0]
bones = {b['name']: b for b in model['bones']}
def points(cube, bone):
    corners = tilt.corners(cube)
    if any(bone.get('rotation', [])):
        matrix = tilt.cube_matrix(bone['rotation'])
        pivot = bone['pivot']
        corners = [[p + d for p, d in zip(pivot, tilt.apply_matrix(matrix, [v-p for v,p in zip(c, pivot)]))] for c in corners]
    return corners

def sub(a, b): return [x-y for x,y in zip(a,b)]
def dot(a, b): return sum(x*y for x,y in zip(a,b))
def cross(a,b): return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
def overlap(a, b):
    for aa, bb in zip(zip(*a), zip(*b)):
        if max(aa) <= min(bb) or max(bb) <= min(aa): return False
    ae = [sub(a[i], a[0]) for i in (1,2,4)]
    be = [sub(b[i], b[0]) for i in (1,2,4)]
    for axis in ae + be + [cross(x,y) for x in ae for y in be]:
        length = math.sqrt(dot(axis, axis))
        if length < 1e-9: continue
        axis = [x/length for x in axis]
        aa, bb = [dot(p,axis) for p in a], [dot(p,axis) for p in b]
        if min(max(aa),max(bb)) - max(min(aa),min(bb)) <= .002: return False
    return True

# Exercise both separation and intersection, including a rotated thin box.
a = {'origin':[0,0,0], 'size':[2,2,2]}
b = {'origin':[.5,.5,.5], 'size':[2,.1,.1], 'pivot':[.5,.5,.5], 'rotation':[0,45,0]}
assert overlap(points(a, {}), points(b, {}))
b['origin'][1] = 3
assert not overlap(points(a, {}), points(b, {}))
armrests = [c for c in bones['body']['cubes'] if c['origin'][1] == 22 and c['size'][1:] == [1.4,8]]
assert len(armrests) == 2
ranges = json.loads(Path('tests/packs/fixtures/camper-areas.json').read_text())['cab']['body']
if isinstance(ranges[0], int): ranges = [ranges]
dash = [c for start,end in ranges for c in bones['body']['cubes'][start:end+1] if c['origin'][2] < -42]
assert dash
obstacles = [points(c, bones['body']) for c in armrests + dash]
obstacles += [points(c, bones['steering']) for c in bones['steering']['cubes']]
for name in ('seat_0','seat_1'):
    seat = bones[name]
    assert min(p[1] for c in seat['cubes'] for p in points(c, seat)) >= 16
    boxes = [points(c, seat) for c in seat['cubes']]
    for i, box in enumerate(boxes):
        assert not any(overlap(box, obstacle) for obstacle in obstacles), (name, i, 'cab clearance')
    belt, = [c for c in seat['cubes'] if c['size'] == [12.2,.16,1]]
    assert belt['rotation'] == [0,7 if name == 'seat_0' else -7,0]
    from copy import deepcopy
    lap = deepcopy(belt)
    anchor_length = 1.6
    bottom = min(y for _,y,_ in points(belt, seat))
    supports = [tuple(zip(*box)) for box,c in zip(boxes, seat['cubes'])
                if c is not belt and abs(max(y for _,y,_ in box) - bottom) <= .01]
    for offset in (0, belt['size'][0] - anchor_length):
        end = deepcopy(belt)
        end['origin'][0] += offset
        end['size'][0] = anchor_length
        xs, _, zs = zip(*points(end, seat))
        assert any(
            max(x) > min(xs) and min(x) < max(xs) and
            max(z) > min(zs) and min(z) < max(zs)
            for x, _, z in supports
        ), (name, 'unsupported belt end', offset)
    lap['origin'][0] += anchor_length
    lap['size'][0] -= 2 * anchor_length
    exposed = points(lap, seat)
    assert not any(overlap(box, exposed) for box,c in zip(boxes, seat['cubes']) if c is not belt), (name, 'exposed belt clearance')
`);
});

it("keeps seat UVs inside their material regions after arbitrary atlas relocation", async () => {
  const cases = await fc.sample(
    fc.tuple(
      fc.integer({ min: 1, max: 512 }),
      fc.integer({ min: 1, max: 256 }),
    ),
    { numRuns: 20, examples: [[131, 155]] },
  );
  const results = JSON.parse(
    await python.run(
      `import json, sys
from pathlib import Path
sys.path.insert(0, str(Path('tools').resolve()))
from tool_loader import load_tool
kit = load_tool('camper_kit')
seats = load_tool('camper_cab_seats')
results = []
for index, (width, height) in enumerate(json.loads(input())):
    r = load_tool('region_atlas').RegionRegistry()

    r.register(load_tool('region_atlas').Region('other', width, height, kit.regions.Material.WOOD, lambda x,y: (1,2,3,255)))
    seats.register_regions(r)
    load_tool('region_atlas').pack(r)
    area = seats.camper_plates.emit(r, seats.AREA, seats._pieces())
    assert load_tool('region_atlas').audit(r._layout, load_tool('region_atlas').render_atlas(r._layout)) == [], (index, width, height)
    for cubes in area.values():
        used = set()
        for cube in cubes:
            for face in cube['uv'].values():
                u,v = face['uv']; du,dv = face['uv_size']
                owners = []
                for region in r.regions():
                    x,y = r._layout.origin(region.name)
                    e = 1e-6
                    if x - e <= min(u,u+du) <= max(u,u+du) <= x+region.width + e and y - e <= min(v,v+dv) <= max(v,v+dv) <= y+region.height + e:
                        owners.append(region.material)
                assert len(owners) == 1, (index, width, height)
                used.update(owners)
        assert used == {kit.regions.Material.FABRIC, kit.regions.Material.VINYL}, (index, width, height)
    results.append(True)
print(json.dumps(results))`,
      JSON.stringify(cases),
    ),
  );
  expect(results).toHaveLength(cases.length);
  results.forEach((result: unknown, index: number) => {
    expect(result, `case ${index}: ${JSON.stringify(cases[index])}`).toBe(true);
  });
});
