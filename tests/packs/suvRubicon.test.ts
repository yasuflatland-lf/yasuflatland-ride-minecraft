import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import { type Bone, turnedCorners } from "../support/geometry";
import { dimension } from "../support/suvDimensions";
import { assertOneAxis, multipleAxes } from "./oneAxis";

type SuvBone = Bone & { locators?: Record<string, number[]> };
const model = (stem: string): SuvBone[] =>
  JSON.parse(
    readFileSync(
      `packs/yasu_ride_rp/models/entity/yasu_ride/${stem}.geo.json`,
      "utf8",
    ),
  )["minecraft:geometry"][0].bones;
const corners = ["fl", "fr", "rl", "rr"];
const fixed = model("suv");

it("keeps the SUV bone contract in each pass", () => {
  for (const stem of ["suv", "suv_paint", "suv_lit"]) {
    const bones = model(stem);
    const required = [
      "root",
      "body",
      "headlights",
      "tail_lights",
      "windows_sealed",
      "rear_glass",
      ...corners.flatMap((corner) =>
        ["wheel", "door", "arm", "glow"].map((kind) => `${kind}_${corner}`),
      ),
      "prop_rl",
      "prop_rr",
      "sub_arm_rl",
      "sub_arm_rr",
      ...[0, 1, 2, 3].map((seat) => `seat_${seat}`),
    ];
    expect(bones.map(({ name }) => name)).toEqual(
      expect.arrayContaining(required),
    );
    expect(
      bones.find(({ name }) => name === "body")?.locators?.exhaust,
    ).toEqual([-9.7, 8.6, 49.8]);
  }
});

it("ships eight slot plates and a blank plate using frozen regions", () => {
  execFileSync("python3", [
    "-I",
    "-c",
    `
import gzip, json, re, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
g = load_tool('gen_suv')
model = g.build()
fixed = model.fixed.geometry["minecraft:geometry"][0]
shapes = [face.region for bone in fixed["bones"] for cube in bone.get("cubes", ())
          for face in cube["uv"].values()]
assert sum(name.startswith("region_e966059aead4_") for name in shapes) == 8
assert sum(name.startswith("region_f8cb9e28c39a_") for name in shapes) == 1
path = g.snapshot.TEMPLATE_DIR / 'regions/f8cb9e28c39a.png'
_, _, plate = load_tool('render_preview').read_png_bytes(path)
assert {plate[i:i+3] for i in range(0, len(plate), 4) if plate[i+3] == 255} == {bytes.fromhex('c4161c')}
with gzip.open(g.snapshot.TEMPLATE_DIR / 'cubes.json.gz', 'rt') as file:
    frozen = json.load(file)
assert not any(re.search(r'logo|lettering|badge|text', cube.get('name', ''), re.I) for cube in frozen['cubes'])
maps = {face.get('map') for cube in frozen['cubes'] for face in cube['faces'] if face}
tread_prefix = f'region_{g.tread.TREAD_MAP}_'
for packed in (model.fixed, model.paint, model.lit):
    for region in packed.layout.regions:
        if region.name.startswith('region_'):
            assert region.name.startswith(tread_prefix) or region.name.split('_')[1] in maps
        else:
            assert region.name.startswith(('interior_', 'swatch_'))
tread_regions = {region.name for region in model.fixed.layout.regions if region.name.startswith(tread_prefix)}
assert len(tread_regions) == 1
by_bone = {}
for bone in fixed['bones']:
    faces = [(side, face.region) for cube in bone.get('cubes', ()) for side, face in cube['uv'].items()
             if face.region in tread_regions]
    if faces:
        assert {side for side, _ in faces} == {'up'}
        by_bone[bone['name']] = len(faces)
assert by_bone == dict.fromkeys((*g.bones.WHEELS, 'body'), 24), by_bone
for packed in (model.paint, model.lit):
    assert not any(region.name.startswith(tread_prefix) for region in packed.layout.regions)
`,
  ]);
}, 180_000);

it("keeps the hardtop within the roof allowance and pins the wheel dimensions", () => {
  const body = fixed.find((bone) => bone.name === "body");
  if (!body) throw new Error("Missing body");
  const top = Math.max(
    ...(body.cubes ?? []).flatMap((cube) =>
      turnedCorners(body, cube).map(([, y]) => y),
    ),
  );
  expect(top / 16).toBeGreaterThanOrEqual(SUV_SPEC.carHeight);
  expect(top / 16).toBeLessThanOrEqual(SUV_SPEC.carHeight + 0.3);
  expect(top).toBeCloseTo(dimension("ROOF_TENT_HOST_HEIGHT"), 0);

  const hubs = corners.map((name) => {
    const wheel = fixed.find((bone) => bone.name === `wheel_${name}`);
    if (!wheel?.pivot) throw new Error(`Missing wheel_${name}`);
    const ys = (wheel.cubes ?? []).flatMap((cube) =>
      turnedCorners(wheel, cube).map(([, y]) => y),
    );
    const extent = Math.max(...ys) - Math.min(...ys);
    const diameter = dimension("TYRE_DIAMETER");
    // The sidewall ribs still reach the nominal radius, so removing the tread blocks (ADR 0214)
    // only trims the extent where the 24-gon crown sits below the old block tops.
    expect(extent).toBeGreaterThanOrEqual(diameter - 0.05);
    expect(extent).toBeLessThanOrEqual(diameter);
    expect(wheel.pivot[1]).toBe(dimension("WHEEL_CENTER_Y"));
    return wheel.pivot;
  });
  for (const side of [0, 1]) {
    expect((hubs[side + 2]?.[2] ?? 0) - (hubs[side]?.[2] ?? 0)).toBe(
      dimension("WHEELBASE"),
    );
  }
  expect(Math.abs((hubs[0]?.[0] ?? 0) - (hubs[1]?.[0] ?? 0))).toBe(
    dimension("TRACK"),
  );
});

it("confines compound rotations to the registered frozen exterior (ADR 0167)", () => {
  const compound = (stem: string) =>
    model(stem)
      .flatMap((bone) => bone.cubes ?? [])
      .filter(multipleAxes);
  const registered = { suv: 1665, suv_paint: 821 };
  for (const [stem, count] of Object.entries(registered)) {
    const cubes = compound(stem);
    expect(cubes).toHaveLength(count);
    assertOneAxis(
      model(stem).flatMap((bone) => bone.cubes ?? []),
      { [`exterior_${stem}`]: cubes },
    );
  }
  const lit = model("suv_lit").flatMap((bone) => bone.cubes ?? []);
  assertOneAxis(lit, {});
});
