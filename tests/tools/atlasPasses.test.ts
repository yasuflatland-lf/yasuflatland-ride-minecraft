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

it("packs both regions within the side limit with the requested gutter", async () => {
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
