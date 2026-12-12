"""Compare the current scooter with one from another Git revision."""

import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
from tempfile import TemporaryDirectory
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render_preview as preview


class PassCounts(NamedTuple):
    cubes: int
    faces: int
    atlas: tuple[int, int]


class ScooterCounts(NamedTuple):
    areas: dict[str, int]
    passes: dict[str, PassCounts]
    texture_bytes: int


PASS_NAMES = ("scooter", "scooter_paint", "scooter_lit")
RP_PATH = Path("packs/yasu_ride_rp")
TEXTURE_PATH = Path("textures/entity/yasu_ride")
TEXTURE_GLOB = "scooter_*.png"
GAP = 8


def _run_tree(tools_dir: Path, code: str, *args: Path, **kwargs):
    return subprocess.run(
        ["python3", "-I", "-c", """
import json, sys
from pathlib import Path

original_path = sys.path[:]
sys.path.insert(0, ".")
from tool_loader import load_tool
scooter = load_tool("gen_scooter")
""" + code, *args], cwd=tools_dir, check=True, text=True, **kwargs,
    )


def measure(rp: Path, tools_dir: Path) -> ScooterCounts:
    areas = json.loads(_run_tree(tools_dir, """
print(json.dumps({name: sum(map(len, load_tool(f"scooter_{name}").build().values()))
                  for name in scooter.AREA_ORDER}))
""", stdout=subprocess.PIPE).stdout)
    passes = {}
    for name in PASS_NAMES:
        path = rp / f"models/entity/yasu_ride/{name}.geo.json"
        geo = json.loads(path.read_text(encoding="utf-8"))["minecraft:geometry"][0]
        cubes = [cube for bone in geo["bones"] for cube in bone.get("cubes", [])]
        desc = geo["description"]
        passes[name] = PassCounts(len(cubes), sum(len(cube["uv"]) for cube in cubes),
                                  (desc["texture_width"], desc["texture_height"]))
    texture_bytes = 0
    for path in (rp / TEXTURE_PATH).glob(TEXTURE_GLOB):
        width, height, _ = preview.read_png_bytes(path)
        texture_bytes += width * height * 4
    return ScooterCounts(areas, passes, texture_bytes)


def side_by_side(left: Path, right: Path, out: Path) -> None:
    lw, lh, left_pixels = preview.read_png_bytes(left)
    rw, rh, right_pixels = preview.read_png_bytes(right)
    width, height = lw + GAP + rw, max(lh, rh)
    pixels = bytearray(width * height * 4)
    for image, w, h, x in ((left_pixels, lw, lh, 0), (right_pixels, rw, rh, lw + GAP)):
        for y in range(h):
            start = (y * width + x) * 4
            pixels[start : start + w * 4] = image[y * w * 4 : (y + 1) * w * 4]
    preview.write_png(out, width, height, pixels)


def counts_table(base: ScooterCounts, head: ScooterCounts) -> str:
    def pass_cell(counts):
        width, height = counts.atlas
        return f"{counts.cubes} cubes, {counts.faces} faces, {width} x {height} atlas"

    rows = ["| Item | Base | Current | Change |", "| --- | --- | --- | --- |"]
    for area in sorted(base.areas.keys() | head.areas.keys()):
        old, new = base.areas.get(area), head.areas.get(area)
        change = (new or 0) - (old or 0)
        rows.append(f"| {area} | {'-' if old is None else old} | {'-' if new is None else new} | {change} |")
    for name in PASS_NAMES:
        old, new = base.passes[name], head.passes[name]
        delta = PassCounts(new.cubes - old.cubes, new.faces - old.faces,
                           (new.atlas[0] - old.atlas[0], new.atlas[1] - old.atlas[1]))
        change = "0" if old == new else pass_cell(delta)
        rows.append(f"| {name} | {pass_cell(old)} | {pass_cell(new)} | {change} |")
    rows.append(f"| Texture bytes | {base.texture_bytes} | {head.texture_bytes} | "
                f"{head.texture_bytes - base.texture_bytes} |")
    return "\n".join(rows) + "\n"


def _render(tree: Path, out: Path) -> None:
    _run_tree(tree / "tools", """
from unittest.mock import patch

renderer_tools, rp, out = map(Path, sys.argv[1:])
built = scooter.build()
# The generator's plain imports must resolve again from the renderer's tree.
generator_root = Path.cwd().parent
for name, module in list(sys.modules.items()):
    path = getattr(module, "__file__", None)
    if path and Path(path).resolve().is_relative_to(generator_root):
        del sys.modules[name]
sys.path[:] = [str(renderer_tools), *original_path]
import render_preview as preview

entity = json.loads((rp / "entity/yasu_ride/scooter.ce.json").read_text(encoding="utf-8"))
materials = entity["minecraft:client_entity"]["description"]["materials"]
uses_tint = materials.get("paint") == "entity_alphatest_change_color"
load_model = preview.load_scooter_model

def load_revision_model(rp, dye=None):
    return load_model(rp, built=built, dye=dye if uses_tint else None)

with patch.object(preview, "load_scooter_model", load_revision_model):
    scene = preview.render_scooter(rp, None)
jobs = list(scene.images.values())
for job, pixels in zip(jobs, preview.rasterize_all(jobs, workers=len(jobs)), strict=True):
    preview.write_png(out / job.name, job.width, job.height, pixels)
""", Path(__file__).resolve().parent, tree / RP_PATH, out)


def _generate(tree: Path) -> None:
    subprocess.run(["python3", "-I", tree / "tools/gen_scooter.py", tree / RP_PATH],
                   cwd=tree, check=True)


def _generate_current(root: Path) -> None:
    paths = subprocess.check_output(
        ["git", "ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--",
         f":(glob){RP_PATH / TEXTURE_PATH / TEXTURE_GLOB}"], cwd=root,
    )
    textures = [root / os.fsdecode(path) for path in paths.split(b"\0")[:-1]]
    originals = {path: path.read_bytes() for path in textures}
    try:
        for path in originals:
            path.unlink(missing_ok=True)
        _generate(root)
    except BaseException:
        for path, data in originals.items():
            path.write_bytes(data)
        raise


def _exit_on_sigterm(signum, _frame):
    raise SystemExit(128 + signum)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="origin/main", metavar="REF")
    parser.add_argument("--out", type=Path, default=Path(".cache/scooter-compare"), metavar="DIR")
    args = parser.parse_args()
    signal.signal(signal.SIGTERM, _exit_on_sigterm)
    root = Path(__file__).resolve().parent.parent
    with TemporaryDirectory(prefix="scooter-compare-") as tmp:
        scratch = Path(tmp)
        base = scratch / "base"
        try:
            subprocess.run(["git", "worktree", "add", "--detach", "--", base, args.base],
                           cwd=root, check=True)
            _generate(base)
            _generate_current(root)
            left, right = scratch / "left", scratch / "right"
            _render(base, left)
            _render(root, right)
            counts_path = args.out / "counts.md"
            counts_path.unlink(missing_ok=True)
            for name in preview.SCOOTER_POSES:
                side_by_side(left / name, right / name, args.out / name)
            base_counts, head_counts = (measure(tree / RP_PATH, tree / "tools") for tree in (base, root))
            counts_path.write_text(counts_table(base_counts, head_counts), encoding="utf-8")
        finally:
            if (base / ".git").is_file():
                subprocess.run(["git", "worktree", "remove", "--force", base], cwd=root, check=True)


if __name__ == "__main__":
    main()
