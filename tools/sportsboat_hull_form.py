"""Hull stations in the build frame, measured in model pixels."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plate_kit import lerp


def S(px, py):
    # In the side photo, column 996 marks z=0 and row 868 marks the keel at y=0.
    # Each model pixel spans 14.73 photo pixels.
    return ((px - 996) / 14.73, (868 - py) / 14.73)


def side(pairs):
    return tuple(S(px, py) for px, py in pairs)


# Each station z pairs with height y, except BEAM and INNER (half breadth)
# and CHINE_F (fraction of the beam).
KEEL = side(((270, 868), (1300, 866), (1400, 855), (1500, 835), (1600, 800),
             (1700, 737), (1750, 697), (1800, 645), (1840, 600), (1882, 563)))
RAIL = side(((112, 762), (150, 747), (200, 727), (250, 706), (300, 685), (350, 665),
             (400, 648), (450, 630), (500, 615), (550, 604), (600, 592), (700, 574),
             (800, 564), (1000, 548), (1300, 541), (1500, 544), (1700, 552), (1882, 563)))
DECK = side(((112, 755), (133, 722), (150, 697), (162, 689), (193, 689), (206, 692),
             (233, 680), (267, 660), (300, 637), (333, 619), (367, 602), (400, 585),
             (433, 569), (467, 558), (500, 547), (550, 529), (600, 517), (650, 506),
             (700, 502), (1000, 501), (1300, 505), (1500, 515), (1700, 528),
             (1830, 548), (1882, 561)))
CHINE = ((-47, 5.6), (0, 5.6), (20, 6.4), (34, 8.4), (41, 10.6), (48, 13.8),
         (55, 17.8), (60, 20.7))
# The swim platform overhang sits lower at its outer edge (UNDER) than above the jets (TUNNEL).
UNDER = ((-60, 7.0), (-54, 5.7), (-47, 4.8))
TUNNEL = ((-60, 7.4), (-47, 6.7))
# Half breadth comes from the plan view up to the nose, where the bow photo gives the outline.
BEAM = ((-60, 12), (-59.6, 15.5), (-57.8, 17.9), (-54.3, 19.3), (-45.5, 20.4),
        (-27, 21.2), (-15, 21.3), (-1.8, 21), (16.3, 20.2), (30.9, 18.9),
        (42.5, 17), (52, 13.6), (54, 11.2), (56, 8.4), (57.6, 5.9), (58.8, 4),
        (59.5, 2.5), (59.9, 1.3))
CHINE_F = ((-60, 0.9), (0, 0.88), (30, 0.82), (45, 0.68), (55, 0.45), (60, 0.5))
INNER = ((-48, 16.8), (-40, 17.6), (-8, 18.0), (0, 18.8), (12, 18.6), (16, 17.2),
         (24, 15), (29, 16.2), (38, 14.5), (45, 12.6), (49, 11.2), (51, 9.4), (52.4, 5.8))
# The upper side changes slope here, exposing the facet above the crease to more light.
CREASE = side(((112, 758), (250, 690), (300, 667), (400, 620), (500, 580), (633, 540),
               (733, 523), (900, 515), (1300, 520), (1700, 538), (1882, 562)))

FLOOR = 12
BOW_FLOOR = 13
PLATFORM = 9.5
NOSE = 52.4
STEM = 59.9
NOSE_Z = (NOSE, 54, 55.5, 56.8, 57.9, 58.8, 59.5, STEM)
AFT_Z = (-60, -58.6, -57.4, -56.6, -54.5, -53.6, -51.5, -49.3, -47)


def deck_height(z):
    if z <= NOSE:
        return lerp(DECK, z)
    # Keeping the deck planar ahead of NOSE lets one plate span the bow without a seam.
    return lerp(((NOSE, lerp(DECK, NOSE)), (STEM, lerp(DECK, STEM))), z)


def section(z):
    """Starboard (x, y, z) points for the keel (K), chine (C), rail (R) and deck edge (D)."""
    beam = lerp(BEAM, z)
    aft = z < -47
    yk = lerp(UNDER if aft else KEEL, z)
    yr = lerp(RAIL, z)
    yc = yk if aft else min(max(lerp(CHINE, z), yk), yr)
    return {
        "K": (0, lerp(TUNNEL, z) if aft else yk, z),
        "C": (beam * lerp(CHINE_F, z), yc, z),
        "R": (beam, yr, z),
        "D": (max(0.5, beam - 1.5), max(deck_height(z), yr), z),
    }


def inside(y, z):
    """Half width available at a given height and station."""
    points = section(z)
    keel, chine, rail = points["K"], points["C"], points["R"]
    if y <= keel[1]:
        return 0
    if y < chine[1]:
        return chine[0] * (y - keel[1]) / (chine[1] - keel[1])
    if y < rail[1]:
        return chine[0] + (rail[0] - chine[0]) * (y - chine[1]) / (rail[1] - chine[1])
    return rail[0]
