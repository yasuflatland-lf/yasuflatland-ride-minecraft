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
  // argparse started quoting the choices in Python 3.13.
  expect(result.stderr.replaceAll("'", "")).toContain(
    "(choose from scooter, suv_plate)",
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
