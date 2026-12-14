"""Build the sill-height cab dashboard and its registered instrument textures."""

import math
import random
from dataclasses import dataclass
from plate_kit import Tex
from tool_loader import load_tool

Pixel = tuple[int, int, int, int]
Image = list[list[Pixel]]
PAL = load_tool("camper_kit").PALETTE
DIAL_TEXELS = 128
PAD_SIZE = (184, 48)
RADIO_SIZE = (144, 40)
SMALL_SIZE = (128, 60)
VINYL_SEED = 19
DARK_LACQUER_PIXEL = (72, 77, 76, 255)


FONT = {
'0':['111','101','101','101','111'], '1':['010','110','010','010','111'],
'2':['111','001','111','100','111'], '3':['111','001','111','001','111'],
'4':['101','101','111','001','001'], '5':['111','100','111','001','111'],
'6':['111','100','111','101','111'], '7':['111','001','010','010','010'],
'8':['111','101','111','101','111'], '9':['111','101','111','001','111'],
'T':['111','010','010','010','010'], 'E':['111','100','110','100','111'],
'M':['101','111','111','101','101'], 'P':['110','101','110','100','100'],
'B':['110','101','110','101','110'], 'A':['010','101','111','101','101'],
'F':['111','100','110','100','100'], 'U':['101','101','101','101','111'],
'L':['100','100','100','100','111'], 'O':['111','101','101','101','111'],
'I':['111','010','010','010','111'], 'H':['101','101','111','101','101'],
'C':['111','100','100','100','111'], 'R':['110','101','110','101','101'],
'S':['111','100','111','001','111'], 'N':['101','111','111','111','101'],
'Y':['101','101','010','010','010'], 'G':['111','100','101','101','111'],
}

def patch(w: int, h: int, color: str | Pixel) -> Image:
    return [[PAL.get(color, color)] * w for _ in range(h)]

def snap(value: float, decimals: int = 6) -> float:
    # macOS and Linux libm differ by one ulp; discrete decisions must ignore those last bits.
    return round(value, decimals) + 0.0


def dot(im: Image, x: float, y: float, c: str | Pixel) -> None:
    x, y = int(snap(x)), int(snap(y))
    if 0 <= y < len(im) and 0 <= x < len(im[0]):
        im[y][x] = PAL.get(c, c)

def line(im: Image, x: float, y: float, a: float, b: float, c: str | Pixel, width: int=1) -> None:
    n = max(1, int(snap(math.hypot(a - x, b - y) * 2)))
    for i in range(n + 1):
        for dy in range(-(width // 2), width // 2 + 1):
            for dx in range(-(width // 2), width // 2 + 1):
                dot(im, round(snap(x + (a - x) * i / n)) + dx, round(snap(y + (b - y) * i / n)) + dy, c)

def text(im: Image, s: str, x: int, y: int, c: str | Pixel='black', scale: int=1) -> None:
    for ch in s:
        for yy, row in enumerate(FONT.get(ch, ['000'] * 5)):
            for xx, v in enumerate(row):
                if v == '1':
                    for dy in range(scale):
                        for dx in range(scale):
                            dot(im, x + xx * scale + dx, y + yy * scale + dy, c)
        x += 4 * scale

def circle(im: Image, x: float, y: float, r: float, c: str | Pixel) -> None:
    for yy in range(max(0, int(snap(y - r))), min(len(im), int(snap(y + r)) + 1)):
        for xx in range(max(0, int(snap(x - r))), min(len(im[0]), int(snap(x + r)) + 1)):
            if snap((xx - x) ** 2 + (yy - y) ** 2 - r * r) <= 0:
                dot(im, xx, yy, c)

def dial(kind: str) -> Image:
    im = patch(DIAL_TEXELS, DIAL_TEXELS, 'dash_pad')
    cx = cy = 63.5
    for y in range(DIAL_TEXELS):
        for x in range(DIAL_TEXELS):
            r = snap(math.hypot(x - cx, y - cy))
            if r < 63:
                col = 'chrome' if r > 59 else 'steel' if r > 57 else 'ivory'
                if r > 59 and (x + y) % 11 < 3:
                    col = 'white'
                dot(im, x, y, col)
    if kind == 'speed':
        circle(im, cx, cy, 32, 'black')
        for i in range(46):
            a = math.radians(140 + i * 260 / 45)
            r0 = 49 if i % 5 == 0 else 52
            line(im, cx + r0 * math.cos(a), cy + r0 * math.sin(a), cx + 55 * math.cos(a), cy + 55 * math.sin(a), 'black', 1)
        for i in range(10):
            a = math.radians(140 + i * 260 / 9)
            s = str(i * 10)
            text(im, s, round(snap(cx + 43 * math.cos(a) - len(s) * 4 + 1)), round(snap(cy + 43 * math.sin(a) - 5)), 'black', 2)
        for y in range(44, 54):
            for x in range(41, 88):
                dot(im, x, y, 'steel' if y in (44, 53) else 'black')
        text(im, '527889', 43, 46, 'ivory', 1)
        circle(im, cx, cy, 16, 'chrome')
        circle(im, cx, cy, 14, 'steel')
        line(im, cx, cy, 26, 98, 'red', 3)
        circle(im, cx, cy, 3, 'red')
    else:
        circle(im, cx, cy, 29, 'black')
        for a0, label, ends in ((225, 'TEMP', 'CH'), (315, 'BATT', 'DC'), (135, 'FUEL', 'EF'), (45, 'OIL', '08')):
            a = math.radians(a0)
            qx = cx + 35 * math.cos(a)
            qy = cy + 35 * math.sin(a)
            text(im, label, round(snap(qx - len(label) * 2)), round(snap(qy - 3)))
            for j in range(7):
                t = math.radians(a0 - 25 + j * 50 / 6)
                line(im, cx + 45 * math.cos(t), cy + 45 * math.sin(t), cx + 50 * math.cos(t), cy + 50 * math.sin(t), 'black')
            for j, ch in enumerate(ends):
                t = math.radians(a0 - 27 + j * 54)
                text(im, ch, round(snap(cx + 54 * math.cos(t) - 1)), round(snap(cy + 54 * math.sin(t) - 2)))
            t = math.radians(a0 - 8)
            line(im, cx + 31 * math.cos(t), cy + 31 * math.sin(t), cx + 49 * math.cos(t), cy + 49 * math.sin(t), 'red', 2)
        circle(im, cx, cy, 16, 'chrome')
        circle(im, cx, cy, 14, 'steel')
    return im

def vinyl(color: str, w: int, h: int) -> Image:
    im = patch(w, h, color)
    base = PAL[color]
    rng = random.Random(VINYL_SEED)
    for y in range(h):
        for x in range(w):
            d = rng.choice((-3, 0, 0, 0, 3))
            if y in (3, h - 4) and x % 6 < 3:
                d += 15
            im[y][x] = tuple((max(0, min(255, c + d)) for c in base[:3])) + (255,)
    return im

def instrument_images() -> dict[str, Image]:
    radio = patch(*RADIO_SIZE, 'chrome')
    for y in range(6, 34):
        for x in range(26, 118):
            dot(radio, x, y, 'black')
    for x in range(30, 116, 5):
        line(radio, x, 11, x, 18 if x % 10 else 23, 'ivory')
    text(radio, '55 70 90 110', 30, 25, 'ivory')
    line(radio, 76, 8, 76, 30, 'red', 2)
    for x in (13, 131):
        circle(radio, x, 20, 10, 'steel')
        circle(radio, x, 20, 7, 'black')
        line(radio, x, 14, x, 20, 'ivory')
    small = patch(*SMALL_SIZE, 'steel')
    for x in (32, 96):
        circle(small, x, 30, 27, 'chrome')
        circle(small, x, 30, 23, 'black')
        for i in range(9):
            a = math.radians(140 + i * 32)
            line(small, x + 18 * math.cos(a), 30 + 18 * math.sin(a), x + 21 * math.cos(a), 30 + 21 * math.sin(a), 'ivory')
        line(small, x, 30, x - 13, 18, 'red', 2)
    text(small, 'OIL', 26, 40, 'ivory')
    text(small, 'TEMP', 88, 40, 'ivory')
    return {'SPEED': dial('speed'), 'QUAD': dial('quad'), 'PAD': vinyl('dash_pad', *PAD_SIZE), 'RADIO': radio, 'SMALL': small}


# The traced profile is measured from the owner's approved cab study (ADR 0106).
SILL_Y = 35.0
DASH_SHIFT = 6.0
DASH_HALF_WIDTH = 23.0
TRACE_SCALE = 28
TRACE_REFERENCE = (360, 300)
TRACE_Z = -50.7
TRACE_POINTS = ((195, 301), (352, 401), (219, 640))
TOP, TRACE_END, TRACE_CHIN = tuple(
    (TRACE_Z + (x - TRACE_REFERENCE[0]) / TRACE_SCALE,
     SILL_Y - (y - TRACE_REFERENCE[1]) / TRACE_SCALE) for x, y in TRACE_POINTS)
TOP = (TOP[0], SILL_Y)
FACE_SLOPE = (TOP[1] - TRACE_END[1]) / (TRACE_END[0] - TOP[0])
FACE_ANGLE = 90 - math.degrees(math.atan(FACE_SLOPE))
COLUMN_HUB = (-14.29, 35.2, -50.7)
CHIN_ANGLE = 60.0
BOTTOM_Y = TRACE_CHIN[1]
FRONT_YAW = 8.0
FRONT_SLOPE = .15
WINDSHIELD_Z = -53.5
CAB_HALF_WIDTH = 24.0
FRONT_WALL_Z = -61.738
FRONT_WALL_Y = 34.05
WALL_BASE_Y = 15.7
CORE_TOP_Y = 34.89999
LOWER_ANGLE = 35.0
CONTROL_SHIFT = -3.0
CLUSTER_REFERENCE_X = -4.523374167805887
CLUSTER_INBOARD_SHIFT = 4.0
CLUSTER_X = CLUSTER_REFERENCE_X + CLUSTER_INBOARD_SHIFT


def column_axis(y: float) -> float:
    return COLUMN_HUB[2] + (y - COLUMN_HUB[1]) / math.tan(math.radians(CHIN_ANGLE))


END_Y = (TOP[0] + SILL_Y / FACE_SLOPE - COLUMN_HUB[2]
         + COLUMN_HUB[1] / math.sqrt(3)) / (1 / FACE_SLOPE + 1 / math.sqrt(3))
END = (column_axis(END_Y), END_Y)
FACE_LENGTH = math.dist(TOP, END)


@dataclass(frozen=True)
class DashGeometry:
    face_origin: tuple[float, float, float]
    face_normal: tuple[float, float, float]
    shelf_y: float
    column_entry: tuple[float, float, float]
    chin_line: tuple[tuple[float, float], tuple[float, float]]


DASH_GEOMETRY = DashGeometry(
    (0, SILL_Y, TOP[0] + DASH_SHIFT),
    (0, math.sin(math.radians(FACE_ANGLE)), math.cos(math.radians(FACE_ANGLE))),
    SILL_Y, (-COLUMN_HUB[0], END_Y, END[0] + DASH_SHIFT),
    ((column_axis(BOTTOM_Y) + DASH_SHIFT, BOTTOM_Y), (END[0] + DASH_SHIFT, END_Y)))


def windshield_v(x: float) -> float:
    return WINDSHIELD_Z - CAB_HALF_WIDTH * math.tan(math.radians(FRONT_YAW)) + abs(x) * math.tan(math.radians(FRONT_YAW))


def front_wall(x: float, y: float) -> float:
    return FRONT_WALL_Z + abs(x) * math.tan(math.radians(FRONT_YAW)) + FRONT_SLOPE * (FRONT_WALL_Y - y)


X = (1, 0, 0)
HALF = 23.25
TOP_Z = DASH_GEOMETRY.face_origin[2]
ENTRY_X, _, END_Z = DASH_GEOMETRY.column_entry
BOTTOM_Z = DASH_GEOMETRY.chin_line[0][0]
BUTTON_X = -(CLUSTER_X + CONTROL_SHIFT)


def fascia_point(x, distance, lift=0):
    _, ny, nz = DASH_GEOMETRY.face_normal
    return (x, SILL_Y - distance * nz + lift * ny, TOP_Z + distance * ny + lift * nz)


def fascia(k, images):
    pad = images['PAD']

    def paint(p):
        x, _, z = p
        d = (z - TOP_Z + .035 * DASH_GEOMETRY.face_normal[2]) / DASH_GEOMETRY.face_normal[1]
        if abs(x - BUTTON_X) < 1.5 and d < 3:
            dx = abs(x - BUTTON_X - round(x - BUTTON_X))
            dy = min(abs(d - 1.4), abs(d - 2.45))
            if max(dx, dy) < .26:
                return PAL['black' if max(dx, dy) < .17 else 'chrome']
        if abs(x + .15) < 1.25 and .55 < d < 1.45:
            return PAL['dark_dash' if abs(x + .15) < 1.07 and int(d * 12) % 2 else 'chrome']
        if abs(x - ENTRY_X) < .32 and d > 4.25:
            return PAL['steel' if abs(x - ENTRY_X) < .12 else 'chrome']
        return pad[int(d / FACE_LENGTH * len(pad))][int((HALF - x) / (2 * HALF) * len(pad[0]))]

    k.group('fascia')
    # Centre each asymmetric group on its own tile so the preview's reversed
    # south U and the game agree on the positions of the controls.
    edges = (-HALF, -1.4, 1.1, BUTTON_X - 1.5, BUTTON_X + 1.5, ENTRY_X - .3, ENTRY_X + .3, HALF)
    for left, right in zip(edges, edges[1:]):
        # Leave the shaft opening at the traced intersection.
        length = FACE_LENGTH - (.3 if left < ENTRY_X < right else 0)
        density = 16 if left < BUTTON_X < right or left < 0 < right else 3
        k.strip([fascia_point(left, d, -.035) for d in (0, length)],
                [fascia_point(right, d, -.035) for d in (0, length)],
                paint, res=density, axis=X, thick=.06, margin=0)


def instrument(k, name, image, x, d, width, height, lift):
    k.group(name)
    if name == 'SMALL':
        angle = math.radians(LOWER_ANGLE)
        def point(u, v):
            return (x + u, END_Y - v * math.cos(angle), END_Z + .16 + v * math.sin(angle))
    else:
        def point(u, v):
            return fascia_point(x + u, d + v, lift)
    k.flat([point(u, v) for u, v in ((-width/2, height), (width/2, height),
                                      (width/2, 0), (-width/2, 0))],
           lambda p: PAL['chrome'], res=3, axis=X, margin=0, thick=.04)
    # The original dial markings are one texel wide. Keep the native bitmap through
    # the build-to-game x mirror and the plate exporter's bottom-up row conversion.
    data = bytes(c for row in reversed(image) for pixel in reversed(row) for c in pixel)
    k.cubes[-1] = k.cubes[-1]._replace(tex=Tex(len(image[0]), len(image), data))


def glove_box(k):
    def paint(p):
        x, _, z = p
        d = (z - TOP_Z - .03 * DASH_GEOMETRY.face_normal[2]) / DASH_GEOMETRY.face_normal[1]
        if abs(x + 16.35) < .65 and 1.2 < d < 1.5:
            return PAL['chrome']
        if min(x + 21.4, -11.3 - x, d - .65, 3.35 - d) < .15:
            return PAL['dark_dash']
        return PAL['wood']
    k.group('glove box')
    k.flat([fascia_point(x, d, .03) for x, d in
            ((-21.4, 3.35), (-11.3, 3.35), (-11.3, .65), (-21.4, .65))],
           paint, res=6, axis=X, margin=0, thick=.04)


def shell(k):
    # Zero density selects Kit.flat's minimum 2 x 2 tile for plain vinyl.
    k.group('chin')
    # Extend the chin into the underside of the face to close the outer bend.
    path = [(y, column_axis(y) + DASH_SHIFT) for y in (BOTTOM_Y - .02, END_Y + .02)]
    def row(x):
        return [(x, y, z) for y, z in path]
    for left, right in ((-HALF, ENTRY_X - .52), (ENTRY_X + .52, HALF)):
        k.strip(row(left), row(right), lambda p: PAL['dark_dash'], axis=X,
                thick=.08, margin=0, res=0)

    k.group('underside')
    k.flat([(-HALF, BOTTOM_Y, BOTTOM_Z + .03), (HALF, BOTTOM_Y, BOTTOM_Z + .03),
            (0, BOTTOM_Y, front_wall(0, BOTTOM_Y) + DASH_SHIFT + .5)],
           lambda p: PAL['dark_dash'], axis=X, margin=0, bleed=.12, thick=.06, res=3)


def shelf_edges(box):
    # The yawed edges give the V a straight silhouette independent of texel density.
    tip = windshield_v(0)
    length = HALF / math.cos(math.radians(FRONT_YAW))
    for side in (-1, 1):
        rim = box(side * .085, 34.88, tip, side * length, SILL_Y, tip + .6,
                  "dash_pad", [0, -side * FRONT_YAW, 0], [0, SILL_Y, tip])
        del rim["uv"]["south"]
        yield rim
    yield box(-DASH_HALF_WIDTH, 34.87, -53.035, DASH_HALF_WIDTH, SILL_Y, TOP_Z + .035, "dash_pad")


def shelf(k):
    k.group('windshield shelf')
    # Bury the raster edge between the two faces of the windshield trim.
    y = SILL_Y - .06
    k.flat([(-HALF, y, TOP_Z), (-HALF, y, windshield_v(HALF) + .25),
            (0, y, windshield_v(0) + .25), (HALF, y, windshield_v(HALF) + .25),
            (HALF, y, TOP_Z)], lambda p: PAL['dash_pad'],
           axis=X, thick=.06, margin=0, bleed=0, res=4)


def end_edges(box):
    # Cover the raster ends with straight rims along the fascia and chin.
    for side in (-1, 1):
        inner, outer = side * 22.88, side * (HALF + .04)
        yield box(inner, SILL_Y - FACE_LENGTH, TOP_Z - .32, outer, SILL_Y, TOP_Z - .01,
                  "dash", [FACE_ANGLE, 0, 0], [0, SILL_Y, TOP_Z])
        length = math.hypot(END_Y - BOTTOM_Y, END_Z - BOTTOM_Z)
        yield box(inner, END_Y - length, END_Z - .35, outer, END_Y, END_Z + .02,
                  "dash", [-30, 0, 0], [0, END_Y, END_Z])


def end_caps(k):
    k.group('end cap')
    for x in (-23.1, 23.1):
        profile = [(BOTTOM_Y, front_wall(x, BOTTOM_Y) + DASH_SHIFT - .4),
                   (BOTTOM_Y, BOTTOM_Z), (END_Y, END_Z), (SILL_Y, TOP_Z),
                   (SILL_Y, windshield_v(x))]
        k.flat([(x, y, z) for y, z in profile], lambda p: PAL['dash'],
               axis=(0, 0, 1), margin=0, bleed=.04, res=4, thick=.3)


def firewall(k):
    k.group('firewall')
    # Each half has both the windshield yaw and the firewall lean. The projected
    # rectangle extends across the centre joint, hiding the inside of the V.
    for left, right in ((-DASH_HALF_WIDTH, 0), (0, DASH_HALF_WIDTH)):
        def point(x, y):
            return (x, y, front_wall(x, y) + DASH_SHIFT + .7)
        k.flat([point(left, WALL_BASE_Y), point(right, WALL_BASE_Y),
                point(right, CORE_TOP_Y - .02), point(left, CORE_TOP_Y - .02)],
               lambda p: PAL['dark_dash'], axis=(1, 0, math.copysign(math.tan(math.radians(FRONT_YAW)), right + left)),
               thick=.08, margin=0, bleed=.43, res=0)
