import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const sides = ["east", "west", "down", "up", "north", "south"];
const vector = (min: number, max: number) => {
  const coordinate = fc.integer({ min, max });
  return fc.tuple(coordinate, coordinate, coordinate);
};

function run(input: unknown, script: string) {
  return python.run(
    `import json, sys
from copy import deepcopy
from itertools import product
sys.path.insert(0, 'tools')
from cube_reduce import cull_buried, drop_hidden_faces, merge_coplanar_cubes
from face_cull import CullPolicy
from face_sides import FACE_SIDES, face_side
from tool_loader import load_tool
data = json.load(sys.stdin)
policy = CullPolicy(('blend_*',), lambda bone, cube: True)

def geometry(**bones):
    return {"description": {"identifier": "geometry.test"},
            "bones": [{"name": name, "cubes": cubes} for name, cubes in bones.items()]}

def cube(origin, size=(1, 1, 1), texel=0):
    return {"origin": list(origin), "size": list(size),
            "uv": {side.name: {"uv": [texel, 0], "uv_size": [1, 1]} for side in FACE_SIDES}}

def cubes(model):
    return [cube for bone in model["bones"] for cube in bone.get("cubes", [])]

${script}`,
    JSON.stringify(input),
  );
}

it("merges a row of three equal cubes into one", async () => {
  await run(
    null,
    `
source = geometry(body=[cube([x, 0, 0]) for x in (2, 0, 1)])
result, report, index_map = merge_coplanar_cubes(source, policy)
assert result == geometry(body=[cube([0, 0, 0], [3, 1, 1])])
assert report == (3, 1, 18, 6, {"merge": 2})
assert index_map == [[0, 1, 2]]
`,
  );
});

it("keeps neighboring cubes with different textures", async () => {
  await run(
    null,
    `
source = geometry(body=[cube([0, 0, 0]), cube([1, 0, 0], texel=2)])
assert merge_coplanar_cubes(source, policy) == (source, (2, 2, 12, 12, {"merge": 0}), [[0], [1]])
`,
  );
});

it("revisits other axes and keeps the earliest cube position", async () => {
  await run(
    null,
    `
separate = cube([3, 3, 3])
square = [cube([x, y, 0]) for y, x in product(range(2), repeat=2)]
source = geometry(body=[square[0], separate, *square[1:]])
result, _, index_map = merge_coplanar_cubes(source, policy)
assert result == geometry(body=[cube([0, 0, 0], [2, 2, 1]), separate])
assert index_map == [[0, 2, 3, 4], [1]]
`,
  );
});

it.each([0, 1, 2])(
  "preserves occupied cells and outward texels when merging along axis %i",
  async (axis) => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          firstSize: vector(1, 2),
          nextExtent: fc.integer({ min: 1, max: 2 }),
          shift: vector(0, 3),
          boxes: fc.array(fc.tuple(vector(0, 3), vector(1, 2)), {
            maxLength: 12,
          }),
          mirrored: fc.tuple(fc.boolean(), fc.boolean()),
          reverse: fc.boolean(),
        }),
        async (sample) => {
          await run(
            { axis, ...sample },
            `
renderer = load_tool("render_preview")
texture = [[(u, v, u * 8 + v, 255) for u in range(8)] for v in range(8)]

def cells(origin, size):
    return product(*(range(lo, lo + extent) for lo, extent in zip(origin, size)))

def textured_cube(origin, size, dense):
    box = cube(origin, size, texel=3)
    if dense:
        for side in FACE_SIDES:
            u = 2 if side.axis == 0 else 0
            v = 2 if side.axis == 1 else 1
            start = [origin[u], 8 - origin[v] - size[v]]
            extent = [size[u], size[v]]
            for i, mirrored in enumerate(data["mirrored"]):
                if mirrored:
                    start[i], extent[i] = 8 - start[i], -extent[i]
            box["uv"][side.name] = {"uv": start, "uv_size": extent}
    return box

def surface(model):
    occupied = {cell for box in cubes(model) for cell in cells(box["origin"], box["size"])}
    outward = set()
    for box in cubes(model):
        for name, quad in renderer.cube_faces(box):
            if name not in box["uv"]:
                continue
            side = face_side(name)
            patches = list(renderer.textured_face(texture, box["uv"][name], quad, name, 8, 8))
            for cell in cells(box["origin"], box["size"]):
                axis = side.axis
                edge = box["origin"][axis] + side.end * (box["size"][axis] - 1)
                if cell[axis] != edge:
                    continue
                neighbor = tuple(a + b for a, b in zip(cell, side.normal))
                if neighbor in occupied:
                    continue
                point = tuple(value + (side.end if i == axis else 0.5) for i, value in enumerate(cell))
                colors = [color for patch, color in patches if all(
                    min(p[i] for p in patch) <= point[i] <= max(p[i] for p in patch)
                    for i in range(3) if i != axis)]
                assert len(colors) == 1, (side, point, colors)
                outward.add((point, side.normal, colors[0]))
    return occupied, outward

axis = data["axis"]
size = data["firstSize"]
next_size = size.copy()
next_size[axis] = data["nextExtent"]
span = size.copy()
span[axis] += next_size[axis]
origin = [shift % (5 - extent) for shift, extent in zip(data["shift"], span)]
next_origin = origin.copy()
next_origin[axis] += size[axis]
pair = [(origin, size), (next_origin, next_size)]
if data["reverse"]:
    pair.reverse()
occupied = set(cells(origin, span))
extra = []
for lo, extent in data["boxes"]:
    region = set(cells(lo, extent))
    if not occupied & region and all(x + s <= 4 for x, s in zip(lo, extent)):
        extra.append((lo, extent))
        occupied.update(region)

for dense in (False, True):
    source = geometry(body=[textured_cube(*box, dense) for box in pair + extra[::2]],
                      detail=[textured_cube(*box, dense) for box in extra[1::2]])
    original = deepcopy(source)
    result, report, index_map = merge_coplanar_cubes(source, policy)
    assert source == original
    assert surface(result) == surface(source), (source, result)
    assert report.cubes_before == len(cubes(source))
    assert report.cubes_after == len(cubes(result)) < report.cubes_before
    assert report.faces_before == sum(len(box["uv"]) for box in cubes(source))
    assert report.faces_after == sum(len(box["uv"]) for box in cubes(result))
    assert report.by_rule == {"merge": report.cubes_before - report.cubes_after}
    assert len(index_map) == report.cubes_after
    assert sorted(i for group in index_map for i in group) == list(range(report.cubes_before))
    assert index_map == sorted(index_map) and all(group == sorted(group) for group in index_map)
    assert merge_coplanar_cubes(source, policy) == (result, report, index_map)
    assert merge_coplanar_cubes(result, policy)[0] == result
`,
          );
        },
      ),
      { numRuns: 25 },
    );
  },
);

it("requires a matching explicit rotation pivot and respects bone exclusions and boundaries", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.tuple(fc.integer({ min: 1, max: 179 }), vector(-4, 4)),
      async ([angle, pivot]) => {
        await run(
          { angle, pivot },
          `
rotation = [0, data["angle"], 0]
pivot = data["pivot"]
left = dict(cube([0, 0, 0]), rotation=rotation, pivot=pivot)
right = dict(cube([1, 0, 0]), rotation=rotation, pivot=pivot)
source = geometry(body=[left, right], blend_glass=[left, right], detail=[left], trim=[right])
result, report, index_map = merge_coplanar_cubes(source, policy)
assert result == geometry(body=[dict(left, size=[2, 1, 1])],
                          blend_glass=[left, right], detail=[left], trim=[right])
assert index_map == [[0, 1], [2], [3], [4], [5]]
assert report.by_rule == {"merge": 1}

implicit = {key: value for key, value in right.items() if key != "pivot"}
for incompatible in (implicit, dict(right, rotation=[0, -data["angle"], 0]),
                     dict(right, pivot=[pivot[0] + 1, *pivot[1:]])):
    source = geometry(body=[left, incompatible])
    assert merge_coplanar_cubes(source, policy)[0] == source
`,
        );
      },
    ),
    { numRuns: 20 },
  );
});

it("preserves missing UVs, partial faces, exact contact, and extra cube and face keys", async () => {
  await run(
    null,
    `
left, right = cube([0, 0, 0]), cube([1, 0, 0])
for incompatible in (
    {key: value for key, value in right.items() if key != "uv"},
    dict(right, uv={}),
    dict(right, size=[0, 1, 1]),
    dict(right, origin=[1 + 1e-10, 0, 0]),
    dict(right, origin=[1 - 1e-10, 0, 0]),
    dict(right, size=[1, 2, 1]),
    dict(right, metadata={"values": [1, 2]}),
    dict(right, uv={"east": right["uv"]["east"]}),
    dict(right, uv=dict(right["uv"], north={"uv": [0, 0]})),
    dict(right, uv=dict(right["uv"], north=dict(right["uv"]["north"], material_instance="trim"))),
    dict(right, uv=dict(right["uv"], north={"uv": [1, 0], "uv_size": [2, 1]})),
):
    source = geometry(body=[left, incompatible])
    assert merge_coplanar_cubes(source, policy)[0] == source, incompatible

left = dict(left, metadata={"values": [1, 2]}, rotation=[0, 0, 0], pivot=[1, 2, 3])
right = dict(right, metadata={"values": [1, 2]}, pivot=[4, 5, 6])
left["uv"].pop("west")
right["uv"].pop("east")
right["uv"]["west"] = {"uv": [2, 3], "uv_size": [1, 1]}
source = geometry(body=[left, right])
result, _, groups = merge_coplanar_cubes(source, policy)
assert cubes(result) == [dict(left, size=[2, 1, 1], uv=dict(left["uv"], west=right["uv"]["west"]))]
assert groups == [[0, 1]]
cubes(result)[0]["metadata"]["values"].append(3)
cubes(result)[0]["uv"]["west"]["uv"][0] = 7
assert cubes(source)[0]["metadata"]["values"] == [1, 2]
assert cubes(source)[1]["uv"]["west"]["uv"] == [2, 3]
`,
  );
});

it("drops fully hidden cubes and counts each face against its first matching rule", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.tuple(fc.boolean(), fc.subarray(sides)), { maxLength: 14 }),
      async (entries) => {
        await run(
          entries,
          `
source_cubes = []
expected = []
counts = {"north": 0, "whole": 0, "unused": 0}
for i, (hidden, names) in enumerate(data):
    box = cube([int(hidden), i, 0])
    box["uv"] = {name: box["uv"][name] for name in names}
    source_cubes.append(box)
    counts["north"] += "north" in names
    remaining = {name: face for name, face in box["uv"].items() if name != "north"}
    if hidden:
        counts["whole"] += len(remaining)
    elif remaining:
        expected.append(dict(box, uv=remaining))
source = geometry(body=source_cubes)
original = deepcopy(source)
result, report = drop_hidden_faces(source, {
    "north": lambda cube, face: face == "north",
    "whole": lambda cube, face: cube["origin"][0] == 1,
    "unused": lambda cube, face: False,
})
assert source == original
assert result == geometry(body=expected)
assert report == (len(source_cubes), len(expected), sum(len(names) for _, names in data),
                  sum(len(box["uv"]) for box in expected), counts)
assert sum(report.by_rule.values()) == report.faces_before - report.faces_after
`,
        );
      },
    ),
    { numRuns: 30 },
  );
});

it("reports faces and cubes removed by the buried-face cull", async () => {
  const report = await run(
    null,
    `
outer = cube([0, 0, 0], [4, 4, 4])
inner = cube([1, 1, 1])
source = geometry(body=[inner, outer])
original = deepcopy(source)
result, report = cull_buried(source, policy)
assert source == original
assert result == geometry(body=[outer])
print(json.dumps(report))
`,
  );
  expect(JSON.parse(report)).toEqual([2, 1, 12, 6, { buried: 6 }]);
});

it("keeps cubes whose faces share a multi-texel rectangle but merges a shared single texel", async () => {
  await run(
    null,
    `
def with_rect(box, rect):
    return dict(box, uv={side.name: dict(rect) for side in FACE_SIDES})

stripe = {"uv": [0, 0], "uv_size": [4, 4]}
source = geometry(body=[with_rect(cube([0, 0, 0]), stripe), with_rect(cube([1, 0, 0]), stripe)])
assert merge_coplanar_cubes(source, policy)[0] == source
fractional = {"uv": [0.5, 0], "uv_size": [1, 1]}
source = geometry(body=[with_rect(cube([0, 0, 0]), fractional), with_rect(cube([1, 0, 0]), fractional)])
assert merge_coplanar_cubes(source, policy)[0] == source
texel = {"uv": [3, 0], "uv_size": [1, 1]}
source = geometry(body=[with_rect(cube([0, 0, 0]), texel), with_rect(cube([1, 0, 0]), texel)])
assert len(cubes(merge_coplanar_cubes(source, policy)[0])) == 1
`,
  );
});

it("merges only cubes the opacity predicate accepts", async () => {
  await run(
    null,
    `
glass = CullPolicy((), lambda bone, cube: False)
source = geometry(lens=[cube([0, 0, 0]), cube([1, 0, 0])])
assert merge_coplanar_cubes(source, glass) == (source, (2, 2, 12, 12, {"merge": 0}), [[0], [1]])

mixed = CullPolicy((), lambda bone, cube: cube["origin"][1] == 0)
source = geometry(body=[cube([0, 0, 0]), cube([1, 0, 0]), cube([0, 5, 0]), cube([1, 5, 0])])
result, _, index_map = merge_coplanar_cubes(source, mixed)
assert cubes(result) == [cube([0, 0, 0], [2, 1, 1]), cube([0, 5, 0]), cube([1, 5, 0])]
assert index_map == [[0, 1], [2], [3]]
`,
  );
});

it("keeps contact faces that a neighbor does not fully hide", async () => {
  await run(
    null,
    `
def only(box, *names):
    return dict(box, uv={name: box["uv"][name] for name in names})

left, right = cube([0, 0, 0]), cube([1, 0, 0])
for pair in (
    [only(left, "west"), only(right, "east")],
    [only(left, "west", "east", "up", "down", "north", "south"), only(right, "east", "up", "down", "north", "south")],
    [only(left, *(side.name for side in FACE_SIDES if side.name != "east")),
     only(right, *(side.name for side in FACE_SIDES if side.name != "west"))],
):
    source = geometry(body=pair)
    assert merge_coplanar_cubes(source, policy)[0] == source, pair
`,
  );
});

it("does not merge inflated cubes, including inflate set on the bone", async () => {
  await run(
    null,
    `
for inflate in (-0.1, 0.25):
    source = geometry(body=[dict(cube([0, 0, 0]), inflate=inflate), dict(cube([1, 0, 0]), inflate=inflate)])
    assert merge_coplanar_cubes(source, policy)[0] == source
source = geometry(body=[cube([0, 0, 0]), cube([1, 0, 0])])
source["bones"][0]["inflate"] = 0.25
assert merge_coplanar_cubes(source, policy)[0] == source
`,
  );
});
