"""Windshield, wake tower, canopy, and anchor light."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import both, mirror_x
from sportsboat_hull_form import S, section
from sportsboat_palette import C


def build(kit):
    kit.group("windshield")
    # Sill x, sill z, top x, top y, top z, rear to the walk-through.
    ws = [
        (19.2, -13.6, 19.1, 26.4, -13.4), (19.15, -10.4, 18.9, 27.4, -9.9),
        (19.05, -7, 18.6, 28.2, -6.5), (18.95, -3.5, 18.3, 28.9, -3.1),
        (18.8, 0.5, 18.0, 29.4, 0.3), (18.8, 4, 17.8, 29.75, 3.7),
        (18.9, 11.5, 17.7, 30.0, 8), (19.4, 17.9, 17.4, 30.3, 12),
        (17.0, 22.0, 17.0, 30.5, 14.8), (11.2, 23.6, 11.2, 30.5, 16.4),
        (5.3, 23.8, 5.3, 30.4, 17.0),
    ]

    def windshield(m):
        bottom = [m((x, section(z)["D"][1] + 0.3, z)) for x, z, _, _, _ in ws]
        top = [m((x, y, z)) for _, _, x, y, z in ws]
        for i in range(len(ws) - 1):
            kit.quad(bottom[i], bottom[i + 1], top[i + 1], top[i],
                     lambda p: C["glass"], res=6, bleed=0.05)
            # The sill facing the bow is half as heavy as along the sides.
            sill = 0.5 if i >= 7 else 1
            kit.bar(bottom[i], bottom[i + 1], 0.65 * sill, 0.85 * sill, C["tower"])
            # The top frame is thin at the rear tail and deepest over the posts.
            kit.bar(top[i], top[i + 1], 0.75, 0.8 if i < 2 else 1.15, C["tower"])
        for i in (6, 7, 10):
            kit.bar(bottom[i], top[i], 0.7, 0.7, C["tower"])
        kit.bar(bottom[0], top[0], 0.8, 1.4, C["tower"])
        # Rear tail piece running into the tower fairing.
        tail_deck = section(-13.6)["D"][1]
        kit.flat([m((19.2, tail_deck + 1.6, -13.4)),
                  m((19.2, tail_deck, -10)),
                  m((19.3, section(-16)["D"][1], -16.5))], lambda p: C["tower"])

    both(windshield)

    def trim(m):
        foot = [m((x, section(z)["D"][1] + 0.8, z))
                for x, z in ((5.5, 23.9), (11.2, 23.7), (16.2, 22.4))]
        head = [m(p) for p in ((5.5, 30.05, 17.2), (11.2, 30.15, 16.6), (16.5, 30.2, 15))]
        kit.tube(foot, 0.35, C["chrome"])
        kit.tube(head, 0.35, C["chrome"])
        kit.bar(foot[0], head[0], 0.4, 0.4, C["chrome"])

    both(trim)
    kit.group("tower")

    def P(px, py, x):
        z, y = S(px, py)
        return (x, y, z)

    # The aft crossbar passes just behind the front passenger's head.
    aft_top_row = 270

    def tower(m):
        aft0, aft1 = m(P(622, 496, 18.4)), m(P(892, aft_top_row, 15.6))
        fore0, fore1 = m(P(792, 496, 18.4)), m(P(1028, 254, 15.6))
        kit.bar(aft0, aft1, 1.1, 1.8, C["tower"])
        kit.bar(fore0, fore1, 1.1, 1.8, C["tower"])
        for py in (322, 353):
            t = (496 - py) / (496 - aft_top_row)
            u = (496 - py) / 242
            a = P(622 + 270 * t, py, 18.4 - 2.8 * t)
            b = P(792 + 236 * u, py, 18.4 - 2.8 * u)
            kit.bar(m(a), m(b), 0.9, 0.9, C["tower"])
        kit.bar(m(P(800, 350, 17)), m(P(838, 400, 17.4)), 0.9, 1.2, C["tower"])
        # Base fairing.
        kit.flat([m(p) for p in (P(598, 500, 18.7), P(705, 447, 18.7),
                                 P(795, 452, 18.7), P(808, 500, 18.7))],
                 lambda p: C["tower"])
        # Board rack on its arm.
        for px in (676, 740):
            kit.bar(m(P(px, 308, 20.6)), m(P(px, 398, 20.6)), 0.5, 0.5, C["tower"])
        for py in (322, 352, 380):
            kit.bar(m(P(676, py, 20.6)), m(P(740, py, 20.6)), 0.5, 0.5, C["tower"])
        kit.bar(m(P(740, 362, 20.6)), m(P(775, 362, 17.4)), 0.8, 0.8, C["tower"])
        # Keep the speakers aft of the front riders' heads.
        kit.box(m((9.5, 37.4, -14)), m((14, 41, -9)), C["gloss"])

    both(tower)
    for top in (P(892, aft_top_row, 15.6), P(1028, 254, 15.6)):
        kit.bar(top, mirror_x(top), 1.1, 1.4, C["tower"])
    kit.group("canopy")
    # Side-photo column, roof-top row and skirt row (photo pixels, see S); half width (model pixels).
    roof = [(566, 207, 214, 10), (595, 194, 232, 15), (700, 181, 272, 17),
            (830, 180, 297, 17.4), (900, 187, 287, 17.4), (1000, 199, 276, 17.2),
            (1090, 214, 265, 16.4), (1150, 228, 254, 14.4), (1178, 238, 244, 10.5)]

    def roof_row(row):
        px, top, skirt, w = row
        z, yt = S(px, top)
        _, ys = S(px, skirt)
        ym = max(yt - 1.6, ys)
        return [(-w, ys, z), (-w + 0.8, ym, z), (-w * 0.65, yt - 0.4, z),
                (0, yt, z), (w * 0.65, yt - 0.4, z), (w - 0.8, ym, z), (w, ys, z)]

    def fabric(p):
        return C["seam"] if abs(p[0]) < 11 and abs(abs(p[0]) - 9.5) < 0.25 else C["canopy"]

    for i in range(len(roof) - 1):
        kit.strip(roof_row(roof[i]), roof_row(roof[i + 1]), fabric)
    for row in (roof[0], roof[-1]):
        kit.flat(roof_row(row), lambda p: C["canopy"])
    # Anchor light.
    kit.bar((0, 46.6, -17), (0, 50.5, -17), 0.35, 0.35, C["gloss"])
    kit.box((-0.5, 50.2, -17.5), (0.5, 51.2, -16.5), C["white"])
