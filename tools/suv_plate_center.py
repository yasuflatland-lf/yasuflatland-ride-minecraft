from plate_marks import Face, Label, Line, Mark, Rect, Ring, painter
from suv_plate_cockpit import CLIMATE, DASH_FACE_Z, SCREEN, SLOT_VENT, SWITCHES, Zone
from suv_plate_interior_kit import BLACK, EDGE, RED, RUBBER, STEEL, TRIM, Part

ALLOCATION = 36
ASSEMBLIES = {}

SILVER = (191, 199, 204)
WHITE = (239, 246, 248)
LAND = (40, 66, 75)
PARK = (42, 98, 86)
WATER = (32, 106, 152)
ROUTE = (66, 221, 255)
AMBER = (255, 181, 47)


def stroke(points, width, colour):
    return [Mark(Line(a, b, width), colour) for a, b in zip(points, points[1:])]


# Marks use texel coordinates from the lower left so glyph strokes align with the sample grid.
def screen():
    route = [(24, 8), (42, 18), (60, 18), (72, 28), (88, 26)]
    return [
        Mark(Rect(0, 0, 104, 42, 6), SILVER),
        Mark(Rect(2, 2, 102, 40, 4), BLACK),
        Mark(Rect(14, 4, 100, 34), LAND),
        Mark(Rect(16, 17, 37, 33, 4), PARK),
        Mark(Rect(68, 5, 94, 17, 5), PARK),
        *stroke([(47, 6), (54, 12), (54, 20), (66, 33)], 4, WATER),
        *stroke([(16, 14), (36, 14), (51, 33)], 2, STEEL),
        *stroke([(21, 33), (42, 18), (42, 5)], 2, STEEL),
        *stroke([(59, 33), (60, 18), (73, 10), (97, 10)], 2, STEEL),
        *stroke([(82, 5), (82, 18), (99, 28)], 2, STEEL),
        *stroke(route, 6, BLACK),
        *stroke(route, 3, ROUTE),
        Mark(Ring(88, 26, 0, 4), WHITE),
        Mark(Ring(88, 26, 0, 2), BLACK),
        Mark(Ring(42, 18, 0, 5), BLACK),
        *stroke([(39, 16), (42, 21), (45, 16)], 2, WHITE),
        Mark(Rect(14, 34, 100, 40), TRIM),
        Mark(Label("12:30", 56.5, 36.5, 5), WHITE),
        Mark(Label("21", 83.5, 36.5, 5), WHITE),
        *(Mark(Rect(x, 35, x + 2, 36 + i * 2), WHITE) for i, x in enumerate((90, 93, 96))),
        *stroke([(5, 35), (8, 38), (11, 35)], 1.5, WHITE),
        Mark(Rect(6, 33, 10, 36), WHITE),
        Mark(Ring(7, 27, 0, 1.7), WHITE),
        *stroke([(8, 27), (8, 31), (11, 30)], 1.5, WHITE),
        *stroke([(5, 19), (8, 24), (11, 19)], 2, ROUTE),
        Mark(Ring(8, 14, 1.5, 3), WHITE),
        *(Mark(Rect(x, y, x + 2, y + 2), WHITE) for x in (5, 9) for y in (4, 8)),
    ]


def vent():
    return [
        Mark(Rect(0, 0, 80, 11, 3), STEEL),
        Mark(Rect(2, 1, 78, 10, 2), BLACK),
        *(Mark(Rect(x, 1, x + 2, 10), EDGE) for x in range(9, 78, 10)),
        *(Mark(Rect(3, y, 77, y + 2), STEEL) for y in (3, 6)),
        *(Mark(Rect(x, 4, x + 8, 7, 1), SILVER) for x in (16, 56)),
    ]


def climate():
    marks = [Mark(Rect(0, 0, 74, 18, 6), EDGE), Mark(Rect(1, 1, 73, 17, 5), BLACK)]
    for x, offset in ((9, -3), (37, 0), (65, 3)):
        marks.extend([
            Mark(Ring(x, 9, 5.5, 8), STEEL),
            Mark(Ring(x, 9, 5.5, 8, 70, 85), SILVER),
            Mark(Ring(x, 9, 0, 4), TRIM),
            Mark(Line((x, 10), (x + offset, 14), 2), WHITE),
        ])

    marks.append(Mark(Rect(17, 2, 29, 16, 3), EDGE))
    for x in (20.5, 25.5):
        marks.extend(stroke([(x - 1, 8), (x + 1, 10), (x - 1, 12), (x, 13)], 2, WHITE))
    return marks + [
        Mark(Rect(19, 4, 27, 6, 1), WHITE),
        Mark(Rect(45, 2, 57, 16, 3), TRIM),
        *stroke([(47, 6), (51, 13), (55, 6), (47, 6)], 2, RED),
    ]


def switches():
    marks = [
        Mark(Rect(0, 0, 74, 18, 3), STEEL),
        Mark(Rect(1, 1, 73, 17, 3), RUBBER),
        Mark(Ring(10, 9, 0, 7), EDGE),
        Mark(Ring(10, 9, 0, 5), BLACK),
        Mark(Ring(10, 9, 0, 2), STEEL),
        Mark(Rect(58, 2, 72, 16, 3), BLACK),
        Mark(Rect(60, 4, 70, 14, 2), TRIM),
        Mark(Rect(62, 8, 68, 11, 1), SILVER),
    ]
    for x in (17, 23, 29):
        marks.extend([
            Mark(Rect(x, 2, x + 5, 16, 2), BLACK),
            Mark(Rect(x + 1, 6, x + 4, 14, 1), EDGE),
            Mark(Rect(x + 1, 6, x + 4, 9), SILVER),
        ])
    for x in (34, 46):
        for y in (2, 10):
            marks.extend([
                Mark(Rect(x, y, x + 11, y + 6, 1), EDGE),
                Mark(Rect(x + 1, y + 2, x + 5, y + 4), SILVER),
                Mark(Ring(x + 8, y + 3, 0, 1.6), AMBER if (x, y) == (34, 10) else BLACK),
            ])
    return marks


def panel(part, name, zone: Zone, depth, marks, *, density=10, closed=False):
    x0, x1, y0, y1 = zone
    front = DASH_FACE_Z + depth
    face = Face((x0, y0, front), (1, 0, 0), (0, 1, 0))
    width, height = x1 - x0, y1 - y0
    pixels = Face(face.origin, (density, 0, 0), (0, density, 0))
    part.kit.flat(face.quad(0, 0, width, height), painter(pixels, RUBBER, marks),
                  margin=0, region="interior.center." + name, res=density, samples=3)
    back = DASH_FACE_Z + 0.13
    if closed:
        part.panel(name + "Back", Face((x0, y0, back), face.u, face.v).quad(0, 0, width, height), BLACK)
    # Inset the edge centres by half the plate thickness to keep the shell inside its zone.
    for side, x in (("L", x0 + 0.06), ("R", x1 - 0.06)):
        # Running U along the depth keeps the sides on a single rotation axis.
        part.kit.flat([(x, y0, back), (x, y0, front), (x, y1, front), (x, y1, back)],
                      lambda p: TRIM, axis=(0, 0, 1), margin=0, res=3, region="interior.center." + name + side)
    for side, y in (("Top", y1 - 0.06), ("Bottom", y0 + 0.06)):
        part.panel(name + side, [(x0, y, back), (x1, y, back), (x1, y, front), (x0, y, front)], TRIM)


def build(kit) -> None:
    part = Part(kit, "center")
    # Keep the dark surround clear of the dash face and the backs of the controls.
    backing = Face((SCREEN.x0, SWITCHES.y0, DASH_FACE_Z + 0.09), (1, 0, 0), (0, 1, 0))
    part.kit.flat(backing.quad(0, 0, SCREEN.x1 - SCREEN.x0, 26.6 - SWITCHES.y0),
                  lambda p: RUBBER, margin=0, region="interior.center.backing", res=3, thick=0.04)
    # The rim crosses the lower right corner at full width from seat_0.
    axis = -2.02
    for name, zone, width, depth, marks in (
        ("screen", SCREEN, 8.65, 1.04, screen()),
        ("vent", SLOT_VENT, 8, 0.86, vent()),
        ("climate", CLIMATE, 7.4, 0.71, climate()),
        ("switches", SWITCHES, 7.4, 0.69, switches()),
    ):
        display = zone == SCREEN
        inset = 0.105 if display else 0.06
        bounds = Zone(axis - width / 2, axis + width / 2, zone.y0 + inset, zone.y1 - inset)
        panel(part, name, bounds, depth, marks, density=12 if display else 10, closed=display)
