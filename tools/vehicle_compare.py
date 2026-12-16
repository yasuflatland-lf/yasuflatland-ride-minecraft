"""Compare a vehicle model with one from another Git revision."""

import argparse
from collections.abc import Callable, Mapping, Sequence
import json
from math import radians, tan
import os
from pathlib import Path
import signal
import subprocess
import sys
from tempfile import TemporaryDirectory
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render_preview as preview
from sportsboat_model import PIXELS_PER_BLOCK, RIDER_EYE_HEIGHT, RIDER_FEET_DROP


class PassCounts(NamedTuple):
    cubes: int
    faces: int
    atlas: tuple[int, int]


class AreaCount(NamedTuple):
    cubes: int
    faces: int | None = None
    texture_bytes: int | None = None


RP_PATH = Path("packs/yasu_ride_rp")
TEXTURE_PATH = Path("textures/entity/yasu_ride")


class CompareTarget(NamedTuple):
    kind: str
    generator: str
    pass_names: tuple[str, ...]
    area_counts: Callable[[Path], Mapping[str, AreaCount]]
    render: Callable[..., list[Path]]
    texture_glob: str | None = None
    pack: Path = RP_PATH
    models: Path = Path("models/entity/yasu_ride")
    textures: Path = TEXTURE_PATH
    previous: "CompareTarget | None" = None
    uses_previous: Callable[[Path], bool] | None = None
    show_pass_totals: bool = False
    sort_areas: bool = True


class RevisionCounts(NamedTuple):
    areas: Mapping[str, AreaCount]
    passes: dict[str, PassCounts]
    texture_bytes: int


GAP = 8
SCOOTER_GENERATOR = "gen_scooter.py"
CAMPER_AREAS = Path("tests/packs/fixtures/camper-areas.json")
BOAT_PAINTS = ("khaki", "black", "white", "gray", "green", "light_blue", "purple", "red")
BOAT_VIEWS = {view: f"sportsboat-{view}.png" for view in ("afloat", "rear")}


class CamperView(NamedTuple):
    areas: tuple[str, ...]
    pose: dict
    turned: tuple[tuple[str, float], ...] = ()


def _camper_close_up(view: tuple[float, float, float]) -> dict:
    return {
        "lamps": False, "dusk": False, "view": view, "screen_up": None,
        "merge_texels": True, "cells_per_unit": preview.CAMPER_CELLS_PER_UNIT,
        "brightness": preview.MAIN_BRIGHTNESS,
    }


CAMPER_VIEWS: dict[str, CamperView] = {
    # The comparison draws every view on the ground, including the one the README shows in flight.
    **{name.replace("flying-", ""): CamperView((), pose) for name, pose in preview.CAMPER_POSES.items()},
    "camper-nose.png": CamperView(("front",), _camper_close_up((0.0001, 0.2, -1.0))),
    "camper-fridge.png": CamperView(("fridge",), _camper_close_up((-1.0, 0.3, 0.4))),
    "camper-fridge-open.png": CamperView(
        ("fridge",), _camper_close_up((-1.0, 0.5, 0.4)),
        (("fridge_top_door", 90), ("fridge_bottom_door", 90)),
    ),
    "camper-cab-seats-front.png": CamperView(("cab_seats",), _camper_close_up((-0.5, 0.6, -1.0))),
    "camper-cab-seats-rear.png": CamperView(("cab_seats",), _camper_close_up((0.5, 0.5, 1.0))),
    "camper-shower.png": CamperView(("shower",), _camper_close_up((-1.0, 0.3, -0.4))),
    "camper-cab.png": CamperView(("cab", "steering"), _camper_close_up((0.4, 0.6, 1.0))),
}


SUV_DRIVER_DOWN_PITCH_DEGREES = 50
SUV_DRIVER_VIEWS = {
    "suv-driver.png": (0, 0, -1),
    "suv-driver-down.png": (0, -tan(radians(SUV_DRIVER_DOWN_PITCH_DEGREES)), -1),
}


def driver_eye(geometry: dict) -> tuple[float, float, float]:
    """Return the seated eye position in exported model pixels."""
    seat = next(bone for bone in geometry["bones"] if bone["name"] == "seat_0")
    x, y, z = seat["locators"]["seat_0"]
    return x, y + (RIDER_EYE_HEIGHT - RIDER_FEET_DROP) * PIXELS_PER_BLOCK, z


def keep_areas(geo: dict, ranges: Mapping[str, Mapping[str, list]], areas: Sequence[str]) -> dict:
    indices: dict[str, set[int]] = {}
    for area in areas:
        for name, spans in ranges[area].items():
            if spans and isinstance(spans[0], int):
                spans = [spans]
            kept = indices.setdefault(name, set())
            for first, last in spans:
                kept.update(range(first, last + 1))

    bones = []
    for bone in geo["bones"]:
        copied = dict(bone)
        if "cubes" in bone:
            kept = indices.get(bone["name"], set())
            copied["cubes"] = [cube for index, cube in enumerate(bone["cubes"])
                               if not areas or index in kept]
        bones.append(copied)
    return {**geo, "bones": bones}


def _load_camper_areas(tree: Path) -> dict:
    return json.loads((tree / CAMPER_AREAS).read_text(encoding="utf-8"))


def _face_count(cubes: Sequence[dict]) -> int:
    return sum(len(cube["uv"]) if isinstance(cube["uv"], dict) else 6 for cube in cubes)


def _camper_area_counts(tree: Path) -> dict[str, AreaCount]:
    ranges = _load_camper_areas(tree)
    path = tree / RP_PATH / preview.CAMPER_GEOMETRY
    geo = json.loads(path.read_text(encoding="utf-8"))["minecraft:geometry"][0]
    counts = {}
    for area in ranges:
        filtered = keep_areas(geo, ranges, (area,))
        cubes = [cube for bone in filtered["bones"] for cube in bone.get("cubes", [])]
        counts[area] = AreaCount(len(cubes), _face_count(cubes))
    return counts


def _run_scooter(tree: Path, code: str, *args: Path, **kwargs):
    return subprocess.run(
        ["python3", "-I", "-c", f"""
import json, sys
from pathlib import Path

original_path = sys.path[:]
sys.path.insert(0, ".")
from tool_loader import load_tool
scooter = load_tool("{Path(SCOOTER_GENERATOR).stem}")
""" + code, *args], cwd=tree / "tools", check=True, text=True, **kwargs,
    )


def _scooter_area_counts(tree: Path) -> dict[str, AreaCount]:
    areas = json.loads(_run_scooter(tree, """
print(json.dumps({name: sum(map(len, load_tool(f"scooter_{name}").build().values()))
                  for name in scooter.AREA_ORDER}))
""", stdout=subprocess.PIPE).stdout)
    # The scooter shares packed faces and texels across source areas.
    return {name: AreaCount(cubes) for name, cubes in areas.items()}


def _measure(tree: Path, target: CompareTarget) -> RevisionCounts:
    rp = tree / target.pack
    passes = {}
    for name in target.pass_names:
        path = rp / target.models / f"{name}.geo.json"
        geo = json.loads(path.read_text(encoding="utf-8"))["minecraft:geometry"][0]
        cubes = [cube for bone in geo["bones"] for cube in bone.get("cubes", [])]
        desc = geo["description"]
        faces = _face_count(cubes)
        passes[name] = PassCounts(len(cubes), faces,
                                  (desc["texture_width"], desc["texture_height"]))
    texture_bytes = 0
    if target.texture_glob is not None:
        for path in (rp / target.textures).glob(target.texture_glob):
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
    areas = {**base.areas, **head.areas}
    for area in sorted(areas) if target.sort_areas else areas:
        rows.append(area_row(area, base.areas.get(area), head.areas.get(area)))
    rows.append(area_row("Total", area_total(base.areas), area_total(head.areas)))
    if target.show_pass_totals:
        for label, field in (("Shipped cubes", "cubes"), ("UV-bound faces", "faces")):
            old_count, new_count = (sum(getattr(p, field) for p in revision.passes.values())
                                    for revision in (base, head))
            rows.append(f"| {label} | {old_count} | {new_count} | {new_count - old_count} |")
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


def _suv_area_counts(tree: Path) -> dict[str, AreaCount]:
    code = """
import sys, json
from collections import Counter
sys.path.insert(0, ".")
import suv_plate_model as model
counts = Counter(dict.fromkeys(model.AREA_ORDER, 0))
counts.update(tag.area for tag in model.build_car()[1])
print(json.dumps(counts))
"""
    counts = subprocess.check_output(["python3", "-I", "-c", code], cwd=tree / "tools")
    return {area: AreaCount(count) for area, count in json.loads(counts).items()}


def _render_suv(tree: Path, out: Path, *, eye: tuple[float, float, float]) -> list[Path]:
    # Render the old single-atlas SUV with its own loader when crossing the switch.
    code = """
import json, sys
from dataclasses import replace
from pathlib import Path
sys.path.insert(0, "tools")
import render_preview as preview
rp = Path("packs/yasu_ride_rp")
out = Path(sys.argv[1])
eye, driver_views = json.loads(sys.argv[2])
for paint in ("khaki", "white"):
    if hasattr(preview, "load_suv_model"):
        scene = preview.render_suv(rp, None, dye=preview.dye_palette.dye(paint) if paint == "white" else None)
    else:
        if paint == "white":
            preview.TEXTURE = "textures/entity/yasu_ride/suv_white.png"
        scene = preview.render_suv(rp, None)
    jobs = list(scene.images.values())
    for job, pixels in zip(jobs, preview.rasterize_all(jobs, workers=len(jobs)), strict=True):
        preview.write_png(out / f"{paint}-{job.name}", job.width, job.height, pixels)
    if paint == "khaki":
        # Both loaders expose the parked SUV through the daylight exterior job.
        parked = scene.images["suv-front-left.png"]

# The renderer mirrors exported geometry across x before projecting it.
eye, = preview.mirror([eye])
width, height = 640, 480
jobs = []
for name, direction in driver_views.items():
    target = tuple(a + b for a, b in zip(eye, direction, strict=True))
    camera = preview.Camera.looking_at(eye, target)
    fit = preview.PhotoScreenFit.for_fov(camera, 70, height)
    # The vertical FOV sets the scale. Shift only the horizontal centre for 4:3.
    fit = replace(fit, off_x=width * preview.SUPERSAMPLE / 2)
    jobs.append(replace(parked, name=name, to_screen=fit, width=width, height=height,
                        layers=[], bloom={}))
for job, pixels in zip(jobs, preview.rasterize_all(jobs, workers=len(jobs)), strict=True):
    preview.write_png(out / job.name, job.width, job.height, pixels)
"""
    subprocess.run(["python3", "-I", "-c", code, out.resolve(), json.dumps((eye, SUV_DRIVER_VIEWS))],
                   cwd=tree, check=True)
    return sorted(out.glob("*.png"))


def _render_camper(tree: Path, out: Path) -> list[Path]:
    code = """
import json, sys
from pathlib import Path
sys.path.insert(0, "tools")
import vehicle_compare as compare
import render_preview as preview

out = Path(sys.argv[1])
views = json.loads(sys.argv[2])
geo, texture = preview.load_camper_scene(compare.RP_PATH)
ranges = compare._load_camper_areas(Path.cwd())
for name, (areas, pose, turned) in views.items():
    view_geo = compare.keep_areas(geo, ranges, areas)
    if turned:
        view_geo = preview.static_pose(view_geo, {
            "bones": {bone: {"rotation": [0, degrees, 0]} for bone, degrees in turned},
        })
    pose["view"] = tuple(pose["view"])
    if pose["screen_up"] is not None:
        pose["screen_up"] = tuple(pose["screen_up"])
    job = preview.render_camper_poses(view_geo, texture, {name: pose})[name]
    pixels, = preview.rasterize_all([job], workers=1)
    preview.write_png(out / name, job.width, job.height, pixels)
"""
    subprocess.run(["python3", "-I", "-c", code, out.resolve(), json.dumps(CAMPER_VIEWS)],
                   cwd=tree, check=True)
    return [out / name for name in CAMPER_VIEWS]


def _boat_area_counts(tree: Path) -> dict[str, AreaCount]:
    code = """
import json, sys
from collections import Counter
sys.path.insert(0, ".")
from sportsboat_export import GROUPS, plate_export
from sportsboat_model import build_cubes

counts = Counter(dict.fromkeys(GROUPS, 0))
counts.update(plate_export.source_cube(cube).group for cube in build_cubes())
if "console" not in GROUPS:
    # The passenger console uses its own source tag within the helm assembly.
    counts["helm"] += counts.pop("console", 0)
print(json.dumps(counts))
"""
    counts = subprocess.check_output(["python3", "-I", "-c", code], cwd=tree / "tools")
    return {area: AreaCount(count) for area, count in json.loads(counts).items()}


def _render_boat(tree: Path, out: Path) -> list[Path]:
    code = """
import json, sys
from pathlib import Path

renderer_tools, rp, out = map(Path, sys.argv[1:4])
sys.path.insert(0, str(renderer_tools))
import render_preview as preview

paints, views = json.loads(sys.argv[4])
for paint in paints:
    scene = preview.render_boat(rp, None, paint=paint)
    jobs = [scene.images[name] for name in views.values()]
    for view, job, pixels in zip(views, jobs, preview.rasterize_all(jobs, workers=len(jobs)), strict=True):
        preview.write_png(out / f"{paint}-{view}.png", job.width, job.height, pixels)
"""
    subprocess.run(
        ["python3", "-I", "-c", code, Path(__file__).resolve().parent, (tree / RP_PATH).resolve(),
         out.resolve(), json.dumps((BOAT_PAINTS, BOAT_VIEWS))],
        check=True,
    )
    return [out / f"{paint}-{view}.png" for paint in BOAT_PAINTS for view in BOAT_VIEWS]


def _legacy_suv_counts(tree):
    geo = json.loads((tree / RP_PATH / preview.GEOMETRY).read_text())["minecraft:geometry"][0]
    return {"single atlas": AreaCount(sum(len(b.get("cubes", [])) for b in geo["bones"]))}


TARGETS: dict[str, CompareTarget] = {
    "suv": CompareTarget(
        "suv", "gen_suv_plate.py", ("suv", "suv_paint", "suv_lit", "suv_glass"),
        _suv_area_counts, _render_suv, "suv*.png",
        show_pass_totals=True,
        # The historical revision supplies its own generator and preview loader.
        previous=CompareTarget("suv", "gen_model.py", ("suv",), _legacy_suv_counts, _render_suv, "suv*.png"),
        uses_previous=lambda tree: "suv_paint" not in (tree / RP_PATH / "entity/yasu_ride/suv.ce.json").read_text(),
    ),
    "scooter": CompareTarget(
        "scooter", SCOOTER_GENERATOR, ("scooter", "scooter_paint", "scooter_lit"),
        _scooter_area_counts, _render_scooter, "scooter_*.png",
    ),
    "camper": CompareTarget(
        "camper", "gen_camper.py", ("camper", "camper_lit"),
        _camper_area_counts, _render_camper, "camper*.png", sort_areas=False, show_pass_totals=True,
    ),
    "sportsboat": CompareTarget(
        "sportsboat", "gen_sportsboat.py", ("sportsboat", "sportsboat_paint", "sportsboat_lit"),
        _boat_area_counts, _render_boat, "sportsboat*.png", show_pass_totals=True,
    ),
}


def _generate(tree: Path, target: CompareTarget) -> None:
    subprocess.run(["python3", "-I", tree / "tools" / target.generator, tree / target.pack],
                   cwd=tree, check=True)


def _generate_current(root: Path, target: CompareTarget) -> None:
    if target.texture_glob is None:
        _generate(root, target)
        return
    paths = subprocess.check_output(
        ["git", "ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--",
         f":(glob){target.pack / target.textures / target.texture_glob}"], cwd=root,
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
            base_target = target
            if target.previous and target.uses_previous and target.uses_previous(base):
                base_target = target.previous
            _generate(base, base_target)
            _generate_current(root, target)
            render_options = {}
            if target.kind == "suv":
                geometry = json.loads((root / target.pack / preview.GEOMETRY).read_text(encoding="utf-8"))
                render_options["eye"] = driver_eye(geometry["minecraft:geometry"][0])
            left, right = scratch / "left", scratch / "right"
            left.mkdir()
            right.mkdir()
            base_images = {path.name: path for path in base_target.render(base, left, **render_options)}
            head_images = {path.name: path for path in target.render(root, right, **render_options)}
            if base_images.keys() != head_images.keys():
                raise ValueError("The base and current renders must have the same image names")
            out.mkdir(parents=True, exist_ok=True)
            counts_path = out / "counts.md"
            counts_path.unlink(missing_ok=True)
            for name, path in base_images.items():
                side_by_side(path, head_images[name], out / name)
            base_counts = _measure(base, base_target)
            if base_target is not target:
                base_counts = base_counts._replace(passes={
                    name: base_counts.passes.get(name, PassCounts(0, 0, (0, 0))) for name in target.pass_names
                })
            head_counts = _measure(root, target)
            counts_path.write_text(counts_table(target, base_counts, head_counts), encoding="utf-8")
        finally:
            if (base / ".git").is_file():
                subprocess.run(["git", "worktree", "remove", "--force", base], cwd=root, check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
