from math import atan2, floor, hypot, sin

from suv_plate_interior_kit import BLACK, EDGE, RED, RUBBER, STEEL, TRIM


def fascia(p):
    x, y, _ = p
    d = abs(x)
    for u in (5.7, 8.9):
        a, b = x - u, y - 26.95
        r = hypot(a, b)
        if r < 1.53:
            if r > 1.25:
                return STEEL
            if abs(b - (1 if u < 7 else -1) * a) < 0.21 and b < 0.24:
                return RED
            if r > 0.88 and abs(sin(8 * atan2(b, a))) < 0.62:
                return (233, 238, 237)
            return BLACK
    for u in (-13.95, -5.1, 13.95):
        r = hypot(x - u, y - 24.25)
        if r < 1.55:
            if r > 1.22:
                return STEEL
            return BLACK if floor(y * 3) % 2 else EDGE
    if d < 3.6:
        if 24.7 < y < 28.1:
            if d > 3.15 or y < 25.1 or y > 27.75:
                return STEEL
            if abs(x + 0.7 * (y - 26)) < 0.22 or abs(y - 26.35) < 0.18:
                return (118, 176, 182)
            return (27, 53, 67)
        if 21.3 < y < 23.7:
            r = hypot(d - 2.25, y - 22.5)
            if r < 1:
                return STEEL if r > 0.6 else BLACK
        if 20 < y < 20.7 and floor(x * 1.5) % 2 == 0:
            return RED if d < 0.5 else EDGE
        return RUBBER
    if x < 0 and d < 12 and abs(y - 21.8) < 0.22:
        return BLACK
    return EDGE if 25 < y < 25.42 else TRIM
