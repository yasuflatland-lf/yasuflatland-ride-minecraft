import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (setup: string, expression: string): Promise<unknown> =>
  JSON.parse(
    await python.run(`import json, sys
from enum import Enum
sys.path.insert(0, 'tools')
from tool_loader import load_tool
passes = load_tool('atlas_passes')
atlas = load_tool('region_atlas')
class Material(Enum):
    FIXED = 'fixed'
def region(name, w, h):
    return atlas.Region(name, w, h, Material.FIXED, lambda x,y: (0,0,0,255))
${setup}
print(json.dumps(${expression}))`),
  );

it("packs both regions tightly with the requested gutter", async () => {
  const side = fc.integer({ min: 1, max: 12 });
  await fc.assert(
    fc.asyncProperty(
      fc.tuple(side, side),
      fc.tuple(side, side),
      fc.integer({ min: 1, max: 4 }),
      async ([w, h], [ow, oh], gutter) => {
        expect(
          await run(
            `rules = passes.AtlasRules(${gutter}, 32, None, atlas.render_atlas, atlas.audit)
layout = passes.pack_regions([region('a', ${w}, ${h}), region('b', ${ow}, ${oh})], rules)
x, y = layout.origin('a')
ox, oy = layout.origin('b')
width, height = layout.size
assert 0 <= x <= width - ${w} and 0 <= y <= height - ${h}
assert 0 <= ox <= width - ${ow} and 0 <= oy <= height - ${oh}
assert width == max(x + ${w}, ox + ${ow}) and height == max(y + ${h}, oy + ${oh})
assert max(width, height) <= rules.max_side`,
            `x+${w + gutter} <= ox or ox+${ow + gutter} <= x or y+${h + gutter} <= oy or oy+${oh + gutter} <= y`,
          ),
        ).toBe(true);
      },
    ),
    { numRuns: 20 },
  );
});

it("relocates a face through a flipped placement and binds it for audit", async () => {
  expect(
    await run(
      `panel = region('panel', 4, 3)
layout = atlas.Layout([panel], (10, 10), {'panel': atlas.Placement(5, 6, True, False)})
pixels = atlas.render_atlas(layout)
face = {}
passes.relocate_face(atlas.UvRect(1, 0, 2, 3), panel, layout, face)
placed = dict(face)
clean = atlas.audit(layout, pixels)
face['uv_size'] = [-5, 3]`,
      "[placed, clean, atlas.audit(layout, pixels)]",
    ),
  ).toEqual([
    { uv: [8, 6], uv_size: [-2, 3] },
    [],
    ["panel: UV outside region: (6, 3)"],
  ]);
});

it("drops transparent faces and empty cubes while retaining exempt bones", async () => {
  expect(
    await run(
      `image = atlas.AtlasImage(2, 1, bytes([0,0,0,0, 0,0,0,255]))
clear = {'uv': [0,0], 'uv_size': [1,1]}
opaque = {'uv': [1,0], 'uv_size': [1,1]}
mixed = {'uv': {'north': clear, 'south': opaque}}
empty = {'uv': {'north': clear}}
exempt = {'uv': {'north': clear}}
geometry = {'description': {'identifier': 'fixture'}, 'bones': [
    {'name': 'body', 'cubes': [empty, mixed]}, {'name': 'lamp', 'cubes': [exempt]}]}
visible = passes.face_visibility(image, lambda bone: bone == 'lamp')
filtered, kept = passes.visible_pass(geometry, visible)
sides = [[list(cube['uv']) for cube in bone['cubes']] for bone in filtered['bones']]`,
      "[sides, kept == {id(mixed), id(exempt)}]",
    ),
  ).toEqual([[[["south"]], [["north"]]], true]);
});

it("counts matching faces and each cube containing a match once", async () => {
  expect(
    await run(
      `geometry = {'bones': [{'name': 'body', 'cubes': [
    {'uv': dict.fromkeys(['north', 'east', 'up'])},
    {'uv': {'up': {}}}, {'uv': {'west': {}}}]}]}`,
      "passes.count_faces_and_cubes(geometry, lambda bone, cube, side: side != 'up')",
    ),
  ).toEqual([3, 2]);
});

it("rejects regions that cannot fit within the maximum side", async () => {
  expect(
    await run(
      `rules = passes.AtlasRules(1, 8, None, atlas.render_atlas, atlas.audit)
try:
    passes.pack_regions([region('a', 6, 6), region('b', 6, 6)], rules)
    rejected = False
except ValueError:
    rejected = True`,
      "rejected",
    ),
  ).toBe(true);
});

it("shares identical regions only when sharing is enabled", async () => {
  expect(
    await run(
      `rules = passes.AtlasRules(1, 8, lambda region: 'k', atlas.render_atlas, atlas.audit)
regions = [region('a', 2, 2), region('b', 2, 2)]
shared = passes.pack_regions(regions, rules)
plain = passes.pack_regions(regions, rules, shared=False)`,
      "[layout.origin('a') == layout.origin('b') for layout in (shared, plain)]",
    ),
  ).toEqual([true, false]);
});

it("reports the geometry identifier and audit error when finishing a pass", async () => {
  expect(
    await run(
      `rules = passes.AtlasRules(1, 8, None, atlas.render_atlas, lambda layout, pixels: ['bad'])
layout = passes.pack_regions([region('panel', 2, 1)], rules)
message = None
try:
    passes.finish_pass({'description': {'identifier': 'fixture'}}, layout, rules)
except ValueError as error:
    message = str(error)`,
      "message",
    ),
  ).toBe("fixture atlas audit failed: bad");
});

it.each([true, false])(
  "finishes the pass with supplied pixels = %s",
  async (supplied) => {
    expect(
      await run(
        `renders = []
def render(layout):
    renders.append(layout)
    return atlas.render_atlas(layout)
rules = passes.AtlasRules(1, 8, None, render, lambda layout, pixels: [])
layout = passes.pack_regions([region('panel', 2, 1)], rules)
geometry = {'description': {'identifier': 'fixture'}, 'bones': []}
pixels = ${supplied ? "bytes(range(8))" : "None"}
result = passes.finish_pass(geometry, layout, rules, pixels)
assert isinstance(result, passes.AtlasPass) and result.layout is layout
assert renders == ${supplied ? "[]" : "[layout]"}
assert result.geometry == {'format_version': '1.12.0', 'minecraft:geometry': [geometry]}`,
        "[geometry['description'], list(result.pixels)]",
      ),
    ).toEqual([
      { identifier: "fixture", texture_width: 2, texture_height: 1 },
      supplied ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 0, 0, 255, 0, 0, 0, 255],
    ]);
  },
);

it("distinguishes visibility at the same origin for different face sizes", async () => {
  expect(
    await run(
      `image = atlas.AtlasImage(2, 1, bytes([0,0,0,0, 0,0,0,255]))
visible = passes.face_visibility(image, lambda bone: False)
cube = {'uv': {side: {'uv': [0,0], 'uv_size': [width,1]}
               for side, width in [('north', 1), ('south', 2)]}}`,
      "[visible('body', cube, side) for side in ('north', 'south')]",
    ),
  ).toEqual([false, true]);
});

it("resamples a bound face in place under a cube-less parent", async () => {
  expect(
    await run(
      `rules = passes.AtlasRules(1, 8, None, atlas.render_atlas, atlas.audit)
panel = atlas.Region('panel', 2, 1, Material.FIXED, lambda x, y: (x, 0, 0, 255))
source = passes.pack_regions([panel], rules)
image = atlas.AtlasImage(*source.size, atlas.render_atlas(source))
face = atlas.RegionFace({'uv': [1, 0], 'uv_size': [1, 1]}, 'panel')
source.bind_face('panel', face)
geometry = {'bones': [{'name': 'root'}, {'name': 'body', 'parent': 'root',
             'cubes': [{'uv': {'north': face}}]}]}
layout = passes.share_regions(geometry, source, image, rules, Material.FIXED)`,
      "[layout.size, list(atlas.render_atlas(layout)), face['uv'], face['uv_size'], face.region == layout.regions[0].name]",
    ),
  ).toEqual([[1, 1], [1, 0, 0, 255], [0, 0], [1, 1], true]);
});

it("rejoins visible faces in source cube and face order under a cube-less parent", async () => {
  expect(
    await run(
      `gp = load_tool('geometry_passes')
image = atlas.AtlasImage(2, 1, bytes([0,0,0,0, 0,0,0,255]))
def face(x, paint):
    return {'uv': [x,0], 'uv_size': [1,1], 'paint': paint}
def is_paint(face):
    return face['paint']
clear = {'uv': {'down': face(0, False)}}
single = {'uv': {'up': face(1, True)}}
mixed = {'uv': {'east': face(1, True), 'down': face(0, True),
                'west': face(1, False), 'north': face(1, True)}}
root = {'name': 'root', 'pivot': [0,0,0]}
source = {'description': {'identifier': 'fixture'}, 'bones': [
    root, {'name': 'body', 'parent': 'root', 'cubes': [single]},
    {'name': 'panels', 'cubes': [clear, mixed, single]}, {'name': 'trim', 'cubes': [clear]}]}
parts = gp.partition_geometry(source, [
    gp.PassSpec('fixed', lambda b, c, s: not is_paint(c['uv'][s])),
    gp.PassSpec('paint', lambda b, c, s: is_paint(c['uv'][s]))])
keep = passes.face_visibility(image, lambda bone: False)
visible = [passes.visible_pass(part, keep) for part in parts]
counts = [passes.count_faces_and_cubes(part, keep) for part in parts]
joined = passes.rejoin(source, parts, visible, is_paint)
root_out, body, panels, trim = joined['bones']
assert root_out == root and body == source['bones'][1] and trim == {'name': 'trim', 'cubes': []}
assert panels['cubes'] == [{'uv': {s: mixed['uv'][s] for s in ('east', 'west', 'north')}}, single]`,
      "[counts, [list(cube['uv']) for cube in panels['cubes']]]",
    ),
  ).toEqual([
    [
      [1, 1],
      [4, 3],
    ],
    [["east", "west", "north"], ["up"]],
  ]);
});
