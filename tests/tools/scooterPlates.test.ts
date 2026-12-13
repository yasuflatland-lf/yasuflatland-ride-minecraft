import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, math, sys
sys.path.insert(0, "tools")
from unittest.mock import patch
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
with patch.object(atlas, "REGISTRY", atlas.RegionRegistry()), patch.object(adapter, "_panel_regions", {}):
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

it("forwards the solid rectangle to every face of an untextured box", async () => {
  const result =
    await run(`kit.box((0,0,0), (1,1,1), adapter.SHARED_REGION_PLACEHOLDER)
adapter.add_plates(area, "body", kit.cubes, atlas.Material.CHROME, None, "box",
                   solid_region="chrome", solid_rect=(2, 3, 4, 5))
box, = area["body"]
print(json.dumps(box["uv"]))`);
  const face = { uv: [2, 3], uv_size: [4, 5] };
  expect(result).toEqual({
    north: face,
    south: face,
    east: face,
    west: face,
    up: face,
    down: face,
  });
});

it("requires an assembly for a compound plate rotation", async () => {
  await expect(
    run(`flat((50,60,70))
add(kit.cubes, "compound", assembly=None)`),
  ).rejects.toThrow(/ValueError: .*assembly/);
});

it("rejects a rear lamp panel name already registered by another owner", async () => {
  await expect(
    run(`rear = load_tool("scooter_rear")
registry = atlas.RegionRegistry()
with patch.object(atlas, "REGISTRY", registry), patch.object(adapter, "_panel_regions", {}):
    atlas.register("lens_tail_glow_panel_0", 1, 1, atlas.Material.LENS, lambda u, v: (0,0,0,255))
    rear.build()`),
  ).rejects.toThrow(/ValueError: .*lens_tail_glow_panel_0/);
});

it("rejects an identical rear lamp tile registered through the adapter without an owner", async () => {
  await expect(
    run(`rear = load_tool("scooter_rear")
with patch.object(atlas, "REGISTRY", atlas.RegionRegistry()), patch.object(adapter, "_panel_regions", {}):
    bone, model, material, assembly, prefix = next(surface for surface in rear._surfaces()
                                                 if surface[-1] == "lens_tail_glow")
    adapter.add_plates(area, bone, model.cubes[:1], material, assembly, prefix)
    rear.build()`),
  ).rejects.toThrow(/ValueError: .*lens_tail_glow_panel_0/);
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

it("keeps plate texels across atlas passes and culls box faces only behind solid covers", async () => {
  const passes = await run(`${panelFixture}
generator = load_tool("gen_scooter")
glow = load_tool("scooter_glow")
build_glow = glow.build
def with_plates():
    glows = build_glow()
    for x, bone, material, prefix in [(41, "body", atlas.Material.PLATE, "trim"),
                                      (42, "body", atlas.Material.PAINT, "coat"),
                                      (43, "headlights", atlas.Material.LENS, "lens_head")]:
        adapter.add_plates(glows, bone, [panel(x)], material, "glow_test_shell", prefix)
    for x in (60, 70):
        kit.box((x,40,0), (x+2,42,2), (20,40,60))
        if x == 60:
            kit.flat([(x-1,39,0), (x+3,39,0), (x+3,43,0), (x-1,43,0)], lambda p: (60,40,20), bleed=0)
        else:
            kit.box((x-1,39,-0.06), (x+3,43,0.06), (60,40,20))
    adapter.add_plates(glows, "body", kit.cubes, atlas.Material.PLATE, None, "cull")
    test_box = next(c for c in glows["body"] if c["origin"] == [60,40,0])
    test_box["uv"]["down"] = atlas.face("test_clear")
    return glows
from contextlib import ExitStack
fixture_cubes = 7
registry = atlas.RegionRegistry()
registry.register(atlas.REGISTRY._regions["glow"])
with (
    patch.object(glow, "build", with_plates),
    patch.object(glow, "ALLOCATION", glow.ALLOCATION + fixture_cubes),
    patch.object(atlas, "REGISTRY", registry),
    patch.object(adapter, "_panel_regions", {}),
    ExitStack() as areas,
    patch.dict(glow.ASSEMBLIES, glow_test_shell=3),
):
    atlas.register("test_clear", 1, 1, atlas.Material.CUTOUT, lambda u, v: (0, 0, 0, 0))
    for name in generator.AREA_ORDER:
        if name != "glow":
            module = load_tool(f"scooter_{name}")
            areas.enter_context(patch.object(module, "build", generator.kit.AreaCubes))
            areas.enter_context(patch.object(module, "ASSEMBLIES", {}))
    built = generator.build()
body = next(b for b in built.fixed.geometry["minecraft:geometry"][0]["bones"] if b["name"] == "body")
def box_faces(x):
    box, = (c for c in body["cubes"] if c["origin"] == [-x-2,40,0])
    return box["uv"]
source_body = next(b for b in built.source_geometry["minecraft:geometry"][0]["bones"] if b["name"] == "body")
source_box, = (c for c in source_body["cubes"] if c["origin"] == [-62,40,0])
assert source_box["uv"]["down"].region == "test_clear"
assert "down" not in box_faces(60), "Kept a fully transparent face"
assert "north" in box_faces(60), "Plate culled the box face"
assert "north" not in box_faces(70), "Solid cover failed to cull the box face"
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
});
