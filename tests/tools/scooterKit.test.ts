import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker({ hashSeed: 0 });
afterAll(() => python.close());
const setup = `import json, math, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
k=load_tool('scooter_kit')
a=load_tool('scooter_atlas')
d=load_tool('scooter_dims')
t=load_tool('cube_tilt')
`;
// The shared build peaked at 10.090 s in three loaded runs. Four times that rounds up to 41 s.
const GENERATOR_TIMEOUT_MS = 41_000;
const scalar = fc.double({ min: -20, max: 20, noNaN: true });
const angle = fc.double({ min: -170, max: 170, noNaN: true });

describe("scooter frame and dimensions", () => {
  it("mirrors rotated corners and keeps assembly objects live", async () => {
    await fc.assert(
      fc.asyncProperty(angle, angle, angle, scalar, async (rx, ry, rz, x) => {
        await python.run(`${setup}
c=k.box([${x},2,3],[${x}+2,5,7],a.faces('rubber'))
c.update(pivot=[1,2,3],rotation=[${rx},${ry},${rz}])
before=t.corners(c)
area=k.AreaCubes()
area.add('body',c,assembly='test')
bones=[dict(name='body',pivot=[1,2,3],locators={'seat':[2,3,4]},cubes=area['body'])]
k.mirror_to_game(bones)
after=t.corners(c)
assert all(min(max(abs(p[i]-q[i]) for i in range(3)) for q in after)<=1e-6 for p in [[-v[0],v[1],v[2]] for v in before])
assert area.assemblies['test'][0] is c
assert bones[0]['locators']['seat']==[-2,3,4]
`);
      }),
      { numRuns: 40 },
    );
  });

  it("mirrors a lone east or west face onto the opposite side", async () => {
    await python.run(`${setup}
for side, other in (("east", "west"), ("west", "east")):
    face = a.face("chrome", 1, 2, 3, 4)
    cube = k.box([1,2,3], [3,5,7], {side: face})
    k.mirror_to_game([dict(pivot=[0,0,0], cubes=[cube])])
    assert list(cube["uv"]) == [other]
    assert cube["uv"][other] == {"uv": [4,2], "uv_size": [-3,4]}
`);
  });

  it("flips U on the four side faces and leaves the up and down faces alone", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 1, max: 20 }),
        async (u, du) => {
          await python.run(`${setup}
c=k.box([0,0,0],[1,1,1],a.faces('chrome',${u},3,${du},5))
k.mirror_to_game([dict(name='body',pivot=[0,0,0],cubes=[c])])
for name in ('north','south','east','west'):
    assert c['uv'][name]['uv']==[${u}+${du},3] and c['uv'][name]['uv_size']==[-${du},5], name
for name in ('up','down'):
    assert c['uv'][name]['uv']==[${u},3] and c['uv'][name]['uv_size']==[${du},5], name
`);
        },
      ),
      { numRuns: 20 },
    );
  });

  it("uses the measured steering line, grounded tyres, and wheelbase", async () => {
    const result = JSON.parse(
      await python.run(`${setup}
assert d.AXLE_Y==d.TYRE_RADIUS
assert d.FRONT_AXLE_Z==-11.8 and d.REAR_AXLE_Z==11.8
assert d.REAR_AXLE_Z-d.FRONT_AXLE_Z==d.WHEELBASE
assert d.STEER_PIVOT==(0,d.HEADSET_Y,d.steering_axis_z(d.HEADSET_Y))
assert abs(math.degrees(math.atan2(d.STEER_PIVOT[2]-d.FRONT_AXLE_Z,d.HEADSET_Y-d.AXLE_Y))-20.9)<1e-9
print(json.dumps(d.i2m(425,537)))
`),
    );
    expect(result).toEqual([0, 0]);
  });
});

describe("generated scooter", () => {
  beforeAll(async () => {
    await python.run(`${setup}
import builtins
assert sys.flags.hash_randomization == 0
builtins.scooter_build = load_tool("gen_scooter").build()
`);
  }, GENERATOR_TIMEOUT_MS);

  const withBuild = (script: string) =>
    python.run(`${setup}
from pathlib import Path
from builtins import scooter_build as built
${script}
`);

  it("matches generated scooter geometry and atlas pixels with hash randomization disabled", async () => {
    await withBuild(`
rp = Path("packs/yasu_ride_rp")
source = Path(".cache/generated/scooter_source.geo.json")
assert built.source_geometry["minecraft:geometry"][0] == json.loads(source.read_text()), source
for name, part in (("scooter", built.fixed), ("scooter_paint", built.paint), ("scooter_lit", built.lit)):
    path = rp / "models/entity/yasu_ride" / (name + ".geo.json")
    assert part.geometry == json.loads(path.read_text()), path
decode = load_tool("render_preview").read_png_bytes
for name, part in (("scooter_fixed", built.fixed), ("scooter_paint", built.paint)):
    path = rp / "textures/entity/yasu_ride" / (name + ".png")
    assert decode(path) == (*part.layout.size, part.pixels), path
`);
  });

  it("rejoins the shipped faces with stacked atlas coordinates", async () => {
    await withBuild(`
shipped = built.full_geometry["minecraft:geometry"][0]
preview = load_tool("render_preview")
merged, texture = preview.load_scooter_model(Path("packs/yasu_ride_rp"), built)
shipped_paint_regions = {region.name for region in built.paint.layout.regions}
fixed_height = built.fixed.layout.size[1]
assert len(texture) == fixed_height + built.paint.layout.size[1]
assert len(texture[0]) == max(built.fixed.layout.size[0], built.paint.layout.size[0])
for shipped_bone, merged_bone in zip(shipped["bones"], merged["bones"], strict=True):
    assert {k: v for k, v in shipped_bone.items() if k != "cubes"} == {
        k: v for k, v in merged_bone.items() if k != "cubes"
    }
    for cube, rejoined in zip(shipped_bone["cubes"], merged_bone["cubes"], strict=True):
        assert {k: v for k, v in cube.items() if k != "uv"} == {
            k: v for k, v in rejoined.items() if k != "uv"
        }
        assert list(cube["uv"]) == list(rejoined["uv"])
        for name, face in cube["uv"].items():
            translated = dict(rejoined["uv"][name])
            u, v = translated["uv"]
            translated["uv"] = [u, v - (fixed_height if face.region in shipped_paint_regions else 0)]
            assert translated == face
`);
  });
});
