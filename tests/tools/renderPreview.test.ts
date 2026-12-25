import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BULLDOZER_SPEC } from "../../src/domain/vehicle/kinds/bulldozer/spec";
import { CAMPER_SPEC } from "../../src/domain/vehicle/kinds/camper/spec";
import { SCOOTER_SPEC } from "../../src/domain/vehicle/kinds/scooter/spec";
import { SPORTSBOAT_SPEC } from "../../src/domain/vehicle/kinds/sportsboat/spec";
import { startPythonWorker } from "../support/pythonWorker";
import { RESORT_GEAR } from "../support/resortGear";

const python = startPythonWorker();
afterAll(() => python.close());

type Point = [number, number, number];

// Runs collect_faces from tools/render_preview.py on a geometry and returns the
// center of every opaque face it draws, in the preview's mirrored frame.
const faceCenters = async (geometry: unknown): Promise<Point[]> => {
  const script = [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "import render_preview",
    "geo = json.loads(sys.stdin.read())",
    "pose = {'lamps': False, 'dusk': False}",
    "polygons, _ = render_preview.collect_faces(geo, [[(255, 255, 255, 255)]], pose)",
    "print(json.dumps([[sum(p[i] for p in quad) / len(quad) for i in range(3)] for quad, _, _ in polygons]))",
  ].join("\n");
  const out = await python.run(script, JSON.stringify(geometry));
  return JSON.parse(out);
};

const face = { uv: [0, 0], uv_size: [1, 1] };
const uv = Object.fromEntries(
  ["north", "south", "east", "west", "up", "down"].map((f) => [f, face]),
);
// A 1 px bar along -z whose north face is centered on (0, y, z).
const bar = (y: number, z: number, length: number) => ({
  origin: [-0.5, y - 0.5, z],
  size: [1, 1, length],
  uv,
});

const LEAN = 50;
const PIVOT_Y = 10;
const geometry = {
  description: { texture_width: 1, texture_height: 1 },
  bones: [
    { name: "body", pivot: [0, 0, 0], cubes: [bar(0, -5, 1)] },
    {
      name: "steering",
      parent: "body",
      pivot: [0, PIVOT_Y, 0],
      rotation: [LEAN, 0, 0],
      cubes: [bar(PIVOT_Y, -10, 10)],
    },
    {
      name: "rim",
      parent: "steering",
      pivot: [0, 0, 0],
      cubes: [bar(PIVOT_Y, -21, 1)],
    },
  ],
};

const expectNear = (centers: Point[], [x, y, z]: Point) => {
  const nearest = Math.min(
    ...centers.map(([cx, cy, cz]) => Math.hypot(cx - x, cy - y, cz - z)),
  );
  expect(nearest, `a face centered on ${[x, y, z]}`).toBeLessThan(1e-6);
};

describe("render_preview.py bone rotations", () => {
  let centers: Point[];
  beforeAll(async () => {
    centers = await faceCenters(geometry);
  });
  const s = Math.sin((LEAN * Math.PI) / 180);
  const c = Math.cos((LEAN * Math.PI) / 180);

  it("turns a rotated bone's cubes about its pivot the way the game does", () => {
    // In game a positive x rotation lays the steering column's front end down
    // toward the dashboard, as on a bus.
    expectNear(centers, [0, PIVOT_Y - 10 * s, -10 * c]);
  });

  it("carries a parent bone's rotation to its child bones", () => {
    expectNear(centers, [0, PIVOT_Y - 21 * s, -21 * c]);
  });

  it("leaves bones outside the rotated chain where they are", () => {
    expectNear(centers, [0, 0, -5]);
  });
});

const pngSize = (path: string): [number, number] => {
  const png = readFileSync(path);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

describe("camping gear, low chair, and tent previews (ADR 0093, 0122, 0130)", () => {
  it("keeps one 128 px preview per camping gear item and the vehicle frame for the rest", async () => {
    const ids = (
      JSON.parse(readFileSync("tools/camping_gear.json", "utf8")) as {
        id: string;
      }[]
    ).map((g) => g.id);
    const names = [
      ...ids,
      ...RESORT_GEAR.map((piece) => piece.name),
      "noga_chair",
      "low_chair",
      "tent",
      "roof_tent",
      "camp_table",
      "fire_pit",
      "dutch_oven",
      "gas_lantern",
    ];
    const directory = "docs/images/items/camping-gear";
    const files = readdirSync(directory).filter((file) =>
      file.endsWith(".png"),
    );
    expect(files.sort()).toEqual(names.map((name) => `${name}.png`).sort());
    for (const file of files) {
      expect(pngSize(`${directory}/${file}`)).toEqual([128, 128]);
    }
    expect(pngSize("docs/images/camper-side.png")).toEqual([800, 600]);
    expect(
      await previewPython(
        `print(json.dumps([r.image_size(n) for n in ${JSON.stringify(names.map((name) => `items/camping-gear/${name}.png`).concat("camper-side.png"))}]))`,
      ),
    ).toEqual([...names.map(() => [128, 128]), [800, 600]]);
  });
});

const previewScript = (body: string) =>
  [
    "import json, sys",
    "from pathlib import Path",
    "sys.path.insert(0, 'tools')",
    "import render_preview as r",
    body,
  ].join("\n");

// Scripts share one worker, so r stays imported between tests: patch module
// settings with unittest.mock, never assign them.
const previewPython = async (body: string, cases: unknown = null) =>
  JSON.parse(await python.run(previewScript(body), JSON.stringify(cases)));

describe("render_preview.py flight poses", () => {
  it("builds wheel and fold transforms from the requested animation and lift", async () => {
    const cases = await fc.sample(
      fc.tuple(
        fc.integer({ min: -180, max: 180 }),
        fc.tuple(
          fc.integer({ min: -32, max: 32 }),
          fc.integer({ min: -32, max: 32 }),
          fc.integer({ min: -32, max: 32 }),
        ),
        fc.integer({ min: 0, max: 64 }),
      ),
      { numRuns: 20 },
    );
    const results = await previewPython(
      `results = []
for index, (angle, position, lift) in enumerate(json.loads(input())):
    transform = {"rotation": [13, 27, angle], "position": position}
    animations = {"animations": {"animation.example.ride.wheels_folded": {"bones": {
        "wheel_left": transform, "wheel_front_fold": transform,
        "body": transform, "strut": {"position": position},
        "arm_left": {"scale": [1, 1, 1]}
    }}, "animation.example.other.wheels_folded": {"bones": {}}}}
    flight = r.build_flight_pose(animations, "animation.example.ride.wheels_folded", lift=lift)
    results.append({"folds": dict(flight.folds), "lift": flight.lift})
print(json.dumps(results))`,
      cases,
    );
    expect(results).toHaveLength(cases.length);
    cases.forEach(([angle, position, lift], index) => {
      expect(
        results[index],
        `case ${index}: ${JSON.stringify(cases[index])}`,
      ).toEqual({
        folds: {
          wheel_left: [angle, position],
          wheel_front_fold: [angle, position],
          strut: [0, position],
        },
        lift,
      });
    });
  });

  it("owns immutable fold data independently of its animation input", async () => {
    expect(
      await previewPython(`
from dataclasses import FrozenInstanceError
bones = {"wheel_left": {"rotation": [0, 0, 90], "position": [6, -4, 0]}}
flight = r.build_flight_pose({"animations": {"fold": {"bones": bones}}}, "fold", lift=24.0)
bones["wheel_left"]["position"][0] = 100
assert flight.folds["wheel_left"] == (90, (6, -4, 0))
assert r.SUV_FLIGHT_LIFT == 24.0 and isinstance(r.SUV_FLIGHT_LIFT, float)
try:
    flight.lift = 0
except FrozenInstanceError:
    pass
else:
    raise AssertionError("mutable flight lift")
try:
    flight.folds["wheel_left"] = (0, (0, 0, 0))
except TypeError:
    pass
else:
    raise AssertionError("mutable flight folds")
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("applies the specified fold about its pivot, then position, lift and mirror in both collectors", async () => {
    const cases = await fc.sample(
      fc.tuple(
        fc.integer({ min: -180, max: 180 }),
        fc.integer({ min: -8, max: 8 }),
        fc.integer({ min: 0, max: 48 }),
      ),
      { numRuns: 20 },
    );
    const results = await previewPython(
      `results = []
for index, (angle, offset, lift) in enumerate(json.loads(input())):
    import math
    geo = ${JSON.stringify({ description: { texture_width: 1, texture_height: 1 }, bones: [{ name: "wheel_test", pivot: [1, 2, 3], cubes: [bar(4, -5, 1)] }] })}
    texture = [[(255, 255, 255, 255)]]
    pose = {"lamps": False, "dusk": False, "submarine": False, "hover": False}
    flight = r.build_flight_pose({"animations": {"fold": {"bones": {"wheel_test": {
        "rotation": [0, 0, angle], "position": [offset, -4, 2]
    }}}}}, "fold", lift=lift)
    for collect in (lambda **kw: r.collect(geo, texture, {}, pose, **kw),
                    lambda **kw: r.collect_faces(geo, texture, pose, **kw)[0]):
        original = collect()
        assert collect(flight=None) == original, (index, angle, offset, lift)
        folded = collect(flight=flight)
        assert len(folded) == len(original), (index, angle, offset, lift)
        s, c = math.sin(math.radians(-angle)), math.cos(math.radians(-angle))
        for (before, _, _), (after, _, _) in zip(original, folded):
            for (mx, y, z), actual in zip(before, after):
                x = -mx
                expected = (-(1 + (x - 1) * c - (y - 2) * s + offset),
                            2 + (x - 1) * s + (y - 2) * c - 4 + lift, z + 2)
                assert all(abs(a - b) < 1e-9 for a, b in zip(actual, expected)), (index, angle, offset, lift, actual, expected)
    results.append(True)
print(json.dumps(results))`,
      cases,
    );
    expect(results).toHaveLength(cases.length);
    results.forEach((result: unknown, index: number) => {
      expect(result, `case ${index}: ${JSON.stringify(cases[index])}`).toBe(
        true,
      );
    });
  });

  it("translates position-only struts without turning them in both collectors", async () => {
    expect(
      await previewPython(`
geo = ${JSON.stringify({ description: { texture_width: 1, texture_height: 1 }, bones: [{ name: "strut", pivot: [1, 2, 3], cubes: [bar(4, -5, 1)] }] })}
texture = [[(255, 255, 255, 255)]]
pose = {"lamps": False, "dusk": False, "submarine": False, "hover": False}
flight = r.build_flight_pose({"animations": {"fold": {"bones": {
    "strut": {"position": [2, -3.5, 1]}
}}}}, "fold", lift=16)
for collect in (lambda **kw: r.collect(geo, texture, {}, pose, **kw),
                lambda **kw: r.collect_faces(geo, texture, pose, **kw)[0]):
    original = collect()
    moved = collect(flight=flight)
    assert len(original) == len(moved) > 0
    for (before, _, _), (after, _, _) in zip(original, moved):
        for (x, y, z), actual in zip(before, after):
            assert actual == (x - 2, y - 3.5 + 16, z + 1)
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("keeps cached texture patches in their own flight pose", async () => {
    expect(
      await previewPython(`
geo = ${JSON.stringify({ description: { texture_width: 1, texture_height: 1 }, bones: [{ name: "wheel_test", pivot: [0, 0, 0], cubes: [bar(0, -5, 1)] }] })}
texture = [[(255, 0, 0, 255), (0, 255, 0, 255)]]
pose = {"lamps": False, "dusk": False}
flight = r.FlightPose({"wheel_test": (90, (6, -4, 0))}, 24.0)
for deferred in (False, True):
    cache = {}
    def collect(flight, face_cache=None):
        polygons, glass = r.collect_faces(geo, texture, pose, texture_mapping=True,
            flight=flight, face_cache=face_cache, defer_textures=deferred)
        return [patch for quad, color, _ in polygons
                for patch, _, _ in (color.patches(quad) if isinstance(color, r.TextureFace) else [(quad, color, None)])]
    for current in (None, flight, r.FlightPose(flight.folds, 12.0), None, flight):
        assert collect(current, cache) == collect(current)
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("carries a folded parent's transform to child discs and drives ground lighting without hover flags", async () => {
    expect(
      await previewPython(`
geo = ${JSON.stringify({
        description: { texture_width: 1, texture_height: 1 },
        bones: [
          {
            name: "wheel_front_fold",
            pivot: [0, 0, 0],
            rotation: [0, 0, 30],
            cubes: [bar(0, -5, 1)],
          },
          {
            name: "glow_front",
            parent: "wheel_front_fold",
            cubes: [bar(0, -5, 1)],
          },
        ],
      })}
texture = [[(255, 255, 255, 255)]]
pose = {"lamps": False, "dusk": False}
flight = r.build_flight_pose({"animations": {"fold": {"bones": {"wheel_front_fold": {
    "rotation": [0, 0, 90], "position": [6, -4, 0]
}}}}}, "fold", lift=24.0)
assert r.collect_faces(geo, texture, pose, flight=None) == r.collect_faces(geo, texture, pose)
polygons, _ = r.collect_faces(geo, texture, pose, flight=flight)
assert [q for q, _, group in polygons if group == "disc"] == [q for q, _, group in polygons if group is None]
layers = r.ground_layers(polygons, pose, 0, flight=flight)
assert layers[0][1] == r.FLIGHT_SHADOW_ALPHA
assert any(color == r.GLOW_LIT for _, _, color in layers)
assert r.ground_layers(polygons, pose, 0)[0][1] == r.SHADOW_ALPHA
print(json.dumps(True))
`),
    ).toBe(true);
  });
});

describe("render_preview.py scene selection", () => {
  it("returns every scene in order for None and keeps SCENES order for any subset", async () => {
    expect(
      await previewPython(`
import itertools
assert r.select_scenes(None) == r.SCENES
assert r.SCENE_NAMES == ("suv", "boat", "camper", "bulldozer", "scooter", "gear")
for size in range(len(r.SCENE_NAMES) + 1):
    for combo in itertools.combinations(r.SCENE_NAMES, size):
        reversed_names = list(reversed(combo))
        picked = r.select_scenes(reversed_names)
        assert [s.name for s in picked] == list(combo)
        assert r.select_scenes(list(combo) + list(combo)) == picked
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("raises naming the unknown scene and the valid names", async () => {
    expect(
      await previewPython(`
try:
    r.select_scenes(["suv", "tractor"])
except ValueError as error:
    message = str(error)
    assert "tractor" in message
    assert all(name in message for name in r.SCENE_NAMES)
else:
    raise AssertionError("unknown scene accepted")
print(json.dumps(True))
`),
    ).toBe(true);
  });
});

describe("render_preview.py --scene CLI", () => {
  it("rejects unknown scenes with the valid names", () => {
    const result = spawnSync(
      "python3",
      ["-I", "tools/render_preview.py", "x", "y", "--scene", "tractor"],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Unknown scene 'tractor'");
    for (const name of [
      "suv",
      "boat",
      "camper",
      "bulldozer",
      "scooter",
      "gear",
    ]) {
      expect(result.stderr).toContain(name);
    }
  });

  it.each([
    ["--gear", "sugar_pot", "--out", "unused"],
    ["--view", "sinkTap", "--out", "unused"],
    ["--beach-chair-form", "chair"],
  ])("rejects --scene with review arguments %j", (...args) => {
    const result = spawnSync(
      "python3",
      ["-I", "tools/render_preview.py", "x", "--scene", "suv", ...args],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--scene cannot be combined");
    expect(result.stderr).toContain(args[0]);
  });

  // Three main runs peaked at 21.724 s, giving an 87 s timeout at 4x.
  it("checks only SUV images without writing or requiring other scenes", async () => {
    expect(
      await previewPython(`
import contextlib, io, tempfile
from unittest.mock import patch
rp = Path('packs/yasu_ride_rp')
with tempfile.TemporaryDirectory() as directory:
    output = Path(directory)
    names = ('suv-front-left.png', 'suv-flying-headlights.png', 'suv-side.png', 'suv-submarine-rear.png')
    before = {name: Path('docs/images', name).read_bytes() for name in names}
    for name, data in before.items():
        (output / name).write_bytes(data)
    sentinel = output / 'boat-front-left.png'
    sentinel.write_bytes(b'untouched')
    def pixels(jobs, workers):
        return [bytearray(channel for row in r.read_png(Path(job.name)) for pixel in row for channel in pixel) for job in jobs]
    with patch.object(sys, 'argv', ['render_preview.py', str(rp), str(output), '--scene', 'suv', '--check']), \
         patch.object(r, 'rasterize_all', side_effect=pixels), contextlib.redirect_stdout(io.StringIO()):
        r.main()
    assert {name: (output / name).read_bytes() for name in names} == before
    assert sentinel.read_bytes() == b'untouched'
    assert set(p.name for p in output.iterdir()) == {*names, sentinel.name}
print(json.dumps(True))
`),
    ).toBe(true);
  }, 87_000);

  it("partitions checked outputs and owned icons across all six CLI selections", async () => {
    expect(
      await previewPython(`
import contextlib, io, tempfile
from unittest.mock import patch
fit = r.ScreenFit(None, 1, 0, 0)
def job(name, size=1):
    return r.RasterJob(name, [], [], fit, size, size, None, {}, ())
def builder(name):
    def build(rp, icon_path):
        preview = job(f'{r.GEAR_DIR}/sugar_pot.png' if name == 'gear' else f'{name}.png')
        icon = job(str(icon_path), r.ICON_SIZE) if name == 'suv' and icon_path else None
        return r.SceneResult({preview.name: preview}, icon)
    return build
scenes = tuple(r.Scene(name, builder(name)) for name in r.SCENE_NAMES)
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    packs = [root / r.GEAR_ICON_PACK, root / r.ICON_GRAYSCALE_PACK]
    for pack in packs:
        pack.mkdir()
        (pack / 'manifest.json').write_text('{}')
    def run(names, check=True, timing=False):
        args = ['render_preview.py', 'unused', str(root / 'images'), '--icons', *map(str, packs), '--jobs', '4']
        if check: args.append('--check')
        if timing: args.append('--timing')
        for name in names: args.extend(['--scene', name])
        touched = []
        def rgba(out, path, width, height, pixels, rgb=False):
            assert out.check == check
            touched.append(str(path.relative_to(root)))
        stderr = io.StringIO()
        with patch.object(sys, 'argv', args), patch.object(r.texture_io.Outputs, 'rgba', rgba), \
             patch.object(r, 'rasterize_all', side_effect=lambda jobs, workers: [bytearray(j.width*j.height*4) for j in jobs]), \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr):
            r.main()
        return touched, stderr.getvalue().splitlines()
    with patch.object(r, 'SCENES', scenes):
        full, _ = run([])
        single = [run([name])[0] for name in r.SCENE_NAMES]
        assert set(full) == set(path for paths in single for path in paths)
        assert sum(map(len, single)) == len(full) == 9
        assert single[0] == ['images/suv.png', f'{r.GEAR_ICON_PACK}/pack_icon.png', f'{r.ICON_GRAYSCALE_PACK}/pack_icon.png']
        assert single[-1] == [f'images/{r.GEAR_DIR}/sugar_pot.png', f'{r.GEAR_ICON_PACK}/{r.GEAR_ICON_DIR}/sugar_pot.png']
        selected, lines = run(['gear', 'suv', 'suv'], timing=True)
        assert selected == single[0] + single[-1]
        assert len(lines) == 3, lines
        for line, name, count in zip(lines, ['suv', 'gear'], [2, 2]):
            fields = dict(field.split('=') for field in line.split())
            assert fields['scene'] == name and int(fields['jobs']) == count, line
            assert float(fields['build']) >= 0, line
        assert lines[-1].startswith('PHASE_TIMING '), lines
        written, lines = run(['boat'], check=False, timing=True)
        assert written == ['images/boat.png']
        assert lines[0].startswith('scene=boat build=')
        assert run(['boat'])[1] == []
print(json.dumps(True))
`),
    ).toBe(true);
  });
});

it("ScreenFit maps quads the same after pickling", async () => {
  expect(
    await previewPython(`
import pickle
quad = [(-2, 1, -3), (4, 1, -3), (4, 5, 2), (-2, 5, 2)]
camera = r.Camera(quad)
scale, off_x, off_y = 317.5, 123.25, -47.75
fit = r.ScreenFit(camera, scale, off_x, off_y)
assert pickle.loads(pickle.dumps(fit))(quad) == fit(quad)
assert fit(quad) == [(off_x + scale * x, off_y + scale * y, q) for x, y, q in map(camera.project, quad)]
print(json.dumps(True))
`),
  ).toBe(true);
});

describe("render_preview.py sports boat layers", () => {
  it("places the waterline at the sports boat's deck draft", async () => {
    expect(await previewPython("print(json.dumps(r.BOAT_WATERLINE))")).toBe(
      SPORTSBOAT_SPEC.deckDraft * 16,
    );
  });

  it("keeps the same cutout on both faces of a sports boat plate", async () => {
    expect(
      await previewPython(`
uv = {"north": {"uv": [0, 0], "uv_size": [2, 2]},
      "south": {"uv": [2, 0], "uv_size": [-2, 2]}}
cube = {"origin": [0, 0, 0], "size": [2, 2, 0.1], "uv": uv}
geo = {"description": {"texture_width": 2, "texture_height": 2},
       "bones": [{"name": "body", "cubes": [cube]}]}
clear = (0, 0, 0, 0)
texture = [[(60, 90, 120, 255), clear], [clear, clear]]
polygons, _ = r.collect_boat([(geo, texture)], {"lamps": False, "dusk": False})
# Preview coordinates mirror model x. Bedrock reads north U toward +model x.
print(json.dumps([[min(x for x,y,z in quad), max(x for x,y,z in quad),
                   min(y for x,y,z in quad), max(y for x,y,z in quad), quad[0][2]]
                  for quad, _, _ in polygons]))
`),
    ).toEqual([
      [-1, 0, 1, 2, 0],
      [-1, 0, 1, 2, 0.1],
    ]);
  });

  it("blends glass over the solid RGB icon background when no body plate is behind it", async () => {
    expect(
      await previewPython(`
s = r.SUPERSAMPLE
pane = [(0,0,1), (s,0,1), (s,s,1), (0,s,1)]
pixels = r.rasterize([], [], lambda quad: quad, 1, 1, background=[(100,0,0,1.0)]*(s*s),
                     bloom={}, see_through=[(pane,(0,0,200),0.5)])
print(json.dumps(list(pixels)))
`),
    ).toEqual([50, 0, 100, 255]);
  });

  it("draws partial alpha and cuts alpha zero using each layer's own texture", async () => {
    expect(
      await previewPython(`
face = {"uv": [0, 0], "uv_size": [4, 1]}
def layer(z, texture):
    cube = {"origin": [0, 0, z], "size": [4, 1, 1], "uv": {"north": face}}
    geo = {"description": {"texture_width": 4, "texture_height": 1},
           "bones": [{"name": "body", "cubes": [cube]}]}
    return geo, [texture]

clear = (200, 0, 0, 0)
layers = [
    layer(0, [clear, (0, 0, 200, 128), (200, 200, 0, 1), (0, 200, 200, 254)]),
    layer(1, [(0, 200, 0, 255), (200, 0, 0, 80), clear, clear]),
    layer(2, [clear, (0, 0, 200, 255), clear, clear]),
]
polygons, glass = r.collect_boat(layers, {"lamps": False, "dusk": False})

def project(quad):
    return [(-x * r.SUPERSAMPLE, y * r.SUPERSAMPLE, 1 / (1 + z)) for x, y, z in quad]

# The red pane at x [1, 2] covers output pixel (1, 0) over the blue plate.
pixels = r.rasterize(polygons, [], project, 4, 1, bloom={}, see_through=glass[-1:])

def depths(quad):
    return sorted({z for _, _, z in quad})

print(json.dumps({
    "opaque": [[rgb, depths(quad)] for quad, rgb, _ in polygons],
    "glass": [[rgb, alpha, depths(quad)] for quad, rgb, alpha in glass],
    "blended": list(pixels[4:8]),
}))
`),
    ).toEqual({
      opaque: [
        [[0, 160, 0], [1]],
        [[0, 0, 160], [2]],
      ],
      glass: [
        [[0, 0, 160], 128 / 255, [0]],
        [[160, 160, 0], 1 / 255, [0]],
        [[0, 160, 160], 254 / 255, [0]],
        [[160, 0, 0], 80 / 255, [1]],
      ],
      blended: [
        Math.round(160 * (80 / 255)),
        0,
        Math.round(160 * (1 - 80 / 255)),
        255,
      ],
    });
  });

  it("aligns opaque texels on both sides of a boat plate", async () => {
    expect(
      await previewPython(`
cube = {"origin": [0, 0, 0], "size": [4, 1, 1], "uv": {
    "north": {"uv": [0, 0], "uv_size": [4, 1]},
    "south": {"uv": [4, 0], "uv_size": [-4, 1]},
}}
geo = {"description": {"texture_width": 4, "texture_height": 1},
       "bones": [{"name": "body", "cubes": [cube]}]}
texture = [[(200, 0, 0, 255)] + [(200, 0, 0, 0)] * 3]
polygons, glass = r.collect_boat([(geo, texture)], {"lamps": False, "dusk": False})
patches = []
for quad, _, _ in polygons:
    model_x = [-x for x, _, _ in quad]
    patches.append([quad[0][2], min(model_x), max(model_x)])
print(json.dumps({"patches": sorted(patches), "glass": glass}))
`),
    ).toEqual({
      patches: [
        [0, 0, 1],
        [1, 0, 1],
      ],
      glass: [],
    });
  });

  it("cuts zero-alpha boat texels before making lamp patches", async () => {
    expect(
      await previewPython(`
cube = {"origin": [0, 0, 0], "size": [3, 1, 1], "uv": {
    "north": {"uv": [0, 0], "uv_size": [3, 1]},
}}
geo = {"description": {"texture_width": 3, "texture_height": 1},
       "bones": [{"name": "headlights", "cubes": [cube]}]}
texture = [[(200, 0, 0, alpha) for alpha in (0, 80, 255)]]
polygons, glass = r.collect_boat([(geo, texture)], {"lamps": True, "dusk": True})
print(json.dumps({
    "patches": [[group, min(-x for x, _, _ in quad), max(-x for x, _, _ in quad)]
                for quad, _, group in polygons],
    "glass": glass,
}))
`),
    ).toEqual({
      patches: [
        ["lamp", 1, 2],
        ["lamp", 2, 3],
      ],
      glass: [],
    });
  });

  it("replaces the fixed headlights with uncut lit faces when the lamps turn on", async () => {
    expect(
      await previewPython(`
def headlight(identifier, z, alpha):
    cube = {"origin": [0, 0, z], "size": [1, 1, 1],
            "uv": {"north": {"uv": [0, 0], "uv_size": [1, 1]}}}
    geo = {"description": {"identifier": identifier, "texture_width": 1, "texture_height": 1},
           "bones": [{"name": "headlights", "cubes": [cube]}]}
    return geo, [[(200, 0, 0, alpha)]]

layers = [headlight("geometry.yasu_ride.sportsboat", 1, 255),
          headlight("geometry.yasu_ride.sportsboat_lit", 2, 0)]
cache = {}
views = []
for lamps in (False, True, False):
    polygons, glass = r.collect_boat(layers, {"lamps": lamps, "dusk": lamps}, face_cache=cache)
    assert not glass
    views.append([[quad[0][2], group] for quad, _, group in polygons])
print(json.dumps(views))
`),
    ).toEqual([[[1, null]], [[2, "lamp"]], [[1, null]]]);
  });

  it("uses glowing headlight patches to place the water beam", async () => {
    expect(
      await previewPython(`
images = r.render_boat(Path("packs/yasu_ride_rp"), None).images
lit = images["sportsboat-headlights.png"]
unlit = images["sportsboat-afloat.png"]
lamps = [p for quad, _, group in lit.polygons if group == "lamp" for p in quad]
assert lamps and not any(group == "lamp" for _, _, group in unlit.polygons)
beam = [quad for quad, rgb, _ in lit.see_through if rgb == r.BEAM_COLOR]
assert len(beam) == r.BEAM_LAYERS
assert beam[-1][0][2] == min(point[2] for point in lamps)
assert not any(rgb == r.BEAM_COLOR for _, rgb, _ in unlit.see_through)
print(json.dumps(True))
`),
    ).toBe(true);
  });
});

describe("render_preview.py resort cutout texels", () => {
  it("discards texels below 128 only when opted in and preserves translucent water", async () => {
    const result = await previewPython(`
face = {"uv": [0, 0], "uv_size": [1, 1]}
cube = {"origin": [0, 0, 0], "size": [1, 1, 1], "uv": {f: face for f in ("north", "south", "east", "west", "up", "down")}}
geo = {"description": {"texture_width": 1, "texture_height": 1}, "bones": [{"name": "body", "cubes": [cube]}]}
pose = {"lamps": False, "dusk": False}
camera = r.Camera([(0, 0, 0), (1, 1, 1)])
fit = r.ScreenFit(camera, 300, 24, 24)
result = []
for mapping in (False, True):
    samples = []
    for cutout, alpha in ((True, 0), (True, 64), (False, 0), (False, 64), (True, 128), (True, 255)):
        polygons, glass = r.collect_faces(geo, [[(200, 100, 50, alpha)]], pose, texture_mapping=mapping, cutout_alpha=r.CUTOUT_ALPHA if cutout else None)
        pixels = r.rasterize(polygons, [], fit, 16, 16, bloom={}, see_through=glass)
        samples.append({"empty": not any(pixels), "painted": any(pixels[3::4]), "opaque": len(polygons), "glass": len(glass)})
    result.append(samples)
print(json.dumps(result))
`);
    for (const samples of result) {
      expect(
        samples.slice(0, 3).map((s: { empty: boolean }) => s.empty),
      ).toEqual([true, true, true]);
      expect(
        samples.slice(3).map((s: { painted: boolean }) => s.painted),
      ).toEqual([true, true, true]);
      expect(samples[0].glass).toBe(0);
      expect(samples[1].glass).toBe(0);
      expect(samples[4]).toMatchObject({ opaque: 0, glass: 6 });
      expect(samples[5]).toMatchObject({ opaque: 6, glass: 0 });
    }
  });

  it("checks alpha after looking up each textured patch", async () => {
    expect(
      await previewPython(`
face = {"uv": [0, 0], "uv_size": [2, 1]}
cube = {"origin": [0, 0, 0], "size": [2, 1, 1], "uv": {f: face for f in ("north", "south", "east", "west", "up", "down")}}
geo = {"description": {"texture_width": 2, "texture_height": 1}, "bones": [{"name": "body", "cubes": [cube]}]}
polygons, glass = r.collect_faces(geo, [[(255, 0, 0, 64), (0, 255, 0, 255)]], {"lamps": False, "dusk": False}, texture_mapping=True, cutout_alpha=r.CUTOUT_ALPHA)
print(json.dumps({"colors": [rgb for _, rgb, _ in polygons], "glass": glass}))
`),
    ).toEqual({
      colors: [0.8, 0.8, 0.6, 0.6, 1, 0.5].map((k) => [0, 255 * k, 0]),
      glass: [],
    });
  });
});

describe("render_preview.py photo views", () => {
  it("centers targets, preserves vertical field of view and clips before projection", async () => {
    expect(
      await previewPython(`
import pickle
for view in r.PHOTO_VIEWS.values():
    camera = r.Camera.looking_at(view["position"], view["target"])
    fit = r.PhotoScreenFit.for_fov(camera, view["fov"])
    x, y, _ = fit([view["target"]])[0]
    assert abs(x - 1200) < 1e-9 and abs(y - 1200) < 1e-9
    assert pickle.loads(pickle.dumps(fit))([view["target"]]) == fit([view["target"]])
camera = r.Camera.looking_at((0, 0, 0), (0, 0, -1))
fit = r.PhotoScreenFit.for_fov(camera, 30)
s, c = r.sin_cos(15)
assert abs(fit([(0, s / c, -1)])[0][1]) < 1e-9
behind = [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
assert fit(behind) == []
crossing = [(-1, -1, -1), (1, -1, -1), (1, 1, 1), (-1, 1, 1)]
clipped = fit.clip(crossing)
assert len(clipped) >= 3
assert all(-r.dot(r.sub(p, camera.eye), camera.back) >= r.PHOTO_NEAR - 1e-12 for p in clipped)
assert len(fit(crossing)) == len(clipped)
assert not any(r.rasterize([(behind, (255, 0, 0), None)], [], fit, 16, 16, bloom={}))
for polygon in ([], [(0, 0, 1)], [(0, 0, 1), (1, 1, 1)]):
    r.fill(polygon, 16, 16, lambda *args: sys.exit("degenerate polygon was painted"))
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("opens the lid's front above its hinge without mutating the bind pose", async () => {
    const result = await previewPython(`
import copy
geo = ${JSON.stringify({ ...geometry, bones: [{ name: "lid", pivot: [0, PIVOT_Y, 0], cubes: [bar(PIVOT_Y, -10, 10)] }] })}
before = copy.deepcopy(geo)
posed = r.open_lid(geo, 90)
assert geo == before
polygons, _ = r.collect_faces(posed, [[(255, 255, 255, 255)]], {"lamps": False, "dusk": False})
print(json.dumps([[sum(p[i] for p in quad) / len(quad) for i in range(3)] for quad, _, _ in polygons]))
`);
    expectNear(result, [0, PIVOT_Y + 10, 0]);
  });

  it("uses the view's lid default and lets an explicit angle override it", async () => {
    expect(
      await previewPython(`
from unittest.mock import patch
geo = ${JSON.stringify({ ...geometry, bones: [{ name: "lid", pivot: [0, PIVOT_Y, 0], cubes: [bar(PIVOT_Y, -10, 10)] }] })}
with patch.object(r, "RESORT_GEAR", [{"name": "toilet", "geometry": "test", "textured": True, "cutout": True}]):
    with patch.object(Path, "read_text", return_value=json.dumps({"minecraft:geometry": [geo], "animations": {"animation.yasu_ride.toilet.rest": {"bones": {"swirl": {"scale": [0,0,0]}, "rim_jets": {"scale": [0,0,0]}}}}})), patch.object(r, "read_png", return_value=[[(255, 255, 255, 255)]]):
        opened = r.render_photo_view(Path("unused"), "lidOpen")
        closed = r.render_photo_view(Path("unused"), "lidOpen", lid=0)
        assert max(p[1] for q, _, _ in opened.polygons for p in q) > 19
        assert max(p[1] for q, _, _ in closed.polygons for p in q) == 10.5
        assert opened.width == opened.height == 800
        assert opened.layers == [] and opened.background is None and opened.bloom == {}
        geo["bones"][0]["name"] = "body"
    with patch.object(Path, "read_text", return_value=json.dumps({"minecraft:geometry": [geo], "animations": {"animation.yasu_ride.toilet.rest": {"bones": {"swirl": {"scale": [0,0,0]}, "rim_jets": {"scale": [0,0,0]}}}}})):
        try:
            r.render_photo_view(Path("unused"), "lidOpen")
        except ValueError as e:
            assert "bone named 'lid'" in str(e)
        else:
            raise AssertionError("missing lid was accepted")
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("rejects a missing photo-view piece independently of the shipped catalog", async () => {
    expect(
      await previewPython(`
from unittest.mock import patch
with patch.object(r, "RESORT_GEAR", []):
    for view, piece in (("topFront", "toilet"), ("sinkTap", "washstand")):
        try:
            r.render_photo_view(Path("unused"), view)
        except ValueError as e:
            assert piece in str(e) and "tools/resort_gear.json" in str(e)
        else:
            raise AssertionError("missing piece accepted")
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it.each([
    [
      ["--view", "unknown", "--out", "/tmp/views"],
      /valid names: topFront.*sinkWood/,
    ],
    [
      ["--view", "topFront", "--lid", "92", "--out", "/tmp/views"],
      /--lid must be between 0 and 91/,
    ],
    [["--lid", "0", "output"], /--lid requires a named --view/],
    [
      ["--view", "topFront", "--check", "--out", "/tmp/views"],
      /cannot be combined with --check/,
    ],
    [
      ["output", "--view", "topFront", "--out", "/tmp/views"],
      /no positional output_dir/,
    ],
    [["--view", "topFront"], /requires --out/],
    [["output", "--out", "/tmp/views"], /does not allow --out/],
    [
      ["--view", "-1", "0.65", "-1", "--out", "/tmp/views"],
      /requires --beach-chair-form/,
    ],
  ])("rejects invalid photo CLI arguments %j", (args, message) => {
    expect(() =>
      execFileSync(
        "python3",
        [
          "-I",
          "-c",
          "import sys; sys.path.insert(0, 'tools'); import render_preview as r; r.RESORT_GEAR = []; sys.argv = ['tools/render_preview.py', 'packs/yasu_ride_rp', *sys.argv[1:]]; r.main()",
          ...args,
        ],
        { encoding: "utf8", stdio: "pipe" },
      ),
    ).toThrow(message);
  });
});

// An opaque face as [rgb, bloom group or null].
type LitFace = [number[], string | null];

describe("render_preview.py lit bones", () => {
  it("lights each bone named in lit in its own color only while the lamps are on", async () => {
    const result: {
      on: LitFace[];
      off: LitFace[];
      default: LitFace[];
      lamp: number[];
    } = await previewPython(`
face = {"uv": [0, 0], "uv_size": [1, 1]}
cube = {"origin": [0, 0, 0], "size": [1, 1, 1], "uv": {f: face for f in ("north", "south", "east", "west", "up", "down")}}
geo = {"description": {"texture_width": 1, "texture_height": 1}, "bones": [{"name": name, "cubes": [cube]} for name in ("body", "headlights", "beacon")]}
texture = [[(255, 255, 255, 255)]]
lit = {"headlights": (1, 2, 3), "beacon": (4, 5, 6)}
def faces(lamps, default=False):
    args = () if default else (lit,)
    polygons, _ = r.collect_faces(geo, texture, {"lamps": lamps, "dusk": False}, *args)
    return [[rgb, group] for _, rgb, group in polygons]
print(json.dumps({"on": faces(True), "off": faces(False), "default": faces(True, True), "lamp": r.LAMP_LIT}))
`);
    const lampFaces = (faces: LitFace[], rgb: number[]) =>
      faces.filter(
        ([color, group]) =>
          group === "lamp" && JSON.stringify(color) === JSON.stringify(rgb),
      );
    const groups = (faces: LitFace[]) => faces.map(([, group]) => group);
    expect(lampFaces(result.on, [1, 2, 3])).toHaveLength(6);
    expect(lampFaces(result.on, [4, 5, 6])).toHaveLength(6);
    expect(groups(result.on).filter((group) => group === null)).toHaveLength(6);
    expect(groups(result.off)).toEqual(Array(18).fill(null));
    expect(lampFaces(result.default, result.lamp)).toHaveLength(6);
    expect(groups(result.default)).toEqual([
      ...Array(6).fill(null),
      ...Array(6).fill("lamp"),
      ...Array(6).fill(null),
    ]);
  });
});

describe("render_preview.py SUV lit and cutout bones", () => {
  let result: {
    on: LitFace[][];
    off: LitFace[];
    opaqueBase: LitFace[];
    litColor: number[];
  };
  beforeAll(async () => {
    result = await previewPython(`
face = {"uv": [0, 0], "uv_size": [2, 1]}
uv = {f: face for f in ("north", "south", "east", "west", "up", "down")}
geo = {"description": {"texture_width": 2, "texture_height": 1}, "bones": [
    {"name": name, "cubes": [{"origin": [i * 2, 0, 0], "size": [1, 1, 1], "uv": uv}]}
    for i, name in enumerate(("lens", "cutout", "body"))]}
texture = [[(200, 100, 50, 0), (10, 20, 30, 255)]]
lit = [[(250, 10, 10, 0), (10, 20, 30, 255)]]
pose = {"lamps": True, "dusk": False, "hover": False, "submarine": False}
def faces(bone, base=texture, lamps=True):
    polygons = r.collect({**geo, "bones": [bone]}, base, {}, {**pose, "lamps": lamps}, lit,
                         lit_bones={"lens": "texel"}, cutout_bones=frozenset({"cutout"}))
    return [[rgb, group] for _, rgb, group in polygons]
print(json.dumps({"on": [faces(bone) for bone in geo["bones"]],
                  "off": faces(geo["bones"][0], lamps=False),
                  "opaqueBase": faces(geo["bones"][0], [[(200, 100, 50, 255), (10, 20, 30, 255)]]),
                  "litColor": [c + (255 - c) * r.LIT_GAIN for c in (250, 10, 10)]}))
`);
  });
  // Mirroring reverses winding, so the down/up normals receive up/down shading.
  const shades = [0.8, 0.8, 0.6, 0.6, 1, 0.5];
  const shaded = (color: number[]): LitFace[] =>
    shades.map((shade) => [color.map((c) => c * shade), null]);

  it("lights only the lit texture's alpha-0 texels in their own brightened color", () => {
    const expected = shaded([10, 20, 30]).flatMap((face) => [
      [result.litColor, "lamp"],
      face,
    ]);
    expect(result.on[0]).toEqual(expected);
    expect(result.opaqueBase).toEqual(expected);
  });

  it("skips transparent texels only on cutout bones", () => {
    expect(result.on[1]).toEqual(shaded([10, 20, 30]));
    expect(result.on[2]).toEqual(
      shades.flatMap((shade) => [
        [[200, 100, 50].map((c) => c * shade), null],
        [[10, 20, 30].map((c) => c * shade), null],
      ]),
    );
  });

  it("shades every texel normally when the lamps are off", () => {
    expect(result.off).toEqual(result.on[2]);
  });
});

describe("bulldozer previews (ADR 0136)", () => {
  it("draws only the first grouser phase and no propeller", async () => {
    const result = await previewPython(`
geo = json.loads(Path("packs/yasu_ride_rp/models/entity/yasu_ride/bulldozer.geo.json").read_text())["minecraft:geometry"][0]
print(json.dumps({"all": [b["name"] for b in geo["bones"]], "kept": [b["name"] for b in r.bulldozer_bones(geo["bones"])]}))
`);
    const hidden = [
      "track_r_1",
      "track_r_2",
      "track_l_1",
      "track_l_2",
      "propeller",
      "blade_wide",
    ];
    expect(result.kept).toEqual(
      result.all.filter((name: string) => !hidden.includes(name)),
    );
    expect(result.kept).toContain("blade");
    expect(result.kept).toContain("track_r_0");
    expect(result.kept).toContain("track_l_0");
  });
  it("lifts the lit bulldozer off the ground and leaves the ground views unlit", async () => {
    expect(
      await previewPython(`
assert r.BULLDOZER_FLIGHT_LIFT == ${BULLDOZER_SPEC.takeoffTicks * BULLDOZER_SPEC.takeoffClimb * 16}
images = r.render_bulldozer(Path("packs/yasu_ride_rp"), None).images
assert list(images) == list(r.BULLDOZER_POSES)
def lowest(job):
    return min(p[1] for q, _, _ in job.polygons for p in q)
ground = images["bulldozer-front-left.png"]
for name, job in images.items():
    groups = {group for _, _, group in job.polygons}
    if name != "bulldozer-flying-headlights.png":
        assert groups == {None} and not job.layers
        continue
    assert groups == {None, "lamp"}
    assert abs(lowest(job) - lowest(ground) - r.BULLDOZER_FLIGHT_LIFT) < 1e-9
    assert job.layers[0][0][0][1] == lowest(ground)
    assert job.layers[0][1] == r.FLIGHT_SHADOW_ALPHA
    assert {color for _, _, color in job.layers} == {(0, 0, 0), r.BEAM_COLOR}
print(json.dumps(True))
`),
    ).toBe(true);
  }, 60_000);
  it("draws alpha-0 lens swatches opaque and keeps the glass see-through", async () => {
    expect(
      await previewPython(
        "print(json.dumps(r.opaque_lenses([[(1,2,3,0),(4,5,6,96),(7,8,9,255)]])))",
      ),
    ).toEqual([
      [
        [1, 2, 3, 255],
        [4, 5, 6, 96],
        [7, 8, 9, 255],
      ],
    ]);
  });
  it("renders four previews from the camper's angles in the vehicle frame", async () => {
    const result = await previewPython(
      "print(json.dumps({'names': list(r.BULLDOZER_POSES), 'views': [p['view'] for p in r.BULLDOZER_POSES.values()], 'camper': [p['view'] for p in r.CAMPER_POSES.values()], 'size': r.image_size('bulldozer-side.png')}))",
    );
    expect(result.names).toEqual([
      "bulldozer-front-left.png",
      "bulldozer-flying-headlights.png",
      "bulldozer-side.png",
      "bulldozer-rear.png",
    ]);
    expect(result.views).toEqual(result.camper);
    expect(result.size).toEqual([800, 600]);
  });
});

describe("scooter previews (ADR 0251)", () => {
  it("renders the flying headlights from the camper's front angle plus four ground previews", async () => {
    const result = await previewPython(
      "print(json.dumps({'names': list(r.SCOOTER_POSES), 'views': [p['view'] for p in r.SCOOTER_POSES.values()], 'bulldozer': [p['view'] for p in r.BULLDOZER_POSES.values()], 'size': r.image_size('scooter-side.png')}))",
    );
    expect(result.names).toEqual([
      "scooter-front-left.png",
      "scooter-flying-headlights.png",
      "scooter-side.png",
      "scooter-rear.png",
      "scooter-floor.png",
    ]);
    expect(result.views.slice(0, 4)).toEqual(result.bulldozer);
    expect(result.views.slice(4)).toEqual([[-1.0, 1.8, -0.5]]);
    expect(result.size).toEqual([800, 600]);
  });
  it("frames a model-space box independently of bone bounds without removing geometry", async () => {
    expect(
      await previewPython(`
face = {'uv': [0, 0], 'uv_size': [1, 1]}
cube = {'origin': [-10, -10, -10], 'size': [20, 20, 20], 'uv': {f: face for f in ('north','south','east','west','up','down')}}
geo = {'description': {'texture_width': 1, 'texture_height': 1}, 'bones': [{'name': 'body', 'cubes': [cube]}]}
texture = [[(255, 255, 255, 255)]]
pose = {'lamps': False, 'dusk': False, 'view': (-1, 0.65, -1), 'screen_up': None}
for cache in (False, True):
    baseline = r.render_poses(geo, texture, {'full': pose}, cache_faces=cache)['full']
    for pad in (1, 1.5):
        framed = {**pose, 'frame_box': ((2, 3, -6), (4, 7, -2)), 'frame_pad': pad}
        job = r.render_poses(geo, texture, {'detail': framed}, cache_faces=cache)['detail']
        assert job.polygons == baseline.polygons
        assert job.to_screen.camera.target == (-3, 5, -4)
        corners = [(x, y, z) for x in (-3-pad, -3+pad) for y in (5-2*pad, 5+2*pad) for z in (-4-2*pad, -4+2*pad)]
        expected = r.fit(r.Camera(corners, pose['view']), [corners])
        for a, b in zip(job.to_screen(corners), expected(corners)):
            assert all(abs(x-y) < 1e-8 for x, y in zip(a, b))
print(json.dumps(True))
`),
    ).toBe(true);
  });
  it("raises the stand, folds the wheels and frames flight with rounded pools instead of the beam", async () => {
    expect(
      await previewPython(`
from unittest.mock import patch
rp = Path("packs/yasu_ride_rp")
# This checks pose geometry and framing, not atlas detail; full-density previews
# are covered by model:check. Keep the real model and lit lens texels at a cheaper density.
poses = {name: {**pose, "cells_per_unit": 1} for name, pose in r.SCOOTER_POSES.items()}
assert r.SCOOTER_FLIGHT_LIFT == ${SCOOTER_SPEC.takeoffTicks * SCOOTER_SPEC.takeoffClimb * 16}
animations = json.loads((rp / r.SCOOTER_ANIMATIONS).read_text())["animations"]
stand_rotation = animations["animation.yasu_ride.scooter.stand_up"]["bones"]["stand"]["rotation"]
original_collect = r.collect_faces
stand_poses = []
def capture(geo, *args, **kwargs):
    stand = next(b for b in geo["bones"] if b["name"] == "stand")
    stand_poses.append((kwargs.get("flight") is not None, stand.get("rotation", [0, 0, 0])))
    return original_collect(geo, *args, **kwargs)
with patch.multiple(r, SCOOTER_POSES=poses, collect_faces=capture):
    result = r.render_scooter(rp, None)
assert any(flying for flying, _ in stand_poses)
assert any(not flying for flying, _ in stand_poses)
assert all(rotation == (stand_rotation if flying else [0, 0, 0]) for flying, rotation in stand_poses)
assert "scooter-flying-headlights.png" in result.images
for name, job in result.images.items():
    discs = [q for q, _, group in job.polygons if group == "disc"]
    if name == "scooter-flying-headlights.png":
        assert discs
        points = [p for q in discs for p in q]
        assert max(p[1] for p in points) - min(p[1] for p in points) < 1
        assert max(p[0] for p in points) - min(p[0] for p in points) > 5
        assert min(p[1] for q in discs for p in q) > 16
        assert job.layers[0][1] == r.FLIGHT_SHADOW_ALPHA
        pools = [(q, alpha) for q, alpha, color in job.layers if color == r.ROUND_POOL_COLOR]
        assert len(pools) == 2 * r.ROUND_POOL_LAYERS
        for start in range(0, len(pools), r.ROUND_POOL_LAYERS):
            stack = pools[start:start + r.ROUND_POOL_LAYERS]
            assert sum(alpha for _, alpha in stack) < 1
            assert all(a > b for (_, a), (_, b) in zip(stack, stack[1:]))
            ring = stack[-1][0]
            assert len(ring) == r.ROUND_POOL_SEGMENTS
            cx = sum(p[0] for p in ring) / len(ring)
            cz = sum(p[2] for p in ring) / len(ring)
            radii = [((p[0] - cx)**2 + (p[2] - cz)**2)**0.5 for p in ring]
            assert max(radii) - min(radii) < 1e-6
            assert 4 < max(radii) < 8
        framing = [q for q, _, color in job.layers if color != r.BEAM_COLOR]
        expected = r.fit(job.to_screen.camera, [q for q, _, _ in job.polygons] + framing)
        assert job.to_screen == expected
        with_beam = r.fit(job.to_screen.camera, [q for q, _, _ in job.polygons + job.layers])
        assert job.to_screen.scale > with_beam.scale * 1.2
        lamps = [q for q, _, group in job.polygons if group == "lamp"]
        assert any(all(p[2] < 0 for p in q) for q in lamps)
        assert any(all(p[2] > 0 for p in q) for q in lamps)
    else:
        assert not discs
        assert not job.layers
        if 'frame_box' in poses[name]:
            pose = poses[name]
            assert not pose['lamps'] and not pose['dusk']
            assert pose['merge_texels'] and pose['brightness'] == r.MAIN_BRIGHTNESS
            assert not any(group == 'lamp' for _, _, group in job.polygons)
print(json.dumps(True))
`),
    ).toBe(true);
  }, 120_000);
});

describe("camper flying preview", () => {
  it("folds the wheels, lights the discs and lamps, and leaves the ground views unlit", async () => {
    expect(
      await previewPython(`
from unittest.mock import patch
# This checks pose geometry, not atlas detail; model:check covers the full-density previews.
poses = {name: {**pose, "cells_per_unit": 1} for name, pose in r.CAMPER_POSES.items()}
assert r.CAMPER_FLIGHT_LIFT == ${CAMPER_SPEC.takeoffTicks * CAMPER_SPEC.takeoffClimb * 16}
with patch.object(r, "CAMPER_POSES", poses):
    images = r.render_camper(Path("packs/yasu_ride_rp"), None).images
assert list(images) == list(r.CAMPER_POSES)
for name, job in images.items():
    groups = {group for _, _, group in job.polygons}
    if name != "camper-flying-headlights.png":
        assert groups == {None} and not job.layers
        continue
    assert groups == {None, "disc", "lamp"}
    ground_y = job.layers[0][0][0][1]
    discs = [p for q, _, group in job.polygons if group == "disc" for p in q]
    # Flat discs under folded wheels, above the ground.
    assert max(p[1] for p in discs) - min(p[1] for p in discs) < 2
    assert min(p[1] for p in discs) > ground_y + 16
    assert job.layers[0][1] == r.FLIGHT_SHADOW_ALPHA
    assert sum(color == r.ROUND_POOL_COLOR for _, _, color in job.layers) == 4 * r.ROUND_POOL_LAYERS
    framing = [q for q, _, color in job.layers if color != r.BEAM_COLOR]
    assert job.to_screen == r.fit(job.to_screen.camera, [q for q, _, _ in job.polygons] + framing)
print(json.dumps(True))
`),
    ).toBe(true);
  }, 120_000);
});

describe("render_preview.py textured faces", () => {
  it("cuts holes only on bones assigned the camper cutout material", async () => {
    expect(
      await previewPython(`
from unittest.mock import patch
cube = dict(origin=[0,0,0], size=[2,1,.1], uv={"north": dict(uv=[0,0],uv_size=[2,1])})
bone = dict(name="panel", pivot=[0,0,0], cubes=[cube])
model = dict(description=dict(texture_width=2,texture_height=1),bones=[bone])
controller = {"materials":[{"*":"Material.default"},{"panel":"Material.cutout"}]}
files = {r.CAMPER_GEOMETRY: {"minecraft:geometry":[model]},
         "render_controllers/yasu_ride/camper.rc.json": {
             "render_controllers":{"controller.render.yasu_ride.camper":controller}}}
texture = [[(255,0,0,0),(0,255,0,255)]]
pose = dict(lamps=False,dusk=False,view=(0,0,-1),screen_up=None,frame_box=((0,0,0),(2,1,.1)))
with patch.object(Path,"read_text",lambda path: json.dumps(files[str(path)])), patch.object(r,"read_png",return_value=texture):
    geo, texture = r.load_camper_scene(Path("."))
def sample(name):
    geo["bones"][0]["name"] = name
    job = r.render_camper_poses(geo,texture,{"test":pose})["test"]
    pixels = r.rasterize_job(job)
    def alpha(x):
        u,v,_ = job.to_screen([(-x,.5,0)])[0]
        return pixels[4*(int(v/r.SUPERSAMPLE)*job.width+int(u/r.SUPERSAMPLE))+3]
    return [alpha(.5),alpha(1.5)]
with patch.multiple(r, WIDTH=64, HEIGHT=32):
    print(json.dumps([sample("panel"),sample("body")]))
`),
    ).toEqual([
      [0, 255],
      [255, 255],
    ]);
  });

  it("fits cached camper views from opaque face corners with identical framing", async () => {
    const result = await previewPython(`
from unittest.mock import patch
texture = [[(c,c,c,255)] * 16 for c in [10]*8+[20]*8]
face = {'uv':[16,0], 'uv_size':[-16,16]}
cube = {'origin':[0,0,0], 'size':[2,3,4], 'pivot':[1,2,3], 'rotation':[23,17,9], 'uv':{f:face for f in ('north','south','east','west','up','down')}}
geo = {'description':{'texture_width':16,'texture_height':16},'bones':[{'name':'body','pivot':[0,0,0],'cubes':[cube]}]}
baseline = r.render_poses(geo,texture,r.CAMPER_POSES,texture_mapping=True)
counts=[]
original=r.Camera
class MeasuredCamera(original):
    def __init__(self,points,*args):
        counts.append(len(points))
        super().__init__(points,*args)
with patch.object(r, "Camera", MeasuredCamera):
    cached=r.render_poses(geo,texture,r.CAMPER_POSES,texture_mapping=True,cache_faces=True)
    def framing(job):
        fit=job.to_screen
        return [fit.scale,fit.off_x,fit.off_y,fit.camera.eye,fit.camera.target]
    opaque_count=max(counts)
    opaque_equal=all(framing(baseline[n])==framing(cached[n]) and baseline[n].polygons==cached[n].polygons for n in cached)
    texture[:8]=[[(10,10,10,0)]*16 for _ in range(8)]
    transparent_baseline=r.render_poses(geo,texture,r.CAMPER_POSES,texture_mapping=True)
    transparent_cached=r.render_poses(geo,texture,r.CAMPER_POSES,texture_mapping=True,cache_faces=True)
    transparent_equal=all(framing(transparent_baseline[n])==framing(transparent_cached[n]) and transparent_baseline[n].see_through==transparent_cached[n].see_through and transparent_baseline[n].polygons==transparent_cached[n].polygons for n in transparent_cached)
print(json.dumps([opaque_count,opaque_equal and transparent_equal]))
`);
    expect(result[0]).toBeLessThanOrEqual(96);
    expect(result[1]).toBe(true);
  });

  it("reuses camper texture patches without changing any pose's faces or shading", async () => {
    const result = await previewPython(`
texture = [[(c,c,c,255)] * 4 for c in [10,10,20,20]]
face = {'uv':[0,0], 'uv_size':[-4,4]}
cube = {'origin':[0,0,0], 'size':[2,3,4], 'pivot':[1,2,3], 'rotation':[23,17,9], 'uv':{f:face for f in ('north','south','east','west','up','down')}}
geo = {'description':{'texture_width':4,'texture_height':4},'bones':[{'name':'body','pivot':[0,0,0],'cubes':[cube]}]}
cache = {}
print(json.dumps([r.collect_faces(geo,texture,pose,texture_mapping=True)==r.collect_faces(geo,texture,pose,texture_mapping=True,face_cache=cache) for pose in r.CAMPER_POSES.values()]))
`);
    expect(result).toEqual([true, true, true, true]);
  });

  it("keeps repeated texel bands compact in every camper preview", async () => {
    const result = await previewPython(`
texture = [[(c,c,c,255)] * 16 for c in [10]*8+[20]*8]
face = {'uv':[0,0], 'uv_size':[16,16]}
cube = {'origin':[0,0,0], 'size':[1,1,1], 'uv':{f:face for f in ('north','south','east','west','up','down')}}
geo = {'description':{'texture_width':16,'texture_height':16},'bones':[{'name':'body','pivot':[0,0,0],'cubes':[cube]}]}
print(json.dumps([len(r.collect_faces(geo,texture,pose,texture_mapping=True)[0]) for pose in r.CAMPER_POSES.values()]))
`);
    expect(result).toEqual([12, 12, 12, 12]);
  });

  it("preserves patches below the density cap and samples capped cells at their UV centers", async () => {
    const result = await previewPython(`
texture = [[(x,y,(x*17+y*31)%256,255) for x in range(32)] for y in range(32)]
quad = dict(r.cube_faces({"origin": [0,0,0], "size": [1,0.5,0.25]}))["east"]
results = []
for merge in (False, True):
    for mirrored in (False, True):
        face = {"uv": [32 if mirrored else 0,0], "uv_size": [-32 if mirrored else 32,32]}
        patches = list(r.textured_face(texture, face, quad, "east", 32, 32, merge=merge, cells_per_unit=8))
        centers = [[color[0],color[1]] for _,color in patches]
        coverage = [[min(p[2] for p in q),max(p[2] for p in q),min(p[1] for p in q),max(p[1] for p in q)] for q,_ in patches]
        small_uv = {"uv": [2.5,3.25], "uv_size": [-1.5 if mirrored else 1.5,2.5]}
        baseline = list(r.textured_face(texture, small_uv, quad, "east", 32, 32, merge=merge))
        unchanged = baseline == list(r.textured_face(texture, small_uv, quad, "east", 32, 32, merge=merge, cells_per_unit=16))
        results.append({"count":len(patches),"centers":centers,"coverage":coverage,"unchanged":unchanged})
print(json.dumps(results))
`);
    for (const [index, entry] of result.entries()) {
      expect(entry.count).toBe(8);
      expect(entry.unchanged).toBe(true);
      const xs = index % 2 === 0 ? [8, 24] : [24, 8];
      expect(entry.centers).toEqual(
        xs.flatMap((x) => [4, 12, 20, 28].map((y) => [x, y])),
      );
      expect(entry.coverage).toEqual(
        [0, 0.125].flatMap((z) =>
          [0.375, 0.25, 0.125, 0].map((y) => [z, z + 0.125, y, y + 0.125]),
        ),
      );
    }
  });

  it("bounds dense face sampling and ignores rotation noise at integer cell counts", async () => {
    const result = await previewPython(`
texture = [[(x, y, 0, 255) for x in range(16)] for y in range(16)]
face = {"uv": [0, 0], "uv_size": [16, 16]}
counts = []
for degrees in (0, 30, 60, 90):
    quad = dict(r.cube_faces({"origin": [0,0,0], "size": [1,1,1], "rotation": [degrees,0,0], "pivot": [0,0,0]}))["east"]
    counts.append(len(list(r.textured_face(texture, face, quad, "east", 16, 16, cells_per_unit=2))))
print(json.dumps(counts))
`);
    expect(result).toEqual([4, 4, 4, 4]);
  });

  it("merges adjacent equal texels into rectangles without changing their UV coverage", async () => {
    const result = await previewPython(`
quad = dict(r.cube_faces({"origin": [0, 0, 0], "size": [4, 1, 4]}))["east"]
texture = [[(v, v, v, 255)] * 4 for v in (10, 10, 20, 20)]
patches = list(r.textured_face(texture, {"uv": [0, 0], "uv_size": [4, 4]}, quad, "east", 4, 4, merge=True))
print(json.dumps([[min(p[1] for p in q), max(p[1] for p in q), min(p[2] for p in q), max(p[2] for p in q), color[0]] for q, color in patches]))
`);
    expect(result).toEqual([
      [0.5, 1, 0, 4, 10],
      [0, 0.5, 0, 4, 20],
    ]);
  });

  it("maps fractional UV rows to matching strips and preserves uniform faces", async () => {
    const result = await previewPython(`
cube = {"origin": [0, 0, 0], "size": [1, 1, 1]}
quad = dict(r.cube_faces(cube))["east"]
face = {"uv": [0, 0.5], "uv_size": [1, 2]}
texture = [[(v, v, v, 255)] for v in (10, 20, 30)]
patches = list(r.textured_face(texture, face, quad, "east", 1, 3))
uniform = list(r.textured_face([[(10,10,10,255)]] * 3, face, quad, "east", 1, 3))
print(json.dumps({"strips": [[min(p[1] for p in q), max(p[1] for p in q), color[0]] for q, color in patches], "uniform": uniform == [(quad, (10,10,10,255))]}))
`);
    expect(result.strips).toEqual([
      [0.75, 1, 10],
      [0.25, 0.75, 20],
      [0, 0.25, 30],
    ]);
    expect(result.uniform).toBe(true);
  });
});

it("maps up and down UVs along x with the same z direction", async () => {
  const result = await previewPython(`
cube = {"origin": [0, 0, 0], "size": [30, 1, 12]}
texture = [[(10,0,0,255), (20,0,0,255)], [(30,0,0,255), (40,0,0,255)]]
result = {}
for name in ('up', 'down'):
    patches = r.textured_face(texture, {"uv": [0,0], "uv_size": [2,2]}, dict(r.cube_faces(cube))[name], name, 2, 2)
    result[name] = [[sum(p[0] for p in quad)/4, sum(p[2] for p in quad)/4, color[0]] for quad, color in patches]
print(json.dumps(result))
`);
  const expected = [
    [7.5, 9, 10],
    [7.5, 3, 30],
    [22.5, 9, 20],
    [22.5, 3, 40],
  ];
  expect(result.up).toEqual(expected);
  expect(result.down).toEqual(expected);
});

it("applies the Beach Chair table animation relative to its bind pose without mutating it", async () => {
  expect(
    await previewPython(`
g = json.loads(Path('packs/yasu_ride_rp/models/entity/yasu_ride/beach_chair.geo.json').read_text())['minecraft:geometry'][0]
a = json.loads(Path('packs/yasu_ride_rp/animations/yasu_ride/beach_chair.anim.json').read_text())['animations']['animation.yasu_ride.beach_chair.table']
p = r.static_pose(g, a)
print(json.dumps([[b.get('rotation', [0,0,0]) for b in p['bones'] if b['name']=='backrest'][0], [b['rotation'] for b in g['bones'] if b['name']=='backrest'][0]]))
`),
  ).toEqual([
    [0, 0, 0],
    [37, 0, 0],
  ]);
});

describe("camping gear tiles and review views", () => {
  it("cuts non-glass tile patches and retains translucent glass patches", async () => {
    expect(
      await previewPython(`
face = {"uv": [16, 0], "uv_size": [2, 1]}
cube = {"origin": [0, 0, 0], "size": [2, 1, 1], "uv": {f: face for f in ("north", "south", "east", "west", "up", "down")}}
geo = {"description": {"texture_width": 32, "texture_height": 32}, "bones": [{"name": "body", "cubes": [cube]}]}
texture = [[(0, 0, 255, 255)] * 32 for _ in range(32)]
texture[0][16:18] = [(255, 0, 0, 0), (0, 255, 0, 255)]
assert r.gear_tiled(geo, texture)
opaque, glass = r.collect_gear(geo, texture, {"glass": False})
assert len(opaque) == 6 and not glass
assert [rgb for _, rgb, _ in opaque] == [(0, 255 * k, 0) for k in (0.8, 0.8, 0.6, 0.6, 1, 0.5)]
texture[0][16] = (255, 0, 0, 110)
opaque, glass = r.collect_gear(geo, texture, {"glass": True})
assert len(opaque) == len(glass) == 6
assert all(alpha == 110 / 255 for _, _, alpha in glass)
assert all(rgb[0] > 0 and rgb[1:] == (0, 0) for _, rgb, _ in glass)
print(json.dumps(True))
`),
    ).toBe(true);
  });

  it("detects tiles in every ported gear model", async () => {
    expect(
      await previewPython(`
from tool_loader import load_tool
cells = load_tool('gear_atlas').GEAR_TILES
rp = Path('packs/yasu_ride_rp')
texture = r.read_png(rp / r.GEAR_TEXTURE)
for item in json.loads(r.GEAR_SPEC.read_text()):
    geo = json.loads((rp / r.GEAR_GEOMETRY.format(item['id'])).read_text())['minecraft:geometry'][0]
    assert r.gear_tiled(geo, texture) == (item['id'] in cells), item['id']
print(json.dumps(True))
`),
    ).toBe(true);
  });

  const gearOutput = ["--out", "/tmp/unused-gear-1595"];
  it.each([
    { args: ["--gear", "unknown", ...gearOutput] },
    { args: ["--gear", "sugar_pot", "--view", "unknown", ...gearOutput] },
    { args: ["--gear", "sugar_pot"] },
    { args: ["--gear", "sugar_pot", ...gearOutput, "--check"] },
    {
      args: [
        "--gear",
        "sugar_pot",
        ...gearOutput,
        "--icons",
        "packs/yasu_ride_rp",
      ],
    },
    {
      args: [
        "--gear",
        "sugar_pot",
        ...gearOutput,
        "--beach-chair-form",
        "chair",
      ],
    },
    { args: ["--gear", "sugar_pot", ...gearOutput, "--lid", "45"] },
  ])("rejects invalid gear review arguments $args", ({ args }) => {
    expect(() =>
      execFileSync(
        "python3",
        ["-I", "tools/render_preview.py", "packs/yasu_ride_rp", ...args],
        { stdio: "pipe" },
      ),
    ).toThrow();
  });
});

const deferredTexturesScript = `
from copy import deepcopy
import pickle
from unittest.mock import patch
with patch.multiple(r, WIDTH=32, HEIGHT=32, SUPERSAMPLE=2):
    for alpha in (255,110):
        for reversed_uv in (False,True):
            for lamps in (False,True):
                texture = [[(x*30,y*30,80,alpha if x%2 else 255) for x in range(8)] for y in range(8)]
                face = {'uv':[8,8], 'uv_size':[-8,-8]} if reversed_uv else {'uv':[0,0], 'uv_size':[8,8]}
                uv = {f:deepcopy(face) for f in ('north','south','east','west','up','down')}
                cube = {'origin':[-2,-2,-2],'size':[4,4,4],'uv':uv}
                geo = {'description':{'texture_width':8,'texture_height':8}, 'bones':[{'name':'body','pivot':[0,0,0], 'cubes':[
                    cube, deepcopy(cube), {'origin':[-1,-1,-1],'size':[2,2,2],'uv':uv},
                ]}, {'name':'headlights','pivot':[0,0,0], 'cubes':[{'origin':[3,0,0],'size':[1,1,1],'uv':uv}]}]}
                poses = {'test':{'lamps':lamps,'dusk':lamps,'view':(-1,.65,-1),'screen_up':None}}
                a = r.render_poses(geo,texture,poses,texture_mapping=True)['test']
                b = r.render_poses(geo,texture,poses,texture_mapping=True,defer_textures=True)['test']
                assert r.rasterize_job(a) == r.rasterize_job(b), (alpha,reversed_uv,lamps)
                assert r.rasterize_job(pickle.loads(pickle.dumps(b))) == r.rasterize_job(b)
                if alpha == 255: assert len(b.polygons) < len(a.polygons)
assert not r.opaque_region([[(0,0,0,110)]], {'uv':[0,0], 'uv_size':[0,0]},1,1)
print(json.dumps(True))
`;

it("defers opaque texture patches without changing perspective, ties, glass or lighting", async () => {
  expect(await previewPython(deferredTexturesScript)).toBe(true);
});

it("restores default module settings after rendering with a patched raster size", async () => {
  await previewPython(deferredTexturesScript);
  expect(
    await previewPython(
      "print(json.dumps([r.WIDTH, r.HEIGHT, r.SUPERSAMPLE]))",
    ),
  ).toEqual([800, 600, 3]);
});

describe("--timing (phase durations on stderr)", () => {
  it("keeps five key=value fields in order that parse back within 0.005", async () => {
    const seconds = fc.double({ min: 0, max: 100000, noNaN: true });
    const count = fc.integer({ min: 1, max: 256 });
    const cases = await fc.sample(
      fc.array(fc.tuple(seconds, seconds, seconds, count, count), {
        minLength: 1,
        maxLength: 25,
      }),
      { numRuns: 20 },
    );
    const results: string[][] = await previewPython(
      `print(json.dumps([[r.format_timing(*row) for row in rows] for rows in json.loads(input())]))`,
      cases,
    );
    expect(results).toHaveLength(cases.length);
    cases.forEach((rows, index) => {
      const lines = results[index] ?? [];
      expect(lines, `case ${index}: ${JSON.stringify(rows)}`).toHaveLength(
        rows.length,
      );
      lines.forEach((line, i) => {
        const message = `case ${index}, row ${i}: ${JSON.stringify(rows[i])}`;
        const [prefix, ...fields] = line.split(" ");
        expect(prefix, message).toBe("PHASE_TIMING");
        expect(
          fields.map((f) => f.split("=")[0]),
          message,
        ).toEqual([
          "raster_jobs",
          "rasterize_all",
          "total",
          "cpu_count",
          "jobs",
        ]);
        for (const field of fields.slice(0, 3)) {
          expect(field, message).toMatch(/^[a-z_]+=\d+\.\d{2}$/);
        }
        for (const field of fields.slice(3)) {
          expect(field, message).toMatch(/^[a-z_]+=\d+$/);
        }
        const values = fields.map((f) => Number(f.split("=")[1]));
        rows[i]?.forEach((v, k) => {
          expect(
            Math.abs((values[k] ?? Number.NaN) - v),
            message,
          ).toBeLessThanOrEqual(0.005);
        });
      });
    });
  });

  it("rejects --timing together with --gear", () => {
    const result = spawnSync(
      "python3",
      [
        "-I",
        "tools/render_preview.py",
        "x",
        "--gear",
        "x",
        "--out",
        "y",
        "--timing",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("--timing");
  });
});

describe("gear scene build", () => {
  // The process pool timed out after 120 s inside the worker and needs a fresh interpreter.
  it("builds the same jobs in parallel as serially", () => {
    const script = [
      "import sys",
      "sys.path.insert(0, 'tools')",
      "from pathlib import Path",
      "import render_preview as r",
      "rp = Path('packs/yasu_ride_rp')",
      "models = [m for m in r.small_models(rp) if m[0] in ('sugar_pot', 'mug_pair', 'tent', 'fire_pit', 'gas_lantern')]",
      "serial = r.build_gear_images(models, workers=1)",
      "parallel = r.build_gear_images(models, workers=2)",
      "assert list(serial) == list(parallel)",
      "def key(j): return (j.polygons, j.layers, j.to_screen.scale, j.to_screen.off_x, j.to_screen.off_y, vars(j.to_screen.camera), j.width, j.height)",
      "assert all(key(serial[k]) == key(parallel[k]) for k in serial)",
      "print('same', len(serial))",
    ].join("\n");
    const out = execFileSync("python3", ["-I", "-c", script], {
      encoding: "utf8",
    });
    expect(out.trim()).toBe("same 5");
  }, 120_000);
});
