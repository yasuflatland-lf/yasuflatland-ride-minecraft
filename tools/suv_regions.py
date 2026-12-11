"""Build render passes from the frozen SUV's swatches and painted regions."""

from collections.abc import Sequence
from dataclasses import dataclass
from enum import Enum
from functools import cache
from pathlib import Path
from typing import NamedTuple

from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
geometry_passes = load_tool("geometry_passes")
region_atlas = load_tool("region_atlas")
snapshot = load_tool("suv_snapshot")
texture_io = load_tool("texture_io")
mer = load_tool("mer")
read_png_bytes = load_tool("render_preview").read_png_bytes

SnapshotCube = snapshot.SnapshotCube
SnapshotFace = snapshot.SnapshotFace
Image = region_atlas.AtlasImage

TEXELS_PER_PIXEL = 4
SPIKE_PAINT = 0x7F97A6

_DYE_RGB = SPIKE_PAINT.to_bytes(3, "big")
_LAMP_BONES = {"headlights", "tail_lights"}
# The spike-to-game X reflection exchanges the two X-facing sides.
_FACE_AXES = {
    "px": ("west", 2, 1), "nx": ("east", 2, 1),
    "py": ("up", 0, 2), "ny": ("down", 0, 2),
    "pz": ("south", 0, 1), "nz": ("north", 0, 1),
}


class _Material(Enum):
    FIXED = "suv"
    PAINT = "suv_paint"
    LIT = "suv_lit"


class Swatch(NamedTuple):
    color: int
    roughness: float
    metalness: float
    emissive: int

    @property
    def family(self) -> str:
        return "body" if self.color == SPIKE_PAINT else "fixed"

    @property
    def mer(self) -> mer.Mer:
        return mer.Mer(round(self.metalness * 255), max(self.emissive.to_bytes(3, "big")),
                       round(self.roughness * 255))

    @property
    def name(self) -> str:
        return f"swatch_{self.color:06x}_{self.roughness}_{self.metalness}_{self.emissive:06x}"


@cache
def _swatch(color, roughness, metalness, emissive):
    return Swatch(color, roughness, metalness, emissive)


def swatch_of(face: SnapshotFace) -> Swatch:
    return _swatch(face.color, face.roughness, face.metalness, face.emissive)


def _target_size(image, face_size_px):
    return tuple(min(side, max(1, round(length * TEXELS_PER_PIXEL)))
                 for side, length in zip((image.width, image.height), face_size_px, strict=True))


def _box_spans(source, target):
    for i in range(target):
        start, end = i * source, (i + 1) * source
        yield [(j, min(end, (j + 1) * target) - max(start, j * target))
               for j in range(start // target, (end + target - 1) // target)]


def _box_filter(image, size):
    if (image.width, image.height) == size:
        return image
    width, height = size
    x_spans = tuple(_box_spans(image.width, width))
    rgba = bytearray()
    for rows in _box_spans(image.height, height):
        for columns in x_spans:
            red = green = blue = alpha = 0
            for y, row_weight in rows:
                for x, column_weight in columns:
                    start = (y * image.width + x) * 4
                    r, g, b, a = image.pixels[start:start + 4]
                    weight = a * row_weight * column_weight
                    red += r * weight
                    green += g * weight
                    blue += b * weight
                    alpha += weight
            # Weight RGB by coverage so clear PNG borders cannot darken a cutout.
            rgb = (round(red / alpha), round(green / alpha), round(blue / alpha)) if alpha else (0, 0, 0)
            rgba.extend((*rgb, round(alpha / (image.width * image.height))))
    return Image(width, height, bytes(rgba))


def resample_region(path: Path, face_size_px: tuple[float, float]) -> Image:
    image = Image(*read_png_bytes(path))
    return _box_filter(image, _target_size(image, face_size_px))


class _Sample(NamedTuple):
    region: region_atlas.Region
    finish: mer.Mer
    visible: bool


class _PassPlan(NamedTuple):
    material: _Material
    faces: dict[tuple[int, str], str]
    samples: dict[str, _Sample]

    def add(self, index, side, name, image, finish):
        if name not in self.samples:
            region = region_atlas.Region(
                name, image.width, image.height, self.material,
                texture_io.texel_reader(image.width, image.pixels))
            self.samples[name] = _Sample(region, finish, any(image.pixels[3::4]))
        self.faces[index, side] = name

    def paint_pixels(self, packed, dye):
        """Build one dye variant from the paint mask's exact source colour."""
        if self.material != _Material.PAINT:
            raise ValueError("Dye variants require a paint pass")
        rgb = bytes(dye.body)
        pixels = bytearray(packed.pixels)
        for start in range(0, len(pixels), 4):
            if pixels[start + 3] and pixels[start:start + 3] == _DYE_RGB:
                pixels[start:start + 3] = rgb
        return bytes(pixels)

    def mer_pixels(self, packed):
        """Return the fixed or lit companion, or the uniform paint finish."""
        if self.material == _Material.PAINT:
            return mer.DIELECTRIC_PAINT
        width, height = packed.layout.size
        pixels = bytearray(bytes(mer.MER_OFF.rgba()) * (width * height))
        for region in packed.layout.regions:
            placement = packed.layout.placement(region.name)
            row = bytes(self.samples[region.name].finish.rgba()) * region.width
            for y in range(placement.y, placement.y + region.height):
                start = (y * width + placement.x) * 4
                pixels[start:start + len(row)] = row
        return bytes(pixels)


@dataclass(frozen=True)
class RegionPlan:
    fixed: _PassPlan
    paint: _PassPlan
    lit: _PassPlan


def _split_dye(image):
    fixed = bytearray(image.pixels)
    paint = bytearray(len(fixed))
    for start in range(0, len(fixed), 4):
        if fixed[start + 3] and fixed[start:start + 3] == _DYE_RGB:
            paint[start:start + 4] = fixed[start:start + 4]
            fixed[start:start + 4] = b"\0" * 4
    layers = ((_Material.FIXED, fixed), (_Material.PAINT, paint))
    visible = {material: Image(image.width, image.height, bytes(pixels))
               for material, pixels in layers if any(pixels[3::4])}
    return visible or {_Material.FIXED: image}


def plan(cubes: Sequence[SnapshotCube]) -> RegionPlan:
    passes = {material: _PassPlan(material, {}, {}) for material in _Material}

    @cache
    def image_layers(map_id, lit):
        path = snapshot.TEMPLATE_DIR / "regions" / f"{map_id}.png"
        image = Image(*read_png_bytes(path))
        return {_Material.LIT: image} if lit else _split_dye(image)

    @cache
    def resized(map_id, material, size):
        image = image_layers(map_id, material == _Material.LIT)[material]
        return _box_filter(image, size)

    for index, cube in enumerate(cubes):
        lit = (cube.bone in _LAMP_BONES or cube.bone.startswith("glow_") or cube.bone == "glow"
               or any(face and face.emissive for face in cube.faces))
        for face in cube.faces:
            if face is None:
                continue
            side, u_axis, v_axis = _FACE_AXES[face.face]
            swatch = swatch_of(face)
            if face.map is None:
                material = _Material.LIT if lit else (
                    _Material.PAINT if swatch.family == "body" else _Material.FIXED)
                rgba = swatch.color.to_bytes(3, "big") + bytes((round(face.opacity * 255),))
                passes[material].add(index, side, f"{swatch.name}_{rgba[3]}",
                                     Image(1, 1, rgba), swatch.mer)
                continue
            for material, image in image_layers(face.map, lit).items():
                size = _target_size(image, (cube.size[u_axis], cube.size[v_axis]))
                name = f"region_{face.map}_{size[0]}x{size[1]}_{swatch.name}"
                passes[material].add(index, side, name, resized(face.map, material, size), swatch.mer)
    return RegionPlan(*(passes[material] for material in _Material))


def build_atlases(plan: _PassPlan, cubes: Sequence[SnapshotCube],
                  rules: atlas_passes.AtlasRules) -> atlas_passes.AtlasPass:
    """Build one of the fixed, paint or lit plans against the original cube sequence."""
    identifier = f"geometry.yasu_ride.{plan.material.value}"
    bones = {}
    used = {}
    lit = plan.material == _Material.LIT
    for index, cube in enumerate(cubes):
        bone = bones.setdefault(cube.bone, {"name": cube.bone, "cubes": []})
        game_cube = snapshot.to_game_cube(cube)
        bone["cubes"].append(game_cube)
        game_cube["uv"] = {}
        for face in cube.faces:
            if face is None:
                continue
            side = _FACE_AXES[face.face][0]
            name = plan.faces.get((index, side))
            if name is None:
                continue
            sample = plan.samples[name]
            region = sample.region
            game_cube["uv"][side] = region_atlas.RegionFace(
                {"uv": [0, 0], "uv_size": [region.width, region.height]}, name)
            if lit or sample.visible:
                used[name] = region
    if not used:
        return atlas_passes.AtlasPass(None, region_atlas.Layout((), (0, 0), {}), b"")

    geometry = {"description": {"identifier": identifier}, "bones": list(bones.values())}

    def keep(_bone, cube, side):
        return cube["uv"][side].region in used

    def share_key(region):
        configured = rules.share_key(region) if rules.share_key else None
        finish = mer.DIELECTRIC_PAINT if plan.material == _Material.PAINT else plan.samples[region.name].finish
        return configured, finish

    selected = geometry_passes.select_faces(geometry, geometry_passes.PassSpec(identifier, keep))
    layout = atlas_passes.pack_regions(used.values(), rules._replace(share_key=share_key))
    for bone in selected["bones"]:
        for cube in bone["cubes"]:
            for face in cube["uv"].values():
                atlas_passes.relocate_face(region_atlas.UvRect.of(face), used[face.region], layout, face)
    if plan.material == _Material.PAINT:
        # Paint has a uniform finish, so its second pack can share the sampled
        # rectangles without retaining the individual source materials.
        image = Image(*layout.size, region_atlas.render_atlas(layout))
        sharing = rules._replace(share_key=rules.share_key or (lambda region: region.material))
        layout = atlas_passes.share_regions(selected, layout, image, sharing, plan.material)
    return atlas_passes.finish_pass(selected, layout, rules)
