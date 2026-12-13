"""Compare a vehicle model with one from another Git revision."""

import argparse
from collections.abc import Callable, Mapping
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


class AreaCount(NamedTuple):
    cubes: int
    faces: int | None = None
    texture_bytes: int | None = None


class CompareTarget(NamedTuple):
    kind: str
    generator: str
    pass_names: tuple[str, ...]
    area_counts: Callable[[Path], Mapping[str, AreaCount]]
    render: Callable[[Path, Path], list[Path]]
    texture_glob: str | None = None


class RevisionCounts(NamedTuple):
    areas: Mapping[str, AreaCount]
    passes: dict[str, PassCounts]
    texture_bytes: int


RP_PATH = Path("packs/yasu_ride_rp")
TEXTURE_PATH = Path("textures/entity/yasu_ride")
GAP = 8
SCOOTER_GENERATOR = "gen_scooter.py"


def _run_scooter(tree: Path, code: str, *args: Path, **kwargs):
    return subprocess.run(
        ["python3", "-I", "-c", """
import json, sys
from pathlib import Path

original_path = sys.path[:]
sys.path.insert(0, ".")
from tool_loader import load_tool
scooter = load_tool(Path(sys.argv.pop(1)).stem)
""" + code, SCOOTER_GENERATOR, *args], cwd=tree / "tools", check=True, text=True, **kwargs,
    )


def _scooter_area_counts(tree: Path) -> dict[str, AreaCount]:
    areas = json.loads(_run_scooter(tree, """
print(json.dumps({name: sum(map(len, load_tool(f"scooter_{name}").build().values()))
                  for name in scooter.AREA_ORDER}))
""", stdout=subprocess.PIPE).stdout)
    # The scooter shares packed faces and texels across source areas.
    return {name: AreaCount(cubes) for name, cubes in areas.items()}


def _measure(tree: Path, target: CompareTarget) -> RevisionCounts:
    rp = tree / RP_PATH
    passes = {}
    for name in target.pass_names:
        path = rp / f"models/entity/yasu_ride/{name}.geo.json"
        geo = json.loads(path.read_text(encoding="utf-8"))["minecraft:geometry"][0]
        cubes = [cube for bone in geo["bones"] for cube in bone.get("cubes", [])]
        desc = geo["description"]
        faces = sum(len(cube["uv"]) if isinstance(cube["uv"], dict) else 6 for cube in cubes)
        passes[name] = PassCounts(len(cubes), faces,
                                  (desc["texture_width"], desc["texture_height"]))
    texture_bytes = 0
    if target.texture_glob is not None:
        for path in (rp / TEXTURE_PATH).glob(target.texture_glob):
            width, height, _ = preview.read_png_bytes(path)
            texture_bytes += width * height * 4
    return RevisionCounts(target.area_counts(tree), passes, texture_bytes)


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


def counts_table(target: CompareTarget, base: RevisionCounts, head: RevisionCounts) -> str:
    def pass_cell(counts):
        width, height = counts.atlas
        return f"{counts.cubes} cubes, {counts.faces} faces, {width} x {height} atlas"

    def area_cell(counts):
        if counts is None:
            return "-"
        metrics = [str(counts.cubes)]
        if counts.faces is not None:
            metrics.append(f"{counts.faces} faces")
        if counts.texture_bytes is not None:
            metrics.append(f"{counts.texture_bytes} bytes")
        return ", ".join(metrics)

    def area_row(name, old, new):
        zero = AreaCount(0, 0, 0)
        change = AreaCount(*(b - a if a is not None and b is not None else None
                             for a, b in zip(old or zero, new or zero, strict=True)))
        return f"| {name} | {area_cell(old)} | {area_cell(new)} | {area_cell(change)} |"

    def area_total(areas):
        if not areas:
            return AreaCount(0)
        return AreaCount(*(sum(values) if None not in values else None
                           for values in zip(*areas.values(), strict=True)))

    rows = ["| Item | Base | Current | Change |", "| --- | --- | --- | --- |"]
    for area in sorted(base.areas.keys() | head.areas.keys()):
        rows.append(area_row(area, base.areas.get(area), head.areas.get(area)))
    rows.append(area_row("Total", area_total(base.areas), area_total(head.areas)))
    for name in target.pass_names:
        old, new = base.passes[name], head.passes[name]
        delta = PassCounts(new.cubes - old.cubes, new.faces - old.faces,
                           (new.atlas[0] - old.atlas[0], new.atlas[1] - old.atlas[1]))
        change = "0" if old == new else pass_cell(delta)
        rows.append(f"| {name} | {pass_cell(old)} | {pass_cell(new)} | {change} |")
    if target.texture_glob is not None:
        rows.append(f"| Texture bytes | {base.texture_bytes} | {head.texture_bytes} | "
                    f"{head.texture_bytes - base.texture_bytes} |")
    return "\n".join(rows) + "\n"


def _render_scooter(tree: Path, out: Path) -> list[Path]:
    _run_scooter(tree, """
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
    return [out / name for name in preview.SCOOTER_POSES]


TARGETS: dict[str, CompareTarget] = {
    "scooter": CompareTarget(
        "scooter", SCOOTER_GENERATOR, ("scooter", "scooter_paint", "scooter_lit"),
        _scooter_area_counts, _render_scooter, "scooter_*.png",
    ),
}


def _generate(tree: Path, target: CompareTarget) -> None:
    subprocess.run(["python3", "-I", tree / "tools" / target.generator, tree / RP_PATH],
                   cwd=tree, check=True)


def _generate_current(root: Path, target: CompareTarget) -> None:
    if target.texture_glob is None:
        _generate(root, target)
        return
    paths = subprocess.check_output(
        ["git", "ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--",
         f":(glob){RP_PATH / TEXTURE_PATH / target.texture_glob}"], cwd=root,
    )
    textures = [root / os.fsdecode(path) for path in paths.split(b"\0")[:-1]]
    originals = {path: path.read_bytes() for path in textures}
    try:
        for path in originals:
            path.unlink(missing_ok=True)
        _generate(root, target)
    except BaseException:
        for path, data in originals.items():
            path.write_bytes(data)
        raise


def _exit_on_sigterm(signum, _frame):
    raise SystemExit(128 + signum)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=sorted(TARGETS))
    parser.add_argument("--base", default="origin/main", metavar="REF")
    parser.add_argument("--out", type=Path, metavar="DIR")
    args = parser.parse_args(argv)
    target = TARGETS[args.kind]
    out = args.out if args.out is not None else Path(f".cache/{target.kind}-compare")
    signal.signal(signal.SIGTERM, _exit_on_sigterm)
    root = Path(__file__).resolve().parent.parent
    with TemporaryDirectory(prefix=f"{target.kind}-compare-") as tmp:
        scratch = Path(tmp)
        base = scratch / "base"
        try:
            subprocess.run(["git", "worktree", "add", "--detach", "--", base, args.base],
                           cwd=root, check=True)
            _generate(base, target)
            _generate_current(root, target)
            left, right = scratch / "left", scratch / "right"
            left.mkdir()
            right.mkdir()
            base_images = {path.name: path for path in target.render(base, left)}
            head_images = {path.name: path for path in target.render(root, right)}
            if base_images.keys() != head_images.keys():
                raise ValueError("The base and current renders must have the same image names")
            out.mkdir(parents=True, exist_ok=True)
            counts_path = out / "counts.md"
            counts_path.unlink(missing_ok=True)
            for name, path in base_images.items():
                side_by_side(path, head_images[name], out / name)
            base_counts, head_counts = (_measure(tree, target) for tree in (base, root))
            counts_path.write_text(counts_table(target, base_counts, head_counts), encoding="utf-8")
        finally:
            if (base / ".git").is_file():
                subprocess.run(["git", "worktree", "remove", "--force", base], cwd=root, check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
