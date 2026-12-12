import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, math, sys
sys.path.insert(0, "tools")
import plate_kit
from tool_loader import load_tool
adapter = load_tool("scooter_plates")
atlas = adapter.scooter_atlas
area = adapter.scooter_kit.AreaCubes()
kit = plate_kit.Kit()
points = [(3, 5, 7), (7, 7, 11), (8, 7, 10), (4, 5, 6)]
def flat(color):
    kit.flat(points, lambda p: color, thick=0.4, bleed=0)
def add(cubes, prefix, assembly="shell", material=atlas.Material.PAINT):
    return adapter.add_plates(area, "body", cubes, material, assembly, prefix)
${script}`),
  );

it("places all eight corners of a tilted plate in scooter source coordinates", async () => {
  const { error, count, member, faces } = await run(`flat((20,40,60))
count = add(kit.cubes, "corner")
cube, = area["body"]
actual = adapter.cube_tilt.corners(cube)
normal = plate_kit.norm(plate_kit.cross(plate_kit.sub(points[1], points[0]),
                                       plate_kit.sub(points[3], points[0])))
wanted = [plate_kit.add(p, plate_kit.mul(normal, d)) for p in points for d in (-0.2, 0.2)]
error = max(min(math.dist(p, q) for q in actual) for p in wanted)
print(json.dumps(dict(error=error, count=count, member=area.assemblies["shell"][0] is cube,
                      faces=sorted(cube["uv"]))))`);
  expect(error).toBeLessThan(0.01);
  expect(count).toBe(1);
  expect(member).toBe(true);
  expect(faces).toEqual(["north", "south"]);
});

it("reuses identical lens tiles across calls and numbers distinct tiles per prefix", async () => {
  const result = await run(`flat((20,40,60))
flat((60,40,20))
add([kit.cubes[0]], "lens_head", material=atlas.Material.LENS)
count = add(kit.cubes, "lens_head", material=atlas.Material.LENS)
names = [cube["uv"]["north"].region for cube in area["body"]]
regions = [atlas.REGISTRY._regions[name] for name in names]
print(json.dumps([count, names, all(atlas.is_lit_region(n) for n in names),
                  [r.pixel(0,0) for r in regions], [r.material.value for r in regions]]))`);
  expect(result).toEqual([
    2,
    ["lens_head_panel_0", "lens_head_panel_0", "lens_head_panel_1"],
    true,
    [
      [20, 40, 60, 255],
      [20, 40, 60, 255],
      [60, 40, 20, 255],
    ],
    ["lens", "lens", "lens"],
  ]);
});

it("binds every box face to the shared region and registers only the textured plate", async () => {
  const result =
    await run(`kit.box((0,0,0), (1,1,1), adapter.SHARED_REGION_PLACEHOLDER)
flat((20,40,60))
before = set(atlas.REGISTRY._regions)
adapter.add_plates(area, "body", kit.cubes, atlas.Material.CHROME, "shell", "mixed",
                   solid_region="chrome")
box, plate = area["body"]
print(json.dumps([sorted(set(atlas.REGISTRY._regions) - before),
                  {side: face.region for side, face in box["uv"].items()},
                  {side: face.region for side, face in plate["uv"].items()}]))`);
  expect(result).toEqual([
    ["mixed_panel_0"],
    {
      north: "chrome",
      south: "chrome",
      east: "chrome",
      west: "chrome",
      up: "chrome",
      down: "chrome",
    },
    { north: "mixed_panel_0", south: "mixed_panel_0" },
  ]);
});

it("rejects a non-binary texel and identifies its region prefix", async () => {
  await expect(
    run(`flat((50,60,70,128))
add(kit.cubes, "invalid_alpha")`),
  ).rejects.toThrow(/ValueError: .*invalid_alpha/);
});

it("requires an assembly for a compound plate rotation", async () => {
  await expect(
    run(`flat((50,60,70))
add(kit.cubes, "compound", assembly=None)`),
  ).rejects.toThrow(/ValueError: .*assembly/);
});

it("keeps the box face behind an opaque two-face plate and culls it behind a solid", async () => {
  const result = await run(`generator = load_tool("gen_scooter")
kit.box((0,0,0), (2,2,2), (20,40,60))
kit.flat([(-1,-1,0), (3,-1,0), (3,3,0), (-1,3,0)], lambda p: (60,40,20), bleed=0)
kit.box((-1,-1,-0.06), (3,3,0.06), (60,40,20))
add(kit.cubes, "cull", assembly=None)
box, plate, solid = area["body"]
def retains_front(cover):
    geometry = {"description": {}, "bones": [{"name": "body", "cubes": [box, cover]}]}
    texture = (16, 16, bytes([255]) * (16 * 16 * 4))
    policy = generator._cull_policy(lambda *_: [(texture, (16,16))])
    culled = generator.face_cull.cull_buried_faces(geometry, policy)
    return "north" in culled.geometry["bones"][0]["cubes"][0]["uv"]
print(json.dumps([len(box["uv"]), retains_front(plate), retains_front(solid)]))`);
  expect(result).toEqual([6, true, false]);
});

const panelFixture = `
def panel(x, handedness=1):
    axes = list(zip(*adapter.cube_tilt.cube_matrix((17, 23, 31))))
    axes[0] = plate_kit.mul(axes[0], handedness)
    rgba = bytes(c for y in range(2) for x in range(3) for c in (x, y, 100, 255))
    return plate_kit.Cube("panel", (x, 50, 7), (3, 2, .2), axes, None, plate_kit.Tex(3, 2, rgba))

def check_texels(cube, pixel, handedness=1):
    assert set(cube["uv"]) == {"north", "south"}
    for side, face in cube["uv"].items():
        (u, v), (du, dv) = face["uv"], face["uv_size"]
        for y in range(2):
            for x in range(3):
                # Source +ex maps toward game-local -x for a right-handed basis.
                s = (x + .5) / 3
                if (side == "north") == (handedness == 1):
                    s = 1 - s
                actual = pixel(int(u + du*s), int(v + dv*(1 - (y + .5)/2)))
                assert tuple(actual) == (x, y, 100, 255), (side, x, y, actual)
`;

it("places both faces' texels at their x-mirrored source positions for either basis", async () => {
  expect(
    await run(`${panelFixture}
for sign in (1, -1):
    source = panel(40, sign)
    add([source], "asymmetric")
    cube = area["body"][-1]
    adapter.scooter_kit.mirror_to_game([{"pivot": [0,0,0], "cubes": [cube]}])
    expected, _ = adapter.plate_export.convert(source, (-1, 1, 1))
    corners = adapter.cube_tilt.corners
    assert all(math.dist(p, q) < .01 for p, q in zip(corners(cube), corners(expected)))
    check_texels(cube, atlas.REGISTRY._regions[cube["uv"]["north"].region].pixel, sign)
print("true")`),
  ).toBe(true);
});

it("keeps plate texels through the fixed, shared paint and lit atlases", async () => {
  const passes = await run(`${panelFixture}
from unittest.mock import patch
generator = load_tool("gen_scooter")
glow = load_tool("scooter_glow")
build_glow = glow.build
def with_plates():
    glows = build_glow()
    for x, bone, material, prefix in [(41, "body", atlas.Material.PLATE, "trim"),
                                      (42, "body", atlas.Material.PAINT, "coat"),
                                      (43, "headlights", atlas.Material.LENS, "lens_head")]:
        adapter.add_plates(glows, bone, [panel(x)], material, "test_shell", prefix)
    return glows
with (
    patch.object(glow, "build", with_plates),
    patch.object(glow, "ALLOCATION", glow.ALLOCATION + 3),
    patch.dict(glow.ASSEMBLIES, test_shell=3),
):
    built = generator.build()
def plates(render_pass):
    found = []
    pixel = generator.texture_io.texel_reader(render_pass.layout.size[0], render_pass.pixels)
    for bone in render_pass.geometry["minecraft:geometry"][0]["bones"]:
        for cube in bone["cubes"]:
            if cube.get("pivot", [0,0,0])[1] == 50:
                check_texels(cube, pixel)
                found.append([bone["name"], cube["pivot"][0]])
    return found
print(json.dumps([plates(p) for p in (built.fixed, built.paint, built.lit)]))`);
  expect(passes).toEqual([
    [
      ["body", -41],
      ["headlights", -43],
    ],
    [["body", -42]],
    [["headlights", -43]],
  ]);
}, 180_000);
