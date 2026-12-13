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


RP_PATH = Path("packs/yasu_ride_rp")
TEXTURE_PATH = Path("textures/entity/yasu_ride")


class CompareTarget(NamedTuple):
    kind: str
    generator: str
    pass_names: tuple[str, ...]
    area_counts: Callable[[Path], Mapping[str, AreaCount]]
    render: Callable[[Path, Path], list[Path]]
    texture_glob: str | None = None
    pack: Path = RP_PATH
    models: Path = Path("models/entity/yasu_ride")
    textures: Path = TEXTURE_PATH
    previous: "CompareTarget | None" = None


class RevisionCounts(NamedTuple):
    areas: Mapping[str, AreaCount]
    passes: dict[str, PassCounts]
    texture_bytes: int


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
    rp = tree / target.pack
    passes = {}
    for name in target.pass_names:
        path = rp / target.models / f"{name}.geo.json"
        geo = json.loads(path.read_text(encoding="utf-8"))["minecraft:geometry"][0]
        cubes = [cube for bone in geo["bones"] for cube in bone.get("cubes", [])]
        desc = geo["description"]
        faces = sum(len(cube["uv"]) if isinstance(cube["uv"], dict) else 6 for cube in cubes)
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


PROBE_RP = Path("packs/yasu_ride_test_rp")
PROBE_MODELS = Path("models/entity/yasu_ride_test")
PROBE_TEXTURES = Path("textures/yasu_ride_test")


def _suv_area_counts(tree: Path) -> dict[str, AreaCount]:
    # The first comparison spans the pilot rename. Map its quarter labels onto the new areas.
    code = """
import sys, json
from collections import Counter
sys.path.insert(0, ".")
import suv_plate_model as model
if hasattr(model, "build_car"):
    counts = Counter(dict.fromkeys(model.AREA_ORDER, 0))
    counts.update(tag.area for tag in model.build_car()[1])
else:
    areas = {"wheel_fl": "wheels", "door_fl": "doors", "fender_fl": "body", "headlight_l": "lamps"}
    counts = Counter(areas[tag.area] for tag in model.build_pilot()[1])
print(json.dumps(counts))
"""
    counts = subprocess.check_output(["python3", "-I", "-c", code], cwd=tree / "tools")
    return {area: AreaCount(count) for area, count in json.loads(counts).items()}


def _suv_pose(model, pose, flight, turns):
    layers = []
    for part in model.layers:
        bones = []
        for bone in part.geometry["bones"]:
            name = bone["name"]
            if name.startswith(("glow_", "arm_")) and not flight:
                continue
            if name == "rear_glass" and not (flight or pose["submarine"]):
                continue
            if (name == "windows_sealed" or name.startswith(("prop_", "sub_arm_"))) and not pose["submarine"]:
                continue
            if pose["lamps"] and name in preview.SUV_LIT_BONES and part.layer.shading != "lit":
                continue
            if pose["submarine"] and name in turns:
                rotation, offset = turns[name]
                # A translated pivot and translated cubes rotate together around the moved axle.
                def moved(point):
                    return [v + delta for v, delta in zip(point, offset)]
                cubes = [{**c, "origin": moved(c["origin"]), "pivot": moved(c.get("pivot", [0, 0, 0]))}
                         for c in bone["cubes"]]
                bone = {**bone, "pivot": moved(bone["pivot"]), "rotation": preview.game_turn(rotation),
                        "cubes": cubes}
            bones.append(bone)
        texture = part.texture
        if part.layer.shading == "lit":
            # entity_emissive encodes full brightness as alpha zero. The
            # preview collector expects opacity, including on the pilot lens.
            texture = [[(r, g, b, 255 - a) for r, g, b, a in row] for row in texture]
        if pose["lamps"] and part.layer.shading == "lit":
            # The probe's entity_emissive alpha marks glow, so even alpha-zero RGB is visible.
            texture = [[(*pixel[:3], 255) for pixel in row] for row in part.texture]
        layers.append(part._replace(geometry={**part.geometry, "bones": bones}, texture=texture))
    return preview.Model(tuple(layers)).collect(pose, flight=flight)


def _render_suv_plate(tree: Path, out: Path) -> list[Path]:
    stem = "suv_plate" if (tree / "tools/gen_suv_plate.py").exists() else "suv_pilot"
    probe = tree / PROBE_RP / "animations/yasu_ride_test/suv_plate.anim.json"
    animations = json.loads((probe if probe.exists() else tree / "tools/templates/suv.anim.json").read_text())
    animations["animations"] = {name.replace("yasu_ride_test.suv_plate.", "yasu_ride.suv."): clip
                                for name, clip in animations["animations"].items()}
    folded = preview.build_flight_pose(animations, "animation.yasu_ride.suv.wheels_folded",
                                       lift=preview.SUV_FLIGHT_LIFT)
    turns = preview.submerged_parts(animations)

    def layer(suffix, texture, shading):
        return preview.PassLayer(str(PROBE_MODELS / f"{stem}{suffix}.geo.json"),
                                 str(PROBE_TEXTURES / f"{stem}_{texture}.png"), shading)

    paths = []
    white = next(dye for dye in preview.dye_palette.DYES if dye.name == "white")
    for paint, dye in (("khaki", None), ("white", white)):
        model = preview.load_pass_model(tree / PROBE_RP, (
            layer("", "fixed", "opaque"), layer("_paint", "paint" if dye else "khaki", "tinted"),
            layer("_glass", "glass", "blend"), layer("_lit", "lit", "lit"),
        ), dye)
        scenes = []
        views = []
        for filename, pose in preview.POSES.items():
            flight = folded if pose["hover"] else None
            polygons, glass = _suv_pose(model, pose, flight, turns)
            ground = preview.ground_layers(polygons, pose, 0, flight=flight)
            quads = [q for q, _, _ in polygons + glass]
            camera = preview.Camera([p for quad in quads for p in quad], pose["view"])
            views.append((camera, quads))
            scenes.append((f"{paint}-{filename}", polygons, ground, glass))
        jobs = [preview.RasterJob(name, polygons, ground, screen, preview.WIDTH, preview.HEIGHT,
                                  None, preview.BLOOM, glass)
                for (name, polygons, ground, glass), screen in zip(scenes, preview.fit_views(views))]
        for job, pixels in zip(jobs, preview.rasterize_all(jobs, workers=len(jobs)), strict=True):
            preview.write_png(out / job.name, job.width, job.height, pixels)
            paths.append(out / job.name)
    return paths


def _probe_target(stem):
    return CompareTarget("suv_plate", f"gen_{stem}.py",
                         tuple(stem + suffix for suffix in ("", "_paint", "_lit", "_glass")),
                         _suv_area_counts, _render_suv_plate, f"{stem}_*.png",
                         PROBE_RP, PROBE_MODELS, PROBE_TEXTURES)


TARGETS: dict[str, CompareTarget] = {
    "suv_plate": _probe_target("suv_plate")._replace(previous=_probe_target("suv_pilot")),
    "scooter": CompareTarget(
        "scooter", SCOOTER_GENERATOR, ("scooter", "scooter_paint", "scooter_lit"),
        _scooter_area_counts, _render_scooter, "scooter_*.png",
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
            if target.previous and not (base / "tools" / target.generator).exists():
                base_target = target.previous
            _generate(base, base_target)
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
            base_counts = _measure(base, base_target)
            if base_target is not target:
                renamed = {new: base_counts.passes[old] for new, old in
                           zip(target.pass_names, base_target.pass_names, strict=True)}
                base_counts = base_counts._replace(passes=renamed)
            head_counts = _measure(root, target)
            counts_path.write_text(counts_table(target, base_counts, head_counts), encoding="utf-8")
        finally:
            if (base / ".git").is_file():
                subprocess.run(["git", "worktree", "remove", "--force", base], cwd=root, check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
