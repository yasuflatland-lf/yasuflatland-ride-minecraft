import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import json, sys
sys.path.insert(0, "tools")
import scooter_compare as compare
`;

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
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 10_000 }),
      fc.integer({ min: 1, max: 10_000 }),
      async (base, current) => {
        const result = await python.run(
          `${setup}
base, current = json.loads(input())
passes = {name: compare.PassCounts(1, 6, (32, 32)) for name in compare.PASS_NAMES}
print(compare.counts_table(
    compare.ScooterCounts({"removed": base, "shared": base}, passes, base),
    compare.ScooterCounts({"added": current, "shared": current}, passes, current),
), end="")
`,
          JSON.stringify([base, current]),
        );
        expect(result).toContain(`| added | - | ${current} | ${current} |`);
        expect(result).toContain(`| removed | ${base} | - | ${-base} |`);
        expect(result).toContain(
          `| shared | ${base} | ${current} | ${current - base} |`,
        );
      },
    ),
  );
});

it("passes the base build to the current renderer with current tool imports", async () => {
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
from types import SimpleNamespace
from tool_loader import load_tool

def load_scooter_model(rp, built):
    assert helper.name == load_tool("helper").name == "current"
    assert built.revision() == "base"

def render_scooter(rp, icon):
    load_scooter_model(rp)
    job = SimpleNamespace(name="checked", width=1, height=1)
    return SimpleNamespace(images={job.name: job})

rasterize_all = lambda jobs, workers: [b"checked"]

def write_png(out, width, height, pixels):
    out.write_bytes(pixels)
""")
    with patch.object(compare, "__file__", str(current / "tools/scooter_compare.py")):
        compare._render(base, root)
    assert (root / "checked").read_bytes() == b"checked"
`);
});
