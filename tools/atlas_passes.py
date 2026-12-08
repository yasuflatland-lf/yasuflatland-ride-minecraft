"""Pack, filter and rejoin textured geometry passes."""

from collections.abc import Callable
from typing import NamedTuple

from tool_loader import load_tool

region_atlas = load_tool("region_atlas")
geometry_passes = load_tool("geometry_passes")
face_crop = load_tool("face_crop")


class AtlasRules(NamedTuple):
    gutter_px: int
    max_side: int
    share_key: Callable | None
    render_atlas: Callable[[region_atlas.Layout], bytes]
    audit: Callable[[region_atlas.Layout, bytes], list[str]]


class AtlasPass(NamedTuple):
    geometry: dict | None
    layout: region_atlas.Layout
    pixels: bytes


def rounded(value):
    if isinstance(value, float):
        return round(value, 3) + 0.0
    if isinstance(value, (list, tuple)):
        return [rounded(v) for v in value]
    if isinstance(value, dict):
        values = {k: rounded(v) for k, v in value.items()}
        if isinstance(value, region_atlas.RegionFace):
            return region_atlas.RegionFace(values, value.region, value.flip_x, value.flip_y)
        return values
    return value


def relocate_face(local, region, layout, face) -> None:
    local.to_atlas(layout.placement(region.name), region.width, region.height).apply(face)
    layout.bind_face(region.name, face)


def pack_regions(regions, rules: AtlasRules, *, shared=True) -> region_atlas.Layout:
    registry = region_atlas.RegionRegistry()
    for region in regions:
        registry.register(region)
    return region_atlas.pack(
        registry, gutter_px=rules.gutter_px, max_side=rules.max_side,
        share_key=rules.share_key if shared else None)


def finish_pass(geometry, layout, rules: AtlasRules, pixels=None) -> AtlasPass:
    geometry["description"].update(texture_width=layout.size[0], texture_height=layout.size[1])
    if pixels is None:
        pixels = rules.render_atlas(layout)
    errors = rules.audit(layout, pixels)
    if errors:
        raise ValueError(f"{geometry['description']['identifier']} atlas audit failed: " + "; ".join(errors))
    return AtlasPass({"format_version": "1.12.0", "minecraft:geometry": [geometry]}, layout, pixels)


def face_visibility(image, is_exempt_bone) -> Callable:
    visibility = {}

    def keep(bone, cube, name):
        if is_exempt_bone(bone):
            return True
        face = cube["uv"][name]
        uv = (*face["uv"], *face["uv_size"])
        if uv not in visibility:
            visibility[uv] = face_crop.is_visible(face, image)
        return visibility[uv]

    return keep


def visible_pass(geometry, is_visible) -> tuple[dict, set]:
    """Return the filtered geometry and id() values of input cubes that kept a face."""
    kept_cubes = set()

    def keep(bone, cube, name):
        if not is_visible(bone, cube, name):
            return False
        kept_cubes.add(id(cube))
        return True

    spec = geometry_passes.PassSpec(geometry["description"]["identifier"], keep)
    return geometry_passes.select_faces(geometry, spec), kept_cubes


def count_faces_and_cubes(geometry, keeps_face) -> tuple[int, int]:
    faces = cubes = 0
    for bone in geometry["bones"]:
        for cube in bone.get("cubes", []):
            count = sum(keeps_face(bone["name"], cube, side) for side in cube["uv"])
            faces += count
            cubes += count > 0
    return faces, cubes


def _sample_region(rect, image, material):
    x0, y0 = rect.x0, rect.y0
    width, height = rect.x1 - x0, rect.y1 - y0

    def pixel(u, v):
        offset = ((y0 + v) * image.width + x0 + u) * 4
        return tuple(image.pixels[offset:offset + 4])

    return region_atlas.Region(f"paint_{x0}_{y0}_{width}_{height}",
                               width, height, material, pixel)


def share_regions(geometry, source_layout, source_image, rules: AtlasRules, material) -> region_atlas.Layout:
    """Resample faces in place and return only the new Layout.

    Each face must be a RegionFace bound to a region of source_layout. Its uv,
    uv_size, region, flip_x and flip_y are updated for the new atlas.
    """
    regions = {}
    faces = []
    for bone in geometry["bones"]:
        for cube in bone.get("cubes", []):
            for face in cube["uv"].values():
                uv = region_atlas.UvRect.of(face)
                rect = uv.texels()
                if rect not in regions:
                    regions[rect] = _sample_region(rect, source_image, material)
                faces.append((face, uv, rect))
    layout = pack_regions(regions.values(), rules)
    for face, uv, rect in faces:
        region = regions[rect]
        local = region_atlas.UvRect(uv.u - rect.x0, uv.v - rect.y0, uv.w, uv.h)
        # The preview combines the new placement flip with the source sampling orientation.
        source_placement = source_layout.placement(face.region)
        face.flip_x = face.flip_x != source_placement.flip_x
        face.flip_y = face.flip_y != source_placement.flip_y
        relocate_face(local, region, layout, face)
        face["uv"] = rounded(face["uv"])
        face.region = region.name
    return layout


def rejoin(source, partitioned, visible, is_paint) -> dict:
    """Restore source order from passes indexed by int(is_paint(face)) (0 non-paint, 1 paint).

    Each visible[i] must come from visible_pass on the same partitioned[i] objects.
    The kept set holds cube id() values, so passing copies silently drops cubes.
    """
    passes = [(iter(part["bones"]), iter(filtered["bones"]), kept)
              for part, (filtered, kept) in zip(partitioned, visible, strict=True)]
    bones = []
    for source_bone in source["bones"]:
        cubes = [(iter(next(part).get("cubes", [])), iter(next(filtered).get("cubes", [])), kept)
                 for part, filtered, kept in passes]
        whole = []
        for cube in source_bone.get("cubes", []):
            faces = {}
            # Each partition emits one piece per owning source cube, in source order.
            for owner in {is_paint(face) for face in cube["uv"].values()}:
                partitioned_cubes, visible_cubes, kept = cubes[owner]
                if id(next(partitioned_cubes)) in kept:
                    faces.update(next(visible_cubes)["uv"])
            if faces:
                whole.append({**cube, "uv": {name: faces[name] for name in cube["uv"] if name in faces}})
        bone = source_bone.copy()
        if "cubes" in bone:
            bone["cubes"] = whole
        bones.append(bone)
    return {**source, "bones": bones}
