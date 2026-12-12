"""Build render passes from the frozen SUV's swatches and painted regions."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from enum import Enum
from fnmatch import fnmatchcase
from functools import cache
from pathlib import Path
from typing import NamedTuple

from tool_loader import load_tool

atlas_passes = load_tool("atlas_passes")
region_atlas = load_tool("region_atlas")
snapshot = load_tool("suv_snapshot")
texture_io = load_tool("texture_io")
mer = load_tool("mer")
read_png_bytes = load_tool("render_preview").read_png_bytes

SnapshotCube = snapshot.SnapshotCube
SnapshotFace = snapshot.SnapshotFace
Image = region_atlas.AtlasImage

TEXELS_PER_PIXEL = 4
LAMP_TEXELS_PER_PIXEL = 3
# Glossy dielectric clearcoat for the SUV paint pass. Roughness 16 matches the sports boat hull, which shows a
# daylight highlight on device; the shared scooter paint finish (roughness 90) is a separate constant in mer.py.
SUV_PAINT_MER = mer.Mer(0, 0, 16)
# The lit pass uses entity_emissive: alpha 0 is full-bright and opaque, alpha 255 is an ordinary opaque
# texel, and no alpha can be clear. A lamp face with clear texels is left to a lens cube instead (ADR 0214).
LAMP_GLOW_ALPHA = 0
CLEAR_ALPHA = 128
# A lit lens is the lamp's own colour moved this far toward white, so the grey rim reads as a bright lamp.
LENS_GAIN = 0.6
SPIKE_PAINT = 0x7F97A6

_DYE_RGB = SPIKE_PAINT.to_bytes(3, "big")
_LAMP_BONES = {"headlights", "tail_lights"}
# The mirrored spike +x faces reach the game minimum x side (east).
_FACE_AXES = {
    "px": ("east", 2, 1), "nx": ("west", 2, 1),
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
        r, g, b = self.color.to_bytes(3, "big")
        # The shell uses muted blue-grey tints for painted metal and its bevels.
        painted = 85 <= r < g < b and 0.72 <= r / b <= 0.85 and 0.88 <= g / b <= 0.96
        return "body" if painted else "fixed"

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


def _target_size(image, face_size_px, density=TEXELS_PER_PIXEL):
    return tuple(min(side, max(1, round(length * density)))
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
    relief: object = None


class _PassPlan(NamedTuple):
    material: _Material
    faces: dict[tuple[int, str], str]
    samples: dict[str, _Sample]

    def add(self, index, side, name, image, finish, relief=None):
        if name not in self.samples:
            region = region_atlas.Region(
                name, image.width, image.height, self.material,
                texture_io.texel_reader(image.width, image.pixels))
            self.samples[name] = _Sample(region, finish, any(image.pixels[3::4]), relief)
        self.faces[index, side] = name

    def visible_counts(self):
        visible = [(cube, side) for (cube, side), name in self.faces.items() if self.samples[name].visible]
        return len(visible), len({cube for cube, _ in visible})

    def paint_pixels(self, packed, dye):
        """Replace the source pigment while carrying its sampled highlights and shadows."""
        if self.material != _Material.PAINT:
            raise ValueError("Dye variants require a paint pass")
        pixels = bytearray(packed.pixels)
        for start in range(0, len(pixels), 4):
            if pixels[start + 3]:
                pixels[start:start + 3] = bytes(
                    min(255, round(channel * target / reference))
                    for channel, target, reference in zip(
                        pixels[start:start + 3], dye.body, _DYE_RGB, strict=True))
        return bytes(pixels)

    def mer_pixels(self, packed):
        """Return the fixed or lit companion, or the uniform paint finish."""
        if self.material == _Material.PAINT:
            return SUV_PAINT_MER
        return self.companion(packed, lambda sample: sample.finish,
                              mer.MER_OFF.rgba())

    def companion(self, packed, select, default):
        regions = []
        for region in packed.layout.regions:
            value = select(self.samples[region.name])
            if isinstance(value, mer.Mer):
                value = value.rgba()
            pixel = value if callable(value) else lambda _x, _y, color=value or default: color
            regions.append(region_atlas.Region(region.name, region.width, region.height,
                                              region.material, pixel))
        layout = region_atlas.Layout(regions, packed.layout.size, {
            region.name: packed.layout.placement(region.name) for region in regions
        })
        return region_atlas.render_atlas(layout)


@dataclass(frozen=True)
class RegionPlan:
    fixed: _PassPlan
    paint: _PassPlan
    lit: _PassPlan
    # Lamp faces whose cut-out shape the lit pass cannot draw, as (cube index, colour of the lit lens).
    lenses: tuple[tuple[int, int], ...] = ()


def _tinted_layers(image, swatch, opacity, lamp, fixed_only=False):
    tint = swatch.color.to_bytes(3, "big")
    pixels = bytearray(image.pixels)
    for start in range(0, len(pixels), 4):
        for axis, channel in enumerate(tint):
            pixels[start + axis] = round(pixels[start + axis] * channel / 255)
        pixels[start + 3] = round(pixels[start + 3] * opacity)
    image = Image(image.width, image.height, bytes(pixels))
    if fixed_only:
        return {_Material.FIXED: image}
    if lamp:
        return {_Material.FIXED: image, _Material.LIT: image}
    if swatch.family == "body":
        return {_Material.PAINT: image}

    # Some plates carry their paint directly on a white material. Keep their
    # dark trim in the fixed pass and dye the printed body colours.
    paint = bytearray(len(pixels))
    for i in range(0, len(pixels), 4):
        rgb = int.from_bytes(pixels[i:i + 3], "big")
        if pixels[i + 3] and _swatch(rgb, 0, 0, 0).family == "body":
            paint[i:i + 4] = pixels[i:i + 4]
            pixels[i:i + 4] = b"\0" * 4
    return {material: Image(image.width, image.height, bytes(layer))
            for material, layer in ((_Material.FIXED, pixels), (_Material.PAINT, paint))
            if any(layer[3::4])}

def plan(cubes: Sequence[SnapshotCube], density=TEXELS_PER_PIXEL, paint_density=None,
         maps: Mapping[str, Image] | None = None,
         bone_paint_density: Mapping[str, float] | None = None) -> RegionPlan:
    passes = {material: _PassPlan(material, {}, {}) for material in _Material}
    maps = maps or {}

    @cache
    def read_map(map_id):
        if map_id in maps:
            return maps[map_id]
        path = snapshot.TEMPLATE_DIR / "regions" / f"{map_id}.png"
        return Image(*read_png_bytes(path))

    @cache
    def layers_of(map_id, swatch, opacity, lamp):
        return _tinted_layers(read_map(map_id), swatch, opacity, lamp, fixed_only=map_id in maps)

    @cache
    def resized(map_id, swatch, opacity, lamp, material, size):
        return _box_filter(layers_of(map_id, swatch, opacity, lamp)[material], size)

    lenses = []
    for index, cube in enumerate(cubes):
        switched = cube.bone in _LAMP_BONES
        # The unlit lamp interior keeps the lamp's resolution and fixed finish but is never switched.
        lamp = switched or "headlights" in cube.groups
        for face in cube.faces:
            if face is None:
                continue
            side, u_axis, v_axis = _FACE_AXES[face.face]
            swatch = swatch_of(face)
            fixed_finish = replace(swatch.mer, emissive=0)
            if face.map is None:
                color = swatch.color.to_bytes(3, "big")
                opacity = round(face.opacity * 255)
                material = _Material.PAINT if swatch.family == "body" and not lamp else _Material.FIXED
                passes[material].add(index, side, f"{swatch.name}_{opacity}",
                                     Image(1, 1, color + bytes((opacity,))), fixed_finish)
                if switched:
                    alpha = LAMP_GLOW_ALPHA if swatch.emissive and opacity >= CLEAR_ALPHA else 255
                    finish = mer.MER_LIT if alpha == LAMP_GLOW_ALPHA else mer.MER_OFF
                    passes[_Material.LIT].add(index, side, f"{swatch.name}_{opacity}_lit",
                                              Image(1, 1, color + bytes((alpha,))), finish)
                continue
            layers = layers_of(face.map, swatch, face.opacity, lamp)
            for material, image in layers.items():
                if material == _Material.LIT and not switched:
                    continue
                pixel_density = (paint_density or density) if material == _Material.PAINT else density
                if material == _Material.PAINT and bone_paint_density:
                    pixel_density = bone_paint_density.get(cube.bone, pixel_density)
                if lamp:
                    pixel_density = max(pixel_density, LAMP_TEXELS_PER_PIXEL)
                size = ((image.width, image.height) if face.map in maps
                        else _target_size(image, (cube.size[u_axis], cube.size[v_axis]), pixel_density))
                name = f"region_{face.map}_{size[0]}x{size[1]}_{swatch.name}_{face.opacity}"
                finish = fixed_finish
                sample = resized(face.map, swatch, face.opacity, lamp, material, size)
                if material == _Material.LIT:
                    alphas = sample.pixels[3::4]
                    if any(a < CLEAR_ALPHA for a in alphas):
                        opaque = [i for i, a in enumerate(alphas) if a >= CLEAR_ALPHA]
                        channels = [round((mean := sum(sample.pixels[i * 4 + c] for i in opaque) / len(opaque))
                                          + (255 - mean) * LENS_GAIN) for c in range(3)]
                        lenses.append((index, int.from_bytes(bytes(channels), "big")))
                        continue
                    glow = LAMP_GLOW_ALPHA if swatch.emissive else 255
                    sample = Image(*size, b"".join(sample.pixels[i:i + 3] + bytes((glow,))
                                                   for i in range(0, len(sample.pixels), 4)))
                    finish = mer.MER_LIT if swatch.emissive else mer.MER_OFF
                    name += "_lit"
                passes[material].add(index, side, name, sample, finish)
    return RegionPlan(*(passes[material] for material in _Material), tuple(lenses))


def binarize_alpha(packed: atlas_passes.AtlasPass, exempt_bones: Sequence[str]) -> atlas_passes.AtlasPass:
    """Cut an alpha-tested atlas at CLEAR_ALPHA: alpha >= 128 becomes 255 and the rest becomes clear black.

    The engine's discard threshold for entity_alphatest is not documented, and a device screenshot showed
    faint panel-line decals (alpha 1 to 127 after the box filter) drawn as opaque black blotches. A binary
    atlas draws the same faces on any threshold. Texels sampled by a face of an exempt bone, whose material
    reads alpha as tint or emissiveness, keep their alpha; sharing one with an alpha-tested face is an error.
    """
    if packed.geometry is None:
        return packed
    width = packed.layout.size[0]
    sampled = {True: set(), False: set()}
    for bone in packed.geometry["minecraft:geometry"][0]["bones"]:
        exempt = any(fnmatchcase(bone["name"], pattern) for pattern in exempt_bones)
        for cube in bone.get("cubes", ()):
            for face in cube["uv"].values():
                rect = region_atlas.UvRect.of(face).texels()
                sampled[exempt].update((x, y) for y in range(rect.y0, rect.y1) for x in range(rect.x0, rect.x1))
    if shared := sampled[True] & sampled[False]:
        raise ValueError(f"{len(shared)} texels are sampled by both an exempt and an alpha-tested face")
    pixels = bytearray(packed.pixels)
    for start in range(0, len(pixels), 4):
        if divmod(start // 4, width)[::-1] in sampled[True]:
            continue
        if pixels[start + 3] >= CLEAR_ALPHA:
            pixels[start + 3] = 255
        elif pixels[start + 3]:
            pixels[start:start + 4] = bytes(4)
    return packed._replace(pixels=bytes(pixels))


def build_atlases(plan: _PassPlan, cubes: Sequence[SnapshotCube],
                  rules: atlas_passes.AtlasRules) -> atlas_passes.AtlasPass:
    bones = {}
    for cube in cubes:
        bone = bones.setdefault(cube.bone, {"name": cube.bone, "cubes": []})
        bone["cubes"].append({**snapshot.to_game_cube(cube),
                              "uv": {_FACE_AXES[face.face][0]: None for face in cube.faces if face}})
    # Preserve the input indices even when source bones are interleaved.
    indices = {}
    for index, cube in enumerate(cubes):
        indices.setdefault(cube.bone, []).append(index)
    geometry = {"description": {}, "bones": list(bones.values())}
    return pack_geometry(plan, geometry, indices, rules)


def pack_geometry(plan, geometry, indices, rules, *, align_swatches=False):
    """Assign planned samples to the supplied geometry and pack the pass."""
    identifier = f"geometry.yasu_ride.{plan.material.value}"
    geometry = {**geometry, "description": {**geometry["description"], "identifier": identifier}}
    bones = []
    used = {}
    for bone in geometry["bones"]:
        cubes = []
        for index, cube in zip(indices.get(bone["name"], ()), bone.get("cubes", ()), strict=True):
            uv = {}
            for side, local in cube["uv"].items():
                if (name := plan.faces.get((index, side))) is None:
                    continue
                sample = plan.samples[name]
                if not sample.visible and plan.material != _Material.LIT:
                    continue
                region = sample.region
                if local is None:
                    # Reflect the Three.js local axes into Bedrock face coordinates.
                    flip_u = side in ("east", "up", "down")
                    flip_v = side == "up"
                    w, h = region.width, region.height
                    rect = {"uv": [w if flip_u else 0, h if flip_v else 0],
                            "uv_size": [-w if flip_u else w, -h if flip_v else h]}
                else:
                    rect = local
                uv[side] = region_atlas.RegionFace(rect, name)
                used[name] = region
            if uv:
                cubes.append({**cube, "uv": uv})
        bones.append({**bone, "cubes": cubes} if "cubes" in bone else bone.copy())
    if not used:
        return atlas_passes.AtlasPass(None, region_atlas.Layout((), (0, 0), {}), b"")

    def share_key(region):
        sample = plan.samples[region.name]
        return (SUV_PAINT_MER if plan.material == _Material.PAINT else sample.finish,
                sample.relief)

    selected = {**geometry, "bones": bones}
    rules = rules._replace(share_key=share_key)
    layout = (_pack_with_swatches(used, rules) if align_swatches
              else atlas_passes.pack_regions(used.values(), rules))
    for bone in bones:
        for cube in bone.get("cubes", []):
            for face in cube["uv"].values():
                region = used[face.region]
                tile = swatch_tile(region)
                rect = region_atlas.UvRect.of(face)
                if align_swatches and tile:
                    rect = region_atlas.UvRect(1, 1, 2, 2)
                atlas_passes.relocate_face(rect, region, layout, face)
    return atlas_passes.finish_pass(selected, layout, rules)


SWATCH_CELL = 4


def swatch_tile(region):
    return region.name.startswith("swatch_")


def _pack_with_swatches(used, rules):
    # An aligned four-texel footprint keeps flat colours intact through mip level two.
    detailed = [region for region in used.values() if not swatch_tile(region)]
    swatches = sorted(name for name, region in used.items() if swatch_tile(region))
    if not swatches:
        return atlas_passes.pack_regions(detailed, rules)
    layout = (atlas_passes.pack_regions(detailed, rules) if detailed
              else region_atlas.Layout((), (0, 0), {}))
    width, height = layout.size
    width = max(4, (width + 3) // 4 * 4)
    top = (height + 3) // 4 * 4
    columns = width // SWATCH_CELL
    placements = {region.name: layout.placement(region.name) for region in detailed}
    for i, name in enumerate(swatches):
        region = used[name]
        color = region.pixel(0, 0)
        used[name] = replace(region, width=SWATCH_CELL, height=SWATCH_CELL,
                             pixel=lambda _x, _y, pixel=color: pixel)
        placements[name] = region_atlas.Placement(i % columns * SWATCH_CELL,
                                                  top + i // columns * SWATCH_CELL)
    rows = (len(swatches) + columns - 1) // columns
    combined = region_atlas.Layout(tuple(used.values()), (width, top + rows * SWATCH_CELL), placements)
    combined._shared.update(layout._shared)
    return combined
