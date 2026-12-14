"""Straight plate edges aligned with model-space segments."""

from plate_kit import add, dot, length, mul, norm, sub


def edge_bar(kit, a, b, outward, width, paint, *, extend=(0.0, 0.0), **flat) -> None:
    delta = sub(b, a)
    if not length(delta) or width <= 0:
        raise ValueError("An edge bar needs positive length and width")
    d = norm(delta)
    across = sub(outward, mul(d, dot(outward, d)))
    if length(across) < 1e-9:
        raise ValueError("Outward direction must have a component perpendicular to the edge")
    offset = mul(norm(across), width)
    start = sub(a, mul(d, extend[0]))
    end = add(b, mul(d, extend[1]))
    corners = [start, end, add(end, offset), add(start, offset)]
    kit.flat(corners, paint, axis=d, bleed=0, margin=0, **flat)
