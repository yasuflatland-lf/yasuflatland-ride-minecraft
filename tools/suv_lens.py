"""Lit lens cubes that stand in for a lamp face with a cut-out outline (ADR 0214)."""

from math import sqrt

ROWS = 8


def disc_strips(cube: dict, rows: int = ROWS) -> list[dict]:
    """Return stacked solid strips that fill the circle inscribed in the cube's front face.

    The lit material cannot clear texels, so a round lens is built from solid strips instead of a masked face.
    Each strip is as wide as the circle at its middle, which keeps the rim within half a strip of the outline.
    """
    x, y, z = cube["origin"]
    width, height, depth = cube["size"]
    radius = min(width, height) / 2
    centre_x, centre_y = x + width / 2, y + height / 2
    step = 2 * radius / rows
    strips = []
    for row in range(rows):
        low = centre_y - radius + row * step
        half = sqrt(radius ** 2 - (low + step / 2 - centre_y) ** 2)
        strips.append({"origin": [round(centre_x - half, 6), round(low, 6), z],
                       "size": [round(2 * half, 6), round(step, 6), depth]})
    return strips
