import { spawnSync } from "node:child_process";
import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import json, sys
sys.path.insert(0, "tools")
import vehicle_compare as compare
`;

it("lists registered kinds when the CLI rejects an unknown kind", () => {
  const result = spawnSync(
    "python3",
    ["tools/vehicle_compare.py", "unknown-kind"],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("invalid choice: 'unknown-kind'");
  expect(result.stderr).toMatch(/^usage:[^{}]*\{(?:[^,{}]+,)*camper(?:,|\})/m);
  expect(result.stderr).toMatch(/^usage:[^{}]*\{(?:[^,{}]+,)*scooter(?:,|\})/m);
  expect(result.stderr).toMatch(
    /^usage:[^{}]*\{(?:[^,{}]+,)*sportsboat(?:,|\})/m,
  );
});

it("renders sixteen sports boat comparisons with the current renderer and the base pack", async () => {
  const names = JSON.parse(
    await python.run(`${setup}
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

with TemporaryDirectory() as directory:
    out = Path(directory).resolve()
    base = out / "base"
    current_tools = out / "current/tools"
    current_tools.mkdir(parents=True)
    (current_tools / "render_preview.py").write_text("""
from pathlib import Path
from types import SimpleNamespace

def render_boat(rp, icon, paint):
    assert rp == Path(__file__).resolve().parents[2] / "base/packs/yasu_ride_rp"
    return SimpleNamespace(images={
        f"sportsboat-{view}.png": SimpleNamespace(width=1, height=1, pixels=f"{paint}-{view}".encode())
        for view in ("afloat", "rear")
    })

def fake_rasterize(jobs, workers):
    assert workers == len(jobs) == 2
    return [job.pixels for job in jobs]

rasterize_all = fake_rasterize

def write_png(out, width, height, pixels):
    assert out.stem.encode() == pixels
    out.write_bytes(pixels)
""")
    with patch.object(compare, "__file__", str(current_tools / "vehicle_compare.py")):
        paths = compare.TARGETS["sportsboat"].render(base, out)
    assert set(paths) == set(out.glob("*.png"))
    print(json.dumps([path.name for path in paths]))
`),
  );
  expect(names).toEqual(
    [
      "khaki",
      "black",
      "white",
      "gray",
      "green",
      "light_blue",
      "purple",
      "red",
    ].flatMap((paint) => [`${paint}-afloat.png`, `${paint}-rear.png`]),
  );
});

it("counts every sports boat source cube by group", async () => {
  await python.run(`${setup}
from pathlib import Path
from sportsboat_model import build_cubes

target = compare.TARGETS["sportsboat"]
assert target.kind == "sportsboat"
assert target.generator == "gen_sportsboat.py"
assert target.pass_names == ("sportsboat", "sportsboat_paint", "sportsboat_lit")
assert target.texture_glob == "sportsboat*.png"
assert target.show_pass_totals
counts = target.area_counts(Path.cwd())
assert tuple(counts) == ("hull", "deck", "stern", "windshield", "tower", "canopy", "seats", "helm", "headlights")
cubes = build_cubes()
assert sum(count.cubes for count in counts.values()) == len(cubes)
for group, count in counts.items():
    source_groups = ("helm", "console") if group == "helm" else (group,)
    assert count.cubes == sum(cube.group in source_groups for cube in cubes) > 0
`);
});

it("registers level and pitch-only SUV views at the shipped seat's eye position", async () => {
  const { eye, views } = JSON.parse(
    await python.run(`${setup}
from pathlib import Path

target = compare.TARGETS["suv"]
path = Path(target.pack) / compare.preview.GEOMETRY
geometry = json.loads(path.read_text())["minecraft:geometry"][0]
print(json.dumps({"eye": compare.driver_eye(geometry), "views": compare.SUV_DRIVER_VIEWS}))
`),
  );
  expect(Object.keys(views)).toEqual(["suv-driver.png", "suv-driver-down.png"]);
  expect(views["suv-driver.png"]).toEqual([0, 0, -1]);
  const [x, y, z] = views["suv-driver-down.png"];
  expect(x).toBe(0);
  expect(y).toBeLessThan(0);
  expect(z).toBeLessThan(0);
  expect(eye).toHaveLength(3);
  for (const [index, coordinate] of [-7.3, 32.32, -2.4].entries()) {
    expect(Math.abs(eye[index] - coordinate)).toBeLessThan(0.01);
  }
});

it("registers the eleven camper comparison views", async () => {
  const names = JSON.parse(
    await python.run(`${setup}
print(json.dumps(list(compare.CAMPER_VIEWS)))
`),
  );
  expect(names).toEqual([
    "camper-front-left.png",
    "camper-headlights.png",
    "camper-side.png",
    "camper-rear.png",
    "camper-nose.png",
    "camper-fridge.png",
    "camper-fridge-open.png",
    "camper-cab-seats-front.png",
    "camper-cab-seats-rear.png",
    "camper-shower.png",
    "camper-cab.png",
  ]);
});

it("writes camper area counts in fixture order and accounts for the entire pass", async () => {
  const result = await python.run(`${setup}
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

target = compare.TARGETS["camper"]
geo = {
    "description": {"texture_width": 16, "texture_height": 32},
    "bones": [
        {"name": "body", "cubes": [{"uv": {"north": {}}}, {"uv": [0, 0]}, {"uv": {"up": {}, "down": {}}}]},
        {"name": "door", "cubes": [{"uv": {"west": {}}}]},
    ],
}
ranges = {"shell": {"body": [[0, 0], [2, 2]]}, "fridge": {"body": [1, 1], "door": [0, 0]}}
with TemporaryDirectory() as directory:
    root = Path(directory)
    for relative, contents in (
        (target.pack / target.models / "camper.geo.json", {"minecraft:geometry": [geo]}),
        (target.pack / target.models / "camper_lit.geo.json", {"minecraft:geometry": [geo]}),
        (compare.CAMPER_AREAS, ranges),
    ):
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(contents))
    with (
        patch.object(compare, "__file__", str(root / "tools/vehicle_compare.py")),
        patch.dict(compare.TARGETS, camper=target._replace(render=lambda tree, out: [])),
        patch.object(compare, "_generate"),
        patch.object(compare, "_generate_current"),
        patch.object(compare.signal, "signal"),
        patch.object(compare.subprocess, "run", side_effect=lambda cmd, **_: Path(cmd[-2]).symlink_to(root)),
    ):
        out = root / "report"
        assert compare.main(["camper", "--out", str(out)]) == 0
        print((out / "counts.md").read_text(), end="")
`);
  expect(result.trim().split("\n").slice(2)).toEqual([
    "| shell | 2, 3 faces | 2, 3 faces | 0, 0 faces |",
    "| fridge | 2, 7 faces | 2, 7 faces | 0, 0 faces |",
    "| Total | 4, 10 faces | 4, 10 faces | 0, 0 faces |",
    "| Shipped cubes | 8 | 8 | 0 |",
    "| UV-bound faces | 20 | 20 | 0 |",
    "| camper | 4 cubes, 10 faces, 16 x 32 atlas | 4 cubes, 10 faces, 16 x 32 atlas | 0 |",
    "| camper_lit | 4 cubes, 10 faces, 16 x 32 atlas | 4 cubes, 10 faces, 16 x 32 atlas | 0 |",
    "| Texture bytes | 0 | 0 | 0 |",
  ]);
});

it("shares the current seat's eye with the previous SUV target and preserves the counts report", async () => {
  const result = await python.run(`${setup}
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

target = compare.TARGETS["suv"]
eyes = []

def render(tree, out, *, eye):
    eyes.append(eye)
    return []

previous = target.previous._replace(render=render)
target = target._replace(previous=previous, uses_previous=lambda tree: True, render=render)

def measure(tree, selected_target):
    counts = {name: compare.PassCounts(2, 3, (16, 32)) for name in selected_target.pass_names}
    return compare.RevisionCounts({}, counts, 0)

with (
    TemporaryDirectory() as directory,
    patch.dict(compare.TARGETS, suv=target),
    patch.object(compare, "_measure", side_effect=measure),
    patch.object(compare, "_generate"),
    patch.object(compare, "_generate_current"),
    patch.object(compare.signal, "signal"),
    patch.object(compare.subprocess, "run"),
):
    out = Path(directory) / "report"
    assert compare.main(["suv", "--out", str(out)]) == 0
    assert len(eyes) == 2 and eyes[0] is eyes[1]
    print((out / "counts.md").read_text(), end="")
`);
  expect(result.trim().split("\n")).toEqual([
    "| Item | Base | Current | Change |",
    "| --- | --- | --- | --- |",
    "| Total | 0 | 0 | 0 |",
    "| Shipped cubes | 2 | 8 | 6 |",
    "| UV-bound faces | 3 | 12 | 9 |",
    "| suv | 2 cubes, 3 faces, 16 x 32 atlas | 2 cubes, 3 faces, 16 x 32 atlas | 0 |",
    "| suv_paint | 0 cubes, 0 faces, 0 x 0 atlas | 2 cubes, 3 faces, 16 x 32 atlas | 2 cubes, 3 faces, 16 x 32 atlas |",
    "| suv_lit | 0 cubes, 0 faces, 0 x 0 atlas | 2 cubes, 3 faces, 16 x 32 atlas | 2 cubes, 3 faces, 16 x 32 atlas |",
    "| suv_glass | 0 cubes, 0 faces, 0 x 0 atlas | 2 cubes, 3 faces, 16 x 32 atlas | 2 cubes, 3 faces, 16 x 32 atlas |",
    "| Texture bytes | 0 | 0 | 0 |",
  ]);
});

it("keeps exactly the selected camper cubes in order and preserves every bone", async () => {
  const areaNames = ["shell", "fridge", "cab"];
  const bone = fc.record({
    pivot: fc.tuple(fc.integer(), fc.integer(), fc.integer()),
    owners: fc.option(
      fc.array(fc.constantFrom(null, ...areaNames), { maxLength: 35 }),
      { nil: null },
    ),
  });
  await fc.assert(
    fc.asyncProperty(
      fc.array(bone, { minLength: 1, maxLength: 8 }),
      fc.shuffledSubarray(areaNames),
      async (bones, areas) => {
        await python.run(
          `${setup}
from copy import deepcopy
from itertools import groupby

specs, areas, names = json.loads(input())
geo = {"bones": []}
ranges = {name: {} for name in names}
for index, spec in enumerate(specs):
    name = f"bone_{index}"
    bone = {"name": name, "pivot": spec["pivot"], "locators": {"mount": spec["pivot"]}}
    if index:
        bone["parent"] = f"bone_{index - 1}"
    geo["bones"].append(bone)
    owners = spec["owners"]
    if owners is None:
        continue
    bone["cubes"] = [{"index": i} for i in range(len(owners))]
    for owner, group in groupby(enumerate(owners), key=lambda item: item[1]):
        indices = [i for i, _ in group]
        if owner is not None:
            ranges[owner].setdefault(name, []).append([indices[0], indices[-1]])
for selections in ranges.values():
    for name, spans in selections.items():
        if len(spans) == 1:
            selections[name] = spans[0]

original = deepcopy(geo)
kept = compare.keep_areas(geo, ranges, areas)
assert geo == original
assert kept is not geo
assert len(kept["bones"]) == len(specs)
for before, after, spec in zip(original["bones"], kept["bones"], specs, strict=True):
    assert {k: v for k, v in after.items() if k != "cubes"} == {
        k: v for k, v in before.items() if k != "cubes"
    }
    if spec["owners"] is None:
        assert "cubes" not in after
    else:
        assert after["cubes"] == [
            cube for cube, owner in zip(before["cubes"], spec["owners"], strict=True)
            if not areas or owner in areas
        ]
`,
          JSON.stringify([bones, areas, areaNames]),
        );
      },
    ),
  );
});

it("writes one row per scooter source area and a total to counts.md", async () => {
  const result = await python.run(`${setup}
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from gen_scooter import AREA_ORDER

target = compare.TARGETS["scooter"]
counts = compare.RevisionCounts(
    {name: compare.AreaCount(index) for index, name in enumerate(AREA_ORDER, start=1)},
    {name: compare.PassCounts(1, 1, (1, 1)) for name in target.pass_names},
    4,
)
with (
    TemporaryDirectory() as directory,
    patch.dict(compare.TARGETS, scooter=target._replace(render=lambda tree, out: [])),
    patch.object(compare, "_measure", return_value=counts),
    patch.object(compare, "_generate"),
    patch.object(compare, "_generate_current"),
    patch.object(compare.signal, "signal"),
    patch.object(compare.subprocess, "run"),
):
    out = Path(directory) / "report"
    assert compare.main(["scooter", "--out", str(out)]) == 0
    print((out / "counts.md").read_text(), end="")
`);
  const rows = result.trim().split("\n").slice(2);
  const areaRows = rows.slice(0, -5);
  const areaNames = [
    "body",
    "engine",
    "glow",
    "head",
    "rear",
    "running",
    "shield",
    "stand",
    "struts",
  ];
  expect(areaRows.map((row) => row.split("|")[1]?.trim())).toEqual(areaNames);
  const total = areaRows.reduce(
    (sum, row) => sum + Number(row.split("|")[2]),
    0,
  );
  expect(total).toBeGreaterThan(0);
  expect(rows.at(-5)).toBe(`| Total | ${total} | ${total} | 0 |`);
});

it("puts differently sized previews side by side with transparent padding", async () => {
  await python.run(`${setup}
from pathlib import Path
from tempfile import TemporaryDirectory
from render_preview import read_png_bytes, write_png

with TemporaryDirectory() as directory:
    left, right, out = (Path(directory) / f"{name}.png" for name in ("left", "right", "out"))
    red, blue, clear = bytes((255, 0, 0, 255)), bytes((0, 0, 255, 160)), bytes(4)
    write_png(left, 3, 2, red * 6)
    write_png(right, 4, 5, blue * 20)
    compare.side_by_side(left, right, out)
    width, height, pixels = read_png_bytes(out)
    assert (width, height) == (15, 5)
    assert pixels == (red * 3 + clear * 8 + blue * 4) * 2 + (clear * 11 + blue * 4) * 3
`);
});

it("shows both one-sided areas and subtracts base counts from current counts", async () => {
  const pass = (min: number) => {
    const count = fc.integer({ min, max: min + 9 });
    return fc.tuple(count, count, count, count);
  };
  const passes = fc.record({
    scooter: pass(1),
    scooter_paint: pass(11),
    scooter_lit: pass(21),
  });
  const revision = fc.record({
    area: fc.integer({ min: 1, max: 10_000 }),
    passes,
    textureBytes: fc.integer({ min: 1, max: 100_000 }),
  });
  const passCell = ([cubes, faces, width, height]: number[]) =>
    `${cubes} cubes, ${faces} faces, ${width} x ${height} atlas`;
  await fc.assert(
    fc.asyncProperty(revision, revision, async (base, current) => {
      const result = await python.run(
        `${setup}
base, current = json.loads(input())

def counts(data, area):
    passes = {name: compare.PassCounts(cubes, faces, (width, height))
              for name, (cubes, faces, width, height) in data["passes"].items()}
    count = compare.AreaCount(data["area"])
    return compare.RevisionCounts({area: count, "shared": count}, passes, data["textureBytes"])

print(compare.counts_table(
    compare.TARGETS["scooter"], counts(base, "removed"), counts(current, "added"),
), end="")
`,
        JSON.stringify([base, current]),
      );
      expect(result).toContain(
        `| added | - | ${current.area} | ${current.area} |`,
      );
      expect(result).toContain(
        `| removed | ${base.area} | - | ${-base.area} |`,
      );
      expect(result).toContain(
        `| shared | ${base.area} | ${current.area} | ${current.area - base.area} |`,
      );
      expect(result).toContain(
        `| Total | ${base.area * 2} | ${current.area * 2} | ${(current.area - base.area) * 2} |`,
      );
      for (const name of ["scooter", "scooter_paint", "scooter_lit"] as const) {
        const old = base.passes[name];
        const next = current.passes[name];
        const delta = ([0, 1, 2, 3] as const).map(
          (index) => next[index] - old[index],
        );
        const change = delta.every((value) => value === 0)
          ? "0"
          : passCell(delta);
        expect(result).toContain(
          `| ${name} | ${passCell(old)} | ${passCell(next)} | ${change} |`,
        );
      }
      expect(result).toContain(
        `| Texture bytes | ${base.textureBytes} | ${current.textureBytes} | ${current.textureBytes - base.textureBytes} |`,
      );
    }),
  );
});

it("renders the base build with current tool imports and the base paint material", async () => {
  await python.run(`${setup}
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

with TemporaryDirectory() as directory:
    root = Path(directory)
    base = root / "base"
    current = root / "current"
    for tree in (base, current):
        tools = tree / "tools"
        tools.mkdir(parents=True)
        (tools / "tool_loader.py").write_text(Path("tools/tool_loader.py").read_text())
        (tools / "helper.py").write_text(f"name = {tree.name!r}\\n")
    (base / "tools/gen_scooter.py").write_text("""
import helper

class Build:
    def revision(self):
        return helper.name

def build():
    return Build()
""")
    (current / "tools/render_preview.py").write_text("""
import helper
from pathlib import Path
from types import SimpleNamespace
from tool_loader import load_tool

base_rp = Path(__file__).resolve().parents[2] / "base/packs/yasu_ride_rp"

def load_scooter_model(rp, built, dye):
    assert rp.resolve() == base_rp.resolve()
    assert helper.name == load_tool("helper").name == "current"
    assert built.revision() == "base"
    return b"tinted" if dye == "white" else b"plain"

def render_scooter(rp, icon):
    assert rp.resolve() == base_rp.resolve()
    pixels = load_scooter_model(rp, dye="white")
    job = SimpleNamespace(name="checked", width=1, height=1, pixels=pixels)
    return SimpleNamespace(images={job.name: job})

rasterize_all = lambda jobs, workers: [job.pixels for job in jobs]

def write_png(out, width, height, pixels):
    out.write_bytes(pixels)
""")
    entity = base / compare.RP_PATH / "entity/yasu_ride/scooter.ce.json"
    entity.parent.mkdir(parents=True)
    for materials, expected in (
        ({"default": "entity_alphatest"}, b"plain"),
        ({"default": "entity_alphatest", "paint": "entity_alphatest_change_color"}, b"tinted"),
    ):
        entity.write_text(json.dumps({"minecraft:client_entity": {"description": {"materials": materials}}}))
        with patch.object(compare, "__file__", str(current / "tools/vehicle_compare.py")):
            compare.TARGETS["scooter"].render(base, root)
        assert (root / "checked").read_bytes() == expected
`);
});

it("restores ignored textures when current generation is interrupted", async () => {
  await python.run(`${setup}
from pathlib import Path
from subprocess import CompletedProcess
from tempfile import TemporaryDirectory
from unittest.mock import patch

with TemporaryDirectory() as directory:
    root = Path(directory).resolve()
    texture = compare.RP_PATH / compare.TEXTURE_PATH / "scooter_stale.png"
    path = root / texture
    path.parent.mkdir(parents=True)
    path.write_bytes(b"original")

    def run(command, *, cwd, check):
        if command[0] == "git":
            return CompletedProcess(command, 0)
        if cwd != root:
            assert path.read_bytes() == b"original"
            return CompletedProcess(command, 0)
        assert not path.exists()
        path.write_bytes(b"partial write")
        raise KeyboardInterrupt

    with (
        patch.object(compare, "__file__", str(root / "tools/vehicle_compare.py")),
        patch.object(compare.signal, "signal"),
        patch.object(compare.subprocess, "check_output", return_value=str(texture).encode() + bytes(1)),
        patch.object(compare.subprocess, "run", side_effect=run),
    ):
        try:
            compare.main(["scooter"])
        except KeyboardInterrupt:
            pass
        else:
            raise AssertionError("expected current generation to raise KeyboardInterrupt")
    assert path.read_bytes() == b"original"
`);
});
