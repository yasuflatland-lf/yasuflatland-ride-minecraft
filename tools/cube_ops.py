"""Pure helpers for axis-aligned model cube bounds."""

from tool_loader import load_tool

Cuboid = load_tool("shapes").Cuboid


def ordered_extent(x0, y0, z0, x1, y1, z1) -> tuple[list[float], list[float]]:
    """Return the origin and nonnegative size, tolerating roundoff on flat axes."""
    bounds = Cuboid.from_corners(x0, y0, z0, x1, y1, z1)
    return bounds.origin, bounds.size
