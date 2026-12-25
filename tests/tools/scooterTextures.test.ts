import { readdirSync, readFileSync } from "node:fs";
import * as fc from "fast-check";
import { afterAll, beforeAll, expect, it } from "vitest";
import { readRgbaPng } from "../support/png";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());
const setup = `import json, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
t=load_tool("scooter_textures")
a=load_tool("scooter_atlas")
g=load_tool("gen_scooter")
`;
// A full scooter build takes about 8 s; the worker keeps one interpreter, so
// builtins carries the build from beforeAll to the tests (each run gets fresh globals).
const built = `${setup}
import builtins
if not hasattr(builtins, "scooter_build"):
    builtins.scooter_build=g.build()
result=builtins.scooter_build
geo=result.full_geometry
_,l,pixels=result.paint
_,fl,fp=result.fixed
lit_geo,ll,lp=result.lit
`;
type Region = {
  name: string;
  material: string;
  x: number;
  y: number;
  width: number;
  height: number;
  flipX: boolean;
  flipY: boolean;
};
let metadata: {
  lit: string[];
  regions: Region[];
  litRegions: Region[];
  litSize: number[];
  fixedRegions: Region[];
};
const isLitRegion = (name: string) =>
  metadata.lit.includes(name.replace(/_panel_\d+$/, ""));

const directory = "packs/yasu_ride_rp/textures/entity/yasu_ride/";
beforeAll(async () => {
  metadata = JSON.parse(
    await python.run(`${built}
print(json.dumps(dict(lit=t.LIT_REGIONS,litSize=ll.size,fixedRegions=[dict(name=r.name,material=r.material.value,x=fl.placement(r.name).x,y=fl.placement(r.name).y,flipX=fl.placement(r.name).flip_x,flipY=fl.placement(r.name).flip_y,width=r.width,height=r.height) for r in fl.regions],litRegions=[dict(name=r.name,material=r.material.value,x=ll.placement(r.name).x,y=ll.placement(r.name).y,flipX=ll.placement(r.name).flip_x,flipY=ll.placement(r.name).flip_y,width=r.width,height=r.height) for r in ll.regions],regions=[dict(name=r.name,material=r.material.value,x=l.placement(r.name).x,y=l.placement(r.name).y,flipX=l.placement(r.name).flip_x,flipY=l.placement(r.name).flip_y,width=r.width,height=r.height) for r in l.regions])))
`),
  );
}, 180_000);

it("ships one paint-only atlas with binary alpha and no retired variants", () => {
  expect(metadata.regions.every((r) => r.material === "paint")).toBe(true);
  expect(metadata.fixedRegions.every((r) => r.material !== "paint")).toBe(true);
  expect(
    readdirSync(directory)
      .filter((name) => name.startsWith("scooter_paint"))
      .sort(),
  ).toEqual(["scooter_paint.png", "scooter_paint.texture_set.json"]);
  const { pixels } = readRgbaPng(`${directory}scooter_paint.png`);
  const alpha = new Set<number>();
  for (let i = 3; i < pixels.length; i += 4) alpha.add(pixels.readUInt8(i));
  expect(alpha).toEqual(new Set([0, 255]));
});

it("assigns material finishes and lights exactly the opaque lamp texels", () => {
  expect(metadata.lit).toEqual([
    "head_lens",
    "lens_head",
    "lens_tail",
    "lens_tail_glow",
    "lens_amber",
    "glow",
  ]);
  const mer = readRgbaPng(`${directory}scooter_fixed_mer.png`);
  expect(
    JSON.parse(
      readFileSync(`${directory}scooter_paint.texture_set.json`, "utf8"),
    )["minecraft:texture_set"],
  ).toEqual({
    color: "scooter_paint",
    metalness_emissive_roughness: [0, 0, 90],
  });
  const base = readRgbaPng(`${directory}scooter_fixed.png`);
  const lit = readRgbaPng(`${directory}scooter_lit.png`);
  const litMer = readRgbaPng(`${directory}scooter_lit_mer.png`);
  expect([lit.width, lit.height]).toEqual(metadata.litSize);
  expect([litMer.width, litMer.height]).toEqual(metadata.litSize);
  expect(
    JSON.parse(
      readFileSync(`${directory}scooter_lit.texture_set.json`, "utf8"),
    )["minecraft:texture_set"],
  ).toEqual({
    color: "scooter_lit",
    metalness_emissive_roughness: "scooter_lit_mer",
  });
  const mask = new Uint8Array(lit.width * lit.height);
  for (const r of metadata.fixedRegions) {
    const p = (r.y * mer.width + r.x) * 4;
    if (r.material === "chrome") {
      expect(mer.pixels[p]).toBeGreaterThan(200);
      expect(mer.pixels[p + 2]).toBeLessThan(90);
    }
    if (r.material === "rubber") expect(mer.pixels[p + 2]).toBeGreaterThan(220);
  }
  for (const r of metadata.litRegions) {
    if (!isLitRegion(r.name)) continue;
    const original = metadata.fixedRegions.find(
      (region) => region.name === r.name,
    );
    expect(original).toBeDefined();
    if (!original) throw new Error(r.name);
    for (let y = 0; y < r.height; y++)
      for (let x = 0; x < r.width; x++)
        if (
          base.pixels[
            ((original.y + (original.flipY ? r.height - 1 - y : y)) *
              base.width +
              original.x +
              (original.flipX ? r.width - 1 - x : x)) *
              4 +
              3
          ] !== 0
        )
          mask[(r.y + y) * lit.width + r.x + x] = 1;
  }
  let invalid = 0;
  for (let i = 0; i < mask.length; i++) {
    if (
      lit.pixels[i * 4 + 3] !== (mask[i] ? 0 : 255) ||
      litMer.pixels[i * 4 + 1] !== (mask[i] ? 255 : 0)
    )
      invalid++;
  }
  expect(invalid).toBe(0);
  const icon = readRgbaPng(
    "packs/yasu_ride_rp/textures/items/yasu_ride/scooter_item.png",
  );
  expect([icon.width, icon.height]).toEqual([16, 16]);
  const alpha = icon.pixels.filter((_, i) => i % 4 === 3);
  expect(alpha.includes(0)).toBe(true);
  expect(alpha.includes(255)).toBe(true);
});

it("removes retired scooter outputs and reports them in check mode", async () => {
  await python.run(`${built}
from pathlib import Path
from tempfile import TemporaryDirectory
with TemporaryDirectory() as temporary:
    root = Path(temporary)
    t.write(load_tool("texture_io").Outputs(False),root,fl,fp,l,pixels,ll,lp)
    legacy = [root / "textures/entity/yasu_ride" / (name+suffix)
              for name in ("scooter", *(prefix+paint for prefix in ("scooter_", "scooter_paint_") for paint in t.PAINT_DYES))
              for suffix in (".png", "_mer.png", ".texture_set.json")]
    legacy.append(root / "textures/entity/yasu_ride/scooter_paint_mer.png")
    for path in legacy:
        path.write_bytes(b"obsolete")
    check = load_tool("texture_io").Outputs(True)
    t.write(check,root,fl,fp,l,pixels,ll,lp)
    assert all(path.exists() for path in legacy)
    assert all(any(str(path) in stale for stale in check.stale) for path in legacy)
    t.write(load_tool("texture_io").Outputs(False),root,fl,fp,l,pixels,ll,lp)
    assert all(not path.exists() for path in legacy)
`);
}, 180_000);

it("preserves every lit face texel in an audited compact atlas", async () => {
  await python.run(`${built}
import math
assert a.audit(ll, lp) == []
assert {r.name for r in ll.regions} == {name for name, face in ll._faces}
assert len(lp) < (len(pixels)+len(fp)) / 20
regions = {r.name: r for r in fl.regions}
count = 0
for base_bone, lit_bone in zip(geo["minecraft:geometry"][0]["bones"], lit_geo["minecraft:geometry"][0]["bones"]):
    for base_cube, lit_cube in zip(base_bone["cubes"], lit_bone["cubes"]):
        for name, face in lit_cube["uv"].items():
            original = base_cube["uv"][name]
            region = regions[original.region]
            # The base atlas may store a region mirrored; the lit atlas never shares.
            base, lit = fl.placement(region.name), ll.placement(region.name)
            assert not (lit.flip_x or lit.flip_y)
            assert [abs(s) for s in face["uv_size"]] == [abs(s) for s in original["uv_size"]]
            u,v = face["uv"]
            du,dv = face["uv_size"]
            odu,odv = original["uv_size"]
            for y in range(math.floor(min(v,v+dv)), math.ceil(max(v,v+dv))):
                for x in range(math.floor(min(u,u+du)), math.ceil(max(u,u+du))):
                    lu, lv = x - lit.x, y - lit.y
                    bx = base.x + (region.width - 1 - lu if base.flip_x else lu)
                    by = base.y + (region.height - 1 - lv if base.flip_y else lv)
                    source = (by*fl.size[0]+bx)*4
                    target = (y*ll.size[0]+x)*4
                    assert lp[target:target+4] == fp[source:source+4]
            count += 1
assert count == len(ll._faces) and count > 0
`);
}, 180_000);

it("samples only opaque texels on every shipped headlight face", async () => {
  await python.run(`${built}
headlights = next(b for b in result.fixed.geometry["minecraft:geometry"][0]["bones"] if b["name"] == "headlights")
assert 0 < len(headlights["cubes"]) <= 40
for cube in headlights["cubes"]:
    assert set(cube["uv"]) == {"south"}
    face = cube["uv"]["south"]
    assert face.region.startswith("head_lens_panel_")
    bounds = a.region_atlas.UvRect.of(face).texels()
    for y in range(bounds.y0, bounds.y1):
        for x in range(bounds.x0, bounds.x1):
            assert fp[4*(y*fl.size[0]+x)+3] == 255
`);
});

it("keeps the reflector shadow on the viewer's right in front view", async () => {
  await python.run(`${built}
# Front-view samples in Bedrock model coordinates, after the game mirror.
bone = next(b for b in result.fixed.geometry["minecraft:geometry"][0]["bones"] if b["name"] == "headlights")
for y in (20.01, 20.16, 20.30):
    strip = next(c for c in bone["cubes"] if abs(c["pivot"][1]-y) < c["size"][1]/2)
    face = strip["uv"]["south"]
    u,v = face["uv"]
    du,dv = face["uv_size"]
    def rgb(model_x):
        fraction = (model_x-strip["origin"][0])/strip["size"][0]
        # The south face runs U from positive to negative model X.
        pixel = int(v+dv/2)*fl.size[0] + int(u+du*(1-fraction))
        return tuple(fp[4*pixel:4*pixel+3])
    assert max(rgb(.82)) < 70
    assert min(rgb(-.82)) > 120
`);
});

it("relocates signed local rectangles without changing their sampled region texels", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 0, max: 50 }),
      fc.integer({ min: 0, max: 50 }),
      fc.boolean(),
      fc.boolean(),
      fc.tuple(
        fc.integer({ min: 0, max: 19 }),
        fc.integer({ min: 0, max: 19 }),
        fc.integer({ min: 0, max: 19 }),
        fc.integer({ min: 0, max: 19 }),
      ),
      async (width, height, x, y, flipX, flipY, rect) => {
        const u = rect[0] % width;
        const v = rect[1] % height;
        const w = 1 + (rect[2] % (width - u));
        const h = 1 + (rect[3] % (height - v));
        await python.run(`${setup}
r = load_tool("region_atlas")
region = r.Region("test", ${width}, ${height}, a.Material.LENS, lambda u,v: (u,v,0,255))
local = r.UvRect(${flipX ? u + w : u}, ${flipY ? v + h : v}, ${flipX ? -w : w}, ${flipY ? -h : h})
layouts = [r.Layout([region], (${width + 51},${height + 51}), {"test": r.Placement(px,py)}) for px,py in [(0,0),(${x},${y})]]
faces = []
for layout in layouts:
    face = {}
    g.relocate_face(local, region, layout, face)
    faces.append(face)
    rendered = r.render_atlas(layout)
    assert r.audit(layout, rendered) == []
    px,py = layout.origin(region.name)
    for v in range(${v}, ${v + h}):
        for u in range(${u}, ${u + w}):
            offset = ((py+v)*layout.size[0]+px+u)*4
            assert rendered[offset:offset+4] == bytes(region.pixel(u,v))
assert faces[1]["uv"] == [faces[0]["uv"][0]+${x}, faces[0]["uv"][1]+${y}]
assert faces[0]["uv_size"] == faces[1]["uv_size"]
`);
      },
    ),
    { numRuns: 20 },
  );
});

it("reduces decoded colour storage with a separate, shared paint atlas", () => {
  const fixed = readRgbaPng(`${directory}scooter_fixed.png`);
  const paint = readRgbaPng(`${directory}scooter_paint.png`);
  const lit = readRgbaPng(`${directory}scooter_lit.png`);
  expect([fixed.width, fixed.height]).toEqual([1600, 148]);
  expect([paint.width, paint.height]).toEqual([1022, 176]);
  expect([lit.width, lit.height]).toEqual([370, 13]);
  expect(paint.width * paint.height).toBeLessThan(1168 * 1992);
  const before = 1754 * 1696 * 4 * 15;
  const after = (fixed.width * fixed.height + paint.width * paint.height) * 4;
  expect(after).toBeLessThan(before * 0.85);
});

it("shares mirrored panel regions in the scooter atlases", async () => {
  const counts = JSON.parse(
    await python.run(`${built}
counts = {}
for area in ("shield", "head", "engine"):
    regions = 0
    slots = set()
    for layout in (fl, result.paint_source.layout):
        for region in layout.regions:
            if region.name.startswith(area + "_") and "_panel_" in region.name:
                regions += 1
                placement = layout.placement(region.name)
                slots.add((layout, placement.x, placement.y, region.width, region.height))
    counts[area] = [regions, len(slots)]
print(json.dumps(counts))
`),
  );
  // Each pair counts registered regions and occupied atlas slots.
  expect(counts).toEqual({
    shield: [289, 166],
    head: [208, 155],
    engine: [104, 103],
  });
}, 180_000);

it("stores repeated head and shield plate textures in shared atlas slots", async () => {
  const counts = JSON.parse(
    await python.run(`${built}
def counts(layout, prefix):
    regions = [r for r in layout.regions
               if r.name.startswith(prefix) and "_panel_" in r.name]
    slots = {(layout.placement(r.name).x, layout.placement(r.name).y, r.width, r.height)
             for r in regions}
    return [len(regions), len(slots)]

print(json.dumps({area: dict(fixed=counts(fl, area + "_"),
                            paint=counts(result.paint_source.layout, area + "_"))
                  for area in ("head", "shield")}))
`),
  );
  expect(counts).toEqual({
    head: { fixed: [66, 51], paint: [142, 104] },
    shield: { fixed: [5, 5], paint: [284, 161] },
  });
});

it("shares storage only within matching finishes and lit membership", () => {
  const slots = new Map<string, string>();
  for (const region of [...metadata.regions, ...metadata.fixedRegions]) {
    const slot = `${region.material === "paint"},${region.x},${region.y},${region.width},${region.height}`;
    const key = `${region.material},${isLitRegion(region.name)}`;
    expect(slots.get(slot) ?? key).toBe(key);
    slots.set(slot, key);
  }
  expect(slots.size).toBeLessThan(
    metadata.regions.length + metadata.fixedRegions.length,
  );
});

it("keeps capped preview samples unchanged when atlas regions move", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 256, max: 1900 }), async (origin) => {
      await python.run(`${setup}
p=load_tool("render_preview")
quad=[(0,0,0),(1,0,0),(1,1,0),(0,1,0)]
def patches(origin):
    texture=[[(v-origin,0,0,255)] for v in range(origin+48)]
    return list(p.textured_face(texture,{'uv':[0,origin],'uv_size':[1,48]},quad,'south',1,len(texture),merge=True,cells_per_unit=6))
assert patches(${origin})==patches(1)
`);
    }),
    { numRuns: 20 },
  );
});

it("keeps capped samples on their original texels under mirrored storage", async () => {
  const cases = await fc.sample(fc.tuple(fc.boolean(), fc.boolean()), {
    numRuns: 20,
    examples: [
      [true, true],
      [true, false],
      [false, true],
      [false, false],
    ],
  });
  const results = JSON.parse(
    await python.run(
      `${setup}
results = []
for index, (fx, fy) in enumerate(json.loads(input())):
    p=load_tool("render_preview")
    r=load_tool("region_atlas")
    texture=[[(u,v,0,255) for u in range(8)] for v in range(8)]
    mirrored=[list(reversed(row)) if fx else row for row in (reversed(texture) if fy else texture)]
    quad=[(0,0,0),(1,0,0),(1,1,0),(0,1,0)]
    for local in (r.UvRect(0,0,8,8),r.UvRect(8,8,-8,-8)):
        before={}
        local.apply(before)
        after={}
        local.to_atlas(r.Placement(0,0,fx,fy),8,8).apply(after)
        after=p.SampledUv(after,r.Placement(0,0,fx,fy))
        assert list(p.textured_face(texture,before,quad,'south',8,8,merge=True,cells_per_unit=3))==list(p.textured_face(mirrored,after,quad,'south',8,8,merge=True,cells_per_unit=3)), (index, fx, fy)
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

it("projects lit texel centres correctly across independently mirrored atlases", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 8 }),
      fc.integer({ min: 1, max: 8 }),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      async (width, height, baseX, baseY, litX, litY) => {
        await python.run(`${setup}
p=load_tool("render_preview")
w,h=${width},${height}
bx,by,lx,ly=${baseX ? "True" : "False"},${baseY ? "True" : "False"},${litX ? "True" : "False"},${litY ? "True" : "False"}
def geo(fx,fy):
    face={"uv":[w if fx else 0,h if fy else 0],"uv_size":[-w if fx else w,-h if fy else h]}
    return {"description":{"texture_width":w,"texture_height":h},"bones":[{"cubes":[{"uv":{"north":face}}]}]}
texture=[[(x,y,42,255) for x in range(w)] for y in range(h)]
projected=p.project_lit_texture(geo(bx,by),geo(lx,ly),texture)
expected=[list(reversed(row)) if bx!=lx else row for row in (reversed(texture) if by!=ly else texture)]
assert projected==expected
`);
      },
    ),
    { numRuns: 30 },
  );
});
