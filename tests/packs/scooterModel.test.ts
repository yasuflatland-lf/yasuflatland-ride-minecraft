import { readFileSync, statSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";
import {
  boneCubes,
  cubeBounds,
  loadScooterGeo,
  runWithScooterBuild,
} from "../tools/helpers/scooterGeo";
import { multipleAxes } from "./oneAxis";

type Cube = {
  origin: number[];
  size: number[];
  rotation?: number[];
  uv: Record<string, { uv: number[]; uv_size: number[] }>;
};
type AreaRow = {
  area: string;
  bones: readonly string[];
  assemblies: readonly string[];
};
// One row per area module (issues 6 to 11 each append one row).
// biome-ignore format: Keep independent area additions to a single line group.
const AREAS: readonly AreaRow[] = [
  {
    area: "running",
    bones: ["wheel_front", "wheel_rear", "steer", "body"],
    assemblies: [
      "running_wheel_front",
      "running_wheel_rear",
      "running_fork",
      "running_spring",
      "running_pedal",
    ],
  },
  { area: "stand", bones: ["stand"], assemblies: ["running_stand"] },
  {
    area: "struts",
    bones: [
      "steer",
      "body",
      "wheel_front_strut",
      "wheel_rear_strut",
      "wheel_rear_stem",
    ],
    assemblies: [],
  },
  {
    area: "body",
    bones: ["body"],
    assemblies: ["body_cowl", "body_tail", "body_frame", "body_floor"],
  },
  {
    area: "rear",
    bones: ["body", "tail_lights"],
    assemblies: [
      "rear_seat",
      "rear_lamp",
      "rear_dome",
      "rear_cage",
      "rear_flange",
      "rear_plate",
    ],
  },
  {
    area: "engine",
    bones: ["body"],
    assemblies: [
      "engine_casting",
      "engine_fan",
      "engine_kick",
      "engine_muffler",
      "engine_header",
    ],
  },
  {
    area: "head",
    bones: ["steer", "headlights"],
    assemblies: [
      "head_collar",
      "head_headset",
      "head_bib",
      "head_meter",
      "head_lamp",
      "head_controls",
      "head_levers",
      "head_mirrors",
    ],
  },
  {
    area: "shield",
    bones: ["body", "steer"],
    assemblies: ["shield_face", "shield_trim", "shield_ridge", "shield_fender"],
  },
  { area: "glow", bones: ["glow_front", "glow_rear"], assemblies: [] },
];

const python = startPythonWorker();
afterAll(() => python.close());
const setup = `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
g=load_tool('gen_scooter')
d=load_tool('scooter_dims')
k=load_tool('scooter_kit')
`;
let metadata: {
  areas: string[];
  table: Record<string, { owner: string; cubes: number }>;
  assemblies: Record<string, Cube[]>;
  ceiling: number;
  axis: number;
  allocation: Record<string, number>;
};
const geometry = loadScooterGeo();
const cubes = geometry.bones.flatMap((b) => b.cubes ?? []);

// Metadata setup peaked at 12.029 s in three loaded runs. Four times that rounds up to 49 s.
beforeAll(async () => {
  metadata = JSON.parse(
    await runWithScooterBuild(`${setup}
merged=k.AreaCubes()
allocation={}
for name in g.AREA_ORDER:
    area=load_tool('scooter_'+name)
    allocation[name]=area.ALLOCATION
    merged.merge(area.build())
a=load_tool('scooter_atlas')
regions=a.REGISTRY._regions
fixed=built.fixed.layout
paint=built.paint_source.layout
for cs in merged.values():
    for cube in cs:
        for face in cube['uv'].values():
            region=regions[face.region]
            g.relocate_face(a.region_atlas.UvRect.of(face),region,paint if region.material==a.Material.PAINT else fixed,face)
bones=[dict(name=name,pivot=[0,0,0],cubes=cs) for name,cs in merged.items()]
k.mirror_to_game(bones)
print(json.dumps(g.rounded(dict(areas=g.AREA_ORDER,table=g.ASSEMBLIES,assemblies=merged.assemblies,ceiling=d.CUBE_BUDGET_CEILING,axis=d.STEERING_AXIS_DEGREES,allocation=allocation))))
`),
  );
}, 49_000);

// Size of the generated geometry on main at the time of issue 1914.
const MAIN_GEOMETRY_BYTES = 1_390_072;

describe("scooter generated foundation", () => {
  it("keeps the generated geometry within twice the main baseline", () => {
    expect(
      ["scooter", "scooter_paint"].reduce(
        (sum, name) =>
          sum +
          statSync(
            `packs/yasu_ride_rp/models/entity/yasu_ride/${name}.geo.json`,
          ).size,
        0,
      ),
    ).toBeLessThanOrEqual(2 * MAIN_GEOMETRY_BYTES);
  });

  it("derives the budget from all area allocations under the ceiling", () => {
    expect(Object.keys(metadata.allocation)).toEqual(metadata.areas);
    const budget = Object.values(metadata.allocation).reduce(
      (a, b) => a + b,
      0,
    );
    expect(budget).toBe(2146);
    expect(cubes.length).toBeLessThanOrEqual(budget);
    expect(budget).toBeLessThanOrEqual(metadata.ceiling);
  });

  it("rejects an overallocated area and names it", async () => {
    await python.run(`${setup}
from unittest.mock import patch
for name in g.AREA_ORDER:
    area=load_tool('scooter_'+name)
    with patch.object(area, 'ALLOCATION', 0):
        try:
            g.build()
        except ValueError as error:
            assert name in str(error), str(error)
        else:
            raise AssertionError('Accepted overallocated area: ' + name)
`);
  });

  it("rejects an area missing either declaration", async () => {
    await python.run(`${setup}
from unittest.mock import patch
area=load_tool('scooter_glow')
for declaration in ('ALLOCATION', 'ASSEMBLIES'):
    with patch.object(area, declaration):
        delattr(area, declaration)
        try:
            g.build()
        except ValueError as error:
            assert 'glow' in str(error) and declaration in str(error), str(error)
        else:
            raise AssertionError('Accepted missing declaration: ' + declaration)
`);
  });

  it("rejects duplicate assembly names across areas", async () => {
    await python.run(`${setup}
from unittest.mock import patch
running=load_tool('scooter_running')
glow=load_tool('scooter_glow')
name='running_wheel_front'
with patch.dict(glow.ASSEMBLIES, {name: running.ASSEMBLIES[name]}):
    try:
        g.build()
    except ValueError as error:
        assert 'Duplicate scooter assembly' in str(error) and name in str(error), str(error)
    else:
        raise AssertionError('Accepted duplicate assembly: ' + name)
`);
  });

  it("keeps the exact ordered bone contract without rest rotations", () => {
    const steerZ =
      -11.8 + (17.9 - 4.3) * Math.tan((metadata.axis * Math.PI) / 180);
    const expected = [
      ["root", undefined, [0, 0, 0]],
      ["body", "root", [0, 0, 0]],
      ["steer", "root", [0, 17.9, steerZ]],
      ["wheel_front_fold", "steer", [0, 4.3, -11.8]],
      ["wheel_front", "wheel_front_fold", [0, 4.3, -11.8]],
      ["glow_front", "wheel_front_fold", [0, 4.3, -11.8]],
      ["wheel_front_strut", "steer", [0, 4.3, -11.8]],
      ["headlights", "steer", [0, 0, 0]],
      ["wheel_rear_fold", "body", [0, 4.3, 11.8]],
      ["wheel_rear", "wheel_rear_fold", [0, 4.3, 11.8]],
      ["glow_rear", "wheel_rear_fold", [0, 4.3, 11.8]],
      ["wheel_rear_strut", "body", [0, 4.3, 11.8]],
      ["wheel_rear_stem", "body", [0, 13.26, 11.8]],
      ["stand", "body", [0, 3.735, 1.045]],
      ["tail_lights", "body", [0, 0, 0]],
      ["seat_0", "body", [0, 10.5, 3.5]],
      ["seat_1", "body", [0, 10.5, 9.5]],
    ] as const;
    expect(geometry.bones.map((b) => b.name)).toEqual(
      expected.map((b) => b[0]),
    );
    for (const [index, bone] of geometry.bones.entries()) {
      expect(bone.parent).toBe(expected[index]?.[1]);
      for (let axis = 0; axis < 3; axis++) {
        expect(bone.pivot[axis]).toBeCloseTo(
          expected[index]?.[2][axis] ?? Number.NaN,
          3,
        );
      }
      expect((bone.rotation ?? []).every((v) => v === 0)).toBe(true);
      if ((bone.rotation ?? []).some((v) => v !== 0)) {
        expect(geometry.bones.some((child) => child.parent === bone.name)).toBe(
          false,
        );
      }
      if (bone.name.startsWith("seat_") || bone.name.endsWith("_fold")) {
        expect(bone.cubes ?? []).toEqual([]);
      }
    }
  });

  it("keeps struts outside every fold ancestry", () => {
    for (const name of ["wheel_front_strut", "wheel_rear_strut"]) {
      let bone = geometry.bones.find((b) => b.name === name);
      expect(bone).toBeDefined();
      while (bone?.parent) {
        expect(bone.parent.endsWith("_fold")).toBe(false);
        bone = geometry.bones.find((b) => b.name === bone?.parent);
      }
    }
  });

  it("places one exhaust locator at the body-mounted tailpipe outlet", () => {
    const owners = geometry.bones.filter((bone) => bone.locators?.exhaust);
    expect(owners).toHaveLength(1);
    const owner = owners[0];
    expect(owner?.name).toBe("body");
    // OUTLET_CENTER (-2.65, 4.18) and rear OUTLET_Z 11.15, after the x mirror.
    const outletEnd = [2.65, 4.18, 11.15];
    const locator = owner?.locators?.exhaust ?? [];
    expect(locator).toHaveLength(3);
    expect(
      Math.hypot(
        ...outletEnd.map((value, axis) => value - (locator[axis] ?? NaN)),
      ),
    ).toBeLessThanOrEqual(1);
    let ancestor = owner;
    while (ancestor) {
      expect(ancestor.name).not.toMatch(/_fold$|_strut$|_stem$/);
      const parent = ancestor.parent;
      ancestor = geometry.bones.find((bone) => bone.name === parent);
    }
  });

  it("rejects direct and indirect fold ancestors for either strut", async () => {
    await python.run(`${setup}
from unittest.mock import patch
for strut in d.STRUT_BONES.values():
    for fold in d.FOLD_BONES.values():
        for indirect in (False, True):
            bones=tuple((name, ('bridge' if indirect else fold) if name==strut else parent, pivot)
                        for name,parent,pivot in g.BONES)
            if indirect:
                bones+=(('bridge',fold,(0,0,0)),)
            with patch.object(g, 'BONES', bones):
                try:
                    g.build()
                except ValueError as error:
                    assert strut in str(error) and 'fold' in str(error).lower()
                else:
                    raise AssertionError('Accepted a strut below a fold bone')
`);
  });

  it("measures stand feet in generated model pixels without undoing the mirror", () => {
    const feet = boneCubes("stand").filter((cube) => cube.origin[1] === 0);
    expect(feet).toHaveLength(2);
    for (const cube of feet) {
      const [min, max] = cubeBounds(cube);
      expect(min).toEqual(cube.origin);
      expect(max).toEqual(
        cube.origin.map((v, axis) => v + (cube.size[axis] ?? 0)),
      );
      expect(min[1]).toBe(0);
      expect(max[1]).toBeGreaterThan(0);
    }
  });

  it("authorizes every compound cube through the exact assembly table", () => {
    expect(Object.keys(metadata.assemblies).sort()).toEqual(
      Object.keys(metadata.table).sort(),
    );
    for (const [name, members] of Object.entries(metadata.assemblies)) {
      expect(members).toHaveLength(metadata.table[name]?.cubes ?? -1);
      expect(metadata.table[name]?.owner).toBe("scooter");
    }
    const authorized = new Map<string, Cube["uv"][]>();
    for (const { uv, ...shape } of Object.values(metadata.assemblies).flat()) {
      const key = JSON.stringify(shape);
      const matches = authorized.get(key) ?? [];
      matches.push(uv);
      authorized.set(key, matches);
    }
    for (const { uv, ...shape } of cubes.filter(multipleAxes)) {
      expect(
        authorized
          .get(JSON.stringify(shape))
          ?.some((member) =>
            Object.entries(uv).every(([side, face]) =>
              isDeepStrictEqual(face, member[side]),
            ),
          ),
      ).toBe(true);
    }
  }, 90_000);

  it("keeps all face rectangles inside the texture and respects the ceiling", () => {
    for (const name of ["scooter", "scooter_paint", "scooter_lit"]) {
      const pass = JSON.parse(
        readFileSync(
          `packs/yasu_ride_rp/models/entity/yasu_ride/${name}.geo.json`,
          "utf8",
        ),
      )["minecraft:geometry"][0];
      const { texture_width: width, texture_height: height } = pass.description;
      expect(width).toBeLessThanOrEqual(2048);
      expect(height).toBeLessThanOrEqual(2048);
      for (const cube of pass.bones.flatMap(
        (bone: { cubes: Cube[] }) => bone.cubes,
      ) as Cube[]) {
        for (const face of Object.values(cube.uv)) {
          const [u = Number.NaN, v = Number.NaN] = face.uv;
          const [w = Number.NaN, h = Number.NaN] = face.uv_size;
          expect(Math.min(u, u + w)).toBeGreaterThanOrEqual(0);
          expect(Math.max(u, u + w)).toBeLessThanOrEqual(width);
          expect(Math.min(v, v + h)).toBeGreaterThanOrEqual(0);
          expect(Math.max(v, v + h)).toBeLessThanOrEqual(height);
        }
      }
    }
    expect(cubes.length).toBeLessThanOrEqual(metadata.ceiling);
  });

  it("aligns area order and assembly coverage", () => {
    expect(AREAS.map((row) => row.area)).toEqual(metadata.areas);
    expect([...new Set(AREAS.flatMap((row) => row.assemblies))].sort()).toEqual(
      Object.keys(metadata.table).sort(),
    );
  });

  it("keeps head paint cutouts attached to their plates after the final mirror", async () => {
    await python.run(`${setup}
head = load_tool("scooter_head")
atlas = load_tool("scooter_atlas")
area = head.build()
regions = {r.name: r for r in atlas.REGISTRY.regions()}
assert area == head.build()
assert regions == {r.name: r for r in atlas.REGISTRY.regions()}
k.mirror_to_game([dict(name="steer", pivot=[0, 0, 0], cubes=area["steer"])])

for (assembly, material), sheet in head._surfaces().items():
    if material != atlas.Material.PAINT:
        continue
    faces = [cube["uv"]["south"] for cube in area.assemblies[assembly]
             if regions[cube["uv"]["south"].region].material == material]
    for plate, face in zip(sheet.cubes, faces, strict=True):
        width, height, rgba = plate.tex
        u, v = face["uv"]
        du, dv = face["uv_size"]
        region = regions[face.region]
        for y in range(height):
            for x in range(width):
                sample_u = int(u + du * (x + .5) / width)
                sample_v = int(v + dv * (1 - (y + .5) / height))
                offset = 4 * (y * width + x)
                actual = tuple(region.pixel(sample_u, sample_v))
                assert actual == tuple(rgba[offset:offset + 4]), (assembly, x, y)
`);
  });

  for (const row of AREAS) {
    it(`keeps ${row.area} within its bone, assembly, and cube allocation`, async () => {
      const area: { bones: string[]; assemblies: string[]; cubes: number } =
        JSON.parse(
          await python.run(`${setup}
area=load_tool('scooter_'+${JSON.stringify(row.area)})
built=area.build()
missing=set(area.ASSEMBLIES).difference(built.assemblies)
assert not missing, f'Declared assemblies missing from build: {sorted(missing)}'
print(json.dumps(dict(bones=[name for name,cs in built.items() if cs],assemblies=list(built.assemblies),cubes=sum(map(len,built.values())))))
`),
        );
      expect(area.bones.sort()).toEqual([...row.bones].sort());
      expect(area.assemblies.sort()).toEqual([...row.assemblies].sort());
      expect(area.cubes).toBeLessThanOrEqual(
        metadata.allocation[row.area] ?? -1,
      );
    });
  }
});
