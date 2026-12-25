"""Square MER atlases with row-major swatches, each palette entry (RGB or RGBA, MER).

RGBA alpha is data: alpha 0 is the entity_emissive mask (ADR 0020, 0147).
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import png_codec
from tool_loader import load_tool

texture_io = load_tool("texture_io")


def face(slot, swatch=8, columns=4):
    """Return one square swatch's UV rectangle in a row-major atlas."""
    return {"uv": [swatch * (slot % columns), swatch * (slot // columns)],
            "uv_size": [swatch, swatch]}


def swatch_entry(palette, x, y, size, swatch):
    return palette[(y // swatch) * (size // swatch) + x // swatch]


def atlas_pixels(palette, size=32, swatch=8, streak_rows=16):
    """Return RGBA bytes, preserving palette alpha (RGB entries default to 255).

    streak_rows reproduces the fire pit and Dutch oven stainless look, changing
    only R, G and B. Set it to zero for flat swatches, including emissive masks.
    """
    out = bytearray()
    for y in range(size):
        for x in range(size):
            color, _ = swatch_entry(palette, x, y, size, swatch)
            streak = round(3 * math.sin(x * 1.5 + y * 0.2)) if y < streak_rows else 0
            out.extend((*(max(0, min(255, c + streak)) for c in color[:3]),
                        color[3] if len(color) == 4 else 255))
    return bytes(out)


def mer_pixels(palette, size=32, swatch=8):
    """Return row-major MER bytes with opaque alpha for every texel."""
    out = bytearray()
    for y in range(size):
        for x in range(size):
            _, material = swatch_entry(palette, x, y, size, swatch)
            out.extend((*material, 255))
    return bytes(out)


def write_png(path, size, data):
    texture_io.Outputs(False).png(path, size, size, texture_io.texel_reader(size, data), compress_level=9)


def read_png(path, size):
    width, height, rgba = png_codec.decode_png(path.read_bytes(), str(path))
    if (width, height) != (size, size):
        raise ValueError(f"{path}: expected {size}x{size}, got {width}x{height}")
    return rgba


def swatch_pixels(palette: dict, slots: list[str], atlas_size: int, swatch: int) -> bytes:
    pixels = bytearray()
    for y in range(atlas_size):
        for x in range(atlas_size):
            slot = (y // swatch) * swatch + x // swatch
            pixels.extend(palette[slots[slot]] if slot < len(slots) else (0, 0, 0, 0))
    return bytes(pixels)


def texture_set_doc(color_name):
    return texture_io.texture_set_doc(color_name, f"{color_name}_mer")


def write_or_check(root, check, files, stale_message):
    """Write or compare geometry, texture set, colour PNG, then MER PNG.

    files maps geometry and texture_set to (relative path, JSON document),
    and color and mer to (relative path, size, RGBA bytes).
    """
    out = texture_io.Outputs(check)
    for name in ("geometry", "texture_set"):
        relative, doc = files[name]
        out.json(root / relative, doc)
    for name in ("color", "mer"):
        relative, size, data = files[name]
        out.png(root / relative, size, size, texture_io.texel_reader(size, data), compress_level=9)
    if out.stale:
        sys.exit(stale_message + "\n" + "\n".join(out.stale))
