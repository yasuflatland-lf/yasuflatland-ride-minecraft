import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, input?: unknown) =>
  python.run(
    `import json, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
from plate_kit import Cube, Kit, Tex, mirror_x
p = load_tool("camper_plates")
atlas = p.region_atlas
Material = p.camper_regions.Material
registry = atlas.RegionRegistry()
basis = ((1,0,0), (0,1,0), (0,0,1))
def panel(alpha=255, bone="body", assembly=None):
    tile = Tex(1, 1, bytes((10, 20, 30, alpha)))
    return p.Piece(Cube("trim", (0,0,0), (2,2,.1), basis, None, tile), bone, Material.METAL, assembly)
def build(pieces):
    p.register(registry, "cab", pieces)
    atlas.pack(registry)
    return p.emit(registry, "cab", pieces)
${script}`,
    JSON.stringify(input),
  );

it("mirrors the asymmetric art at every corner of both plate faces", async () => {
  const coordinate = fc.integer({ min: -50, max: 50 });
  const size = fc.integer({ min: 2, max: 12 });
  await fc.assert(
    fc.asyncProperty(
      fc.tuple(
        coordinate,
        coordinate,
        coordinate,
        size,
        size,
        fc.integer({ min: 0, max: 3 }),
        fc.boolean(),
      ),
      async (sample) => {
        await run(
          `import math
x,y,z,w,h,marked,reverse = json.load(sys.stdin)
red, blue = (200,0,0,255), (0,0,200,255)
pixels = [blue] * (w*h)
pixels[(marked//2)*(h-1)*w + (marked%2)*(w-1)] = red
tile = Tex(w,h,bytes(channel for pixel in pixels for channel in pixel))
sign = -1 if reverse else 1
source = Cube("trim", (x,y,z), (w,h,.2), ((sign,0,0), *basis[1:]), None, tile)
area = build([p.Piece(source,"body",Material.WOOD)])
cube, = area["body"]
assert isinstance(cube,p.PlateCube)
assert cube["pivot"] == [x,y,z]
p.camper_frames.to_game_frame([dict(pivot=[0,0,0], cubes=[cube])])
layout = registry._layout
data = atlas.render_atlas(layout)
assert not atlas.audit(layout,data)
assert set(cube["uv"]) == {"north", "south"}
for side, face in cube["uv"].items():
    assert isinstance(face,atlas.RegionFace)
    u,v = face["uv"]
    du,dv = face["uv_size"]
    for i in range(4):
        point = mirror_x((x + sign*(i%2-.5)*w, y + (i//2-.5)*h, z))
        local_x = (point[0]-cube["origin"][0])/cube["size"][0]
        local_y = (point[1]-cube["origin"][1])/cube["size"][1]
        # Bedrock reads north toward +x and south toward -x, both from the top.
        column = local_x if side == "north" else 1-local_x
        tx = math.floor(u + du*(column + (.5-column)/w))
        ty = math.floor(v + dv*(1-local_y + (local_y-.5)/h))
        offset = 4*(ty*w+tx)
        assert tuple(data[offset:offset+4]) == (red if i == marked else blue), (side,i,tx,ty)
`,
          sample,
        );
      },
    ),
    { numRuns: 32 },
  );
});

it("registers each material and tile once in first-use order across repeated calls", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 4 })), {
        minLength: 1,
        maxLength: 20,
      }),
      async (pairs) => {
        await run(
          `pairs = [tuple(pair) for pair in json.load(sys.stdin)]
pieces = []
for wood, red in pairs * 2:
    box = Cube("trim", (1,2,3), (2,3,4), basis, (red,20,30), None)
    pieces.append(p.Piece(box, "body", Material.WOOD if wood else Material.METAL))
p.register(registry,"cab",pieces)
before = registry.regions()
layout = atlas.pack(registry)
p.register(registry,"cab",pieces)
assert registry.regions() == before and registry._layout is layout
distinct = list(dict.fromkeys(pairs))
assert [r.name for r in before] == [f"cab plate {i}" for i in range(len(distinct))]
area = p.emit(registry,"cab",pieces[::-1])
for pair,cube in zip((pairs*2)[::-1],area["body"],strict=True):
    region = before[distinct.index(pair)]
    assert region.pixel(0,0) == (pair[1],20,30,255)
    assert region.material == (Material.WOOD if pair[0] else Material.METAL)
    assert len(cube["uv"]) == 6
    assert all(face.region == region.name for face in cube["uv"].values())
`,
          pairs,
        );
      },
    ),
    { numRuns: 20 },
  );
});

const tilted = `kit = Kit()
kit.group("trim")
kit.bar((1,2,3),(5,6,7),1,1,(10,20,30))
piece = p.Piece(kit.cubes[0],"body",Material.WOOD)`;

it("keeps the tilted cube in its assembly through the final mirror", async () => {
  await run(`${tilted}
area = build([piece._replace(assembly="cab_trim")])
cube, = area["body"]
assert cube.overlaps((2,3,4,4,5,6))
assert not cube.overlaps((1,5,3,2,6,4))
p.camper_frames.to_game_frame([dict(pivot=[0,0,0], cubes=[cube])])
assert area.assemblies["cab_trim"][0] is cube
assert cube["pivot"] == [-3,4,5]
`);
});

it("binds a transparent tile on the cut-out bone", async () => {
  await run(`area = build([panel(0, "body_cutout")])
assert area["body_cutout"][0]["uv"]["north"].region == "cab plate 0"`);
});

it.each([
  ["partial alpha", "build([panel(128)])", /Non-binary alpha.*cab body trim/],
  [
    "an opaque bone with a hole",
    "build([panel(0)])",
    /Transparent.*cab body trim/,
  ],
  [
    "a lamp bone",
    'build([panel(bone="headlights")])',
    /lamp.*cab headlights trim/,
  ],
  [
    "a missing assembly",
    `${tilted}\nbuild([piece])`,
    /cab body trim.*assembly/,
  ],
  [
    "a foreign assembly",
    `${tilted}\nbuild([piece._replace(assembly="front_trim")])`,
    /Assembly.*cab body trim.*cab_/,
  ],
  [
    "an unpacked registry",
    'p.register(registry,"cab",[panel()])\np.emit(registry,"cab",[panel()])',
    /Pack.*cab body trim/,
  ],
  [
    "a different tile under the same index",
    'build([panel()])\np.emit(registry,"cab",[panel(0,"body_cutout")])',
    /Unregistered.*cab body_cutout trim/,
  ],
] as const)(
  "rejects %s and identifies the piece",
  async (_, script, message) => {
    await expect(run(script)).rejects.toThrow(message);
  },
);

it.each([
  ["wheel well", [20, 10, 31]],
  ["drawer cavity", [14, 20, 15]],
] as const)(
  "rejects a plate in the %s before carving",
  async (opening, center) => {
    await expect(
      run(
        `import runpy
from unittest.mock import patch
piece = panel(0, "body_cutout")
area = build([piece._replace(cube=piece.cube._replace(center=json.load(sys.stdin)))])
with patch.object(load_tool("camper_shell"),"build", return_value=area), patch.object(sys,"argv",["gen_camper.py","packs/yasu_ride_rp","--check"]):
    runpy.run_path("tools/gen_camper.py")
`,
        center,
      ),
    ).rejects.toThrow(`shell plate on body_cutout (trim) overlaps ${opening}`);
  },
  15000,
);
