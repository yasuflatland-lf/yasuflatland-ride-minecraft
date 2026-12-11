"""Sample gear colors from the SUV swatch atlas."""

from typing import Callable

from tool_loader import load_tool

palette = load_tool("suv_palette")
Paint = palette.Paint


def paint_pixel(paint: Paint) -> Callable[[int, int], tuple]:
    atlas = load_tool("suv_atlas")
    colors = {name: (*rgb, palette.ALPHA.get(name, 255))
              for name, rgb in {**palette.PALETTE, "body": paint.body}.items()}

    return lambda x, y: atlas.ATLAS.pixel(colors, x, y)
