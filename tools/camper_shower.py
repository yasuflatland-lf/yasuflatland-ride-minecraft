"""Build the camper shower area."""

import math
from functools import cache

from plate_kit import Kit, cross, norm, sub
from tool_loader import load_tool

camper_plates = load_tool("camper_plates")
Material = camper_plates.camper_regions.Material

kit = load_tool("camper_kit")
AreaCubes = kit.AreaCubes
CEIL = kit.CEIL
FLOOR = kit.FLOOR
box = kit.box

AREA = "shower"
ALLOCATION: int = 250
ASSEMBLIES: dict[str, int] = {}


SHOWER_HINGE = [8, 0, 54]
# Where the spray leaves: the middle of the underside of the shower head that 2/9 modeled on the
# shower-toilet's rear wall, so the water comes out of the visible head (ADR 0094).
SHOWER_HEAD = [20.5, 44.5, 53.75]


TILE_PITCH = 1.6
ROOM_Y = (16.3, 60.5)
ROOM_X = (8.65, 22.74)
ROOM_Z = (41.15, 55.49)
HEAD_RADIUS = 1.0
TILE_RISE = .035
FRONT_TILE_Z = 41.16
WALL_DENSITY = 6.25
GRIP_ENDS = ((20.0, 45.05, 54.15), (17.2, 42.5, 54.15))
HOSE_START = (16.9, 41.35, 54.15)
HOSE_WIDTH = 2.7
HOSE_DROP = 13.1
HOSE_END_DROP = 3.8
HOSE_RADIUS = 0.08
COLORS = {name: kit.PALETTE[name] for name in ("ivory", "white", "chrome", "steel")}
COLORS["dark"] = kit.PALETTE["grille"]


def room_base() -> AreaCubes:
    body = []
    # Shower-toilet room in the rear right corner (cell z = -3, two layers), door to the aisle.
    SHOWER_Z = (40.5, 41.1)  # front partition
    body.append(box(8, FLOOR, SHOWER_Z[0], 22.8, CEIL - 0.2, SHOWER_Z[1], "ivory"))
    body.append(box(8, FLOOR, SHOWER_Z[1], 8.6, CEIL - 0.2, 42, "ivory"))  # front jamb
    body.append(box(8, FLOOR, 54, 8.6, CEIL - 0.2, 55.5, "ivory"))  # rear jamb, short of the rear wall
    body.append(box(8, 52, 42, 8.6, CEIL - 0.2, 54, "ivory"))  # header
    body.append(box(9, FLOOR, SHOWER_Z[1], 22.8, FLOOR + 0.3, 55.5, "white"))  # shower tray
    body.append(box(10.5, FLOOR + 0.3, 52, 11.5, FLOOR + 0.35, 53, "black"))  # drain
    body.append(box(14, FLOOR, 45.5, 20, 22, 50.5, "white"))  # toilet bowl
    body.append(box(13, 22, 45, 20, 23, 51, "ivory"))  # seat, 7 px up like the dinette
    body.append(box(19, 23, 45, 19.5, 31, 51, "ivory"))  # raised lid
    body.append(box(19.5, 26, 44.5, 22.6, 34, 51.5, "white"))  # tank
    body.append(box(ROOM_X[0], ROOM_Y[0], ROOM_Z[1], 22.75, ROOM_Y[1], 55.53, "ivory"))
    body.append(box(ROOM_X[1], ROOM_Y[0], ROOM_Z[0], 22.78, ROOM_Y[1], ROOM_Z[1], "ivory"))
    return AreaCubes({'body': body})


def hash_noise(x: float, y: float, seed: int = 0) -> float:
    n = (int(x) * 374761393 + int(y) * 668265263 + seed * 144269) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 65535) / 32767.5 - 1


def noise(x: float, y: float, seed: int = 0) -> float:
    a, b = math.floor(x), math.floor(y)
    u, v = x - a, y - b
    u, v = u*u*(3-2*u), v*v*(3-2*v)
    return ((1-u)*hash_noise(a,b,seed) + u*hash_noise(a+1,b,seed))*(1-v) + \
        ((1-u)*hash_noise(a,b+1,seed) + u*hash_noise(a+1,b+1,seed))*v


def tinted(base: tuple[int, ...], delta: float) -> tuple[int, int, int, int]:
    return tuple(max(0, min(255, round(c + delta))) for c in base[:3]) + (255,)


def tile_glaze(u: float, v: float) -> tuple[int, int, int, int]:
    cloud = 12*noise(u/.85,v/.92,23) + 6*noise(u/.34,v/.39,24)
    # Warped Voronoi boundaries form the fine non-directional crazed glaze.
    qx = u*1.5 + .16*noise(u*2,v*2,90)
    qy = v*1.5 + .16*noise(u*2,v*2,91)
    ix,iy = math.floor(qx),math.floor(qy)
    ds = sorted(math.hypot(qx-(a+.5+.37*hash_noise(a,b,92)),
                           qy-(b+.5+.37*hash_noise(a,b,93)))
                for a in range(ix-1,ix+2) for b in range(iy-1,iy+2))
    crack = max(0,1-(ds[1]-ds[0])/.12)*11
    return tinted((194,182,149,255),cloud-crack)


def head_pixel(p) -> tuple[int, int, int, int]:
    dx, dy = p[0] - SHOWER_HEAD[0], p[2] - SHOWER_HEAD[2]
    if math.hypot(dx, dy) > HEAD_RADIUS:
        return (*COLORS["ivory"][:3], 0)
    color = COLORS['steel']
    for radius, holes in ((.18, 6), (.38, 12), (.59, 18), (.79, 24)):
        angle = round(round(math.atan2(dy, dx) / (2 * math.pi) * holes, 12)) * 2 * math.pi / holes
        distance = round(math.hypot(dx - radius * math.cos(angle), dy - radius * math.sin(angle)), 12)
        if distance < .034:
            color = COLORS['dark']
        elif distance < .052:
            color = COLORS['chrome']
    return COLORS['ivory'] if math.hypot(dx, dy) > .87 else color


def tile_color(u, y):
    v = ROOM_Y[1] - y
    color = tile_glaze(u, v)
    # Subpixel grout shares a sample with the highlight and shadow of the tile lip.
    a, b = u % TILE_PITCH, (y - ROOM_Y[0]) % TILE_PITCH
    edge = .5 / WALL_DENSITY
    if min(a, b, TILE_PITCH - a, TILE_PITCH - b) < edge:
        return tinted(color, 18)
    if min(a, TILE_PITCH - b) < 3 * edge:
        return tinted(color, -4)
    return color


def walls(k):
    x0, x1 = ROOM_X
    z0, z1 = ROOM_Z
    bottom, top = ROOM_Y
    # A textured plate cannot be carved. Continue the two notched walls below
    # the wheel-well lip only as far as the opening, in the same tile phase.
    left, _, _, _, lip, rear = next(h for h in kit.wheel_well_holes() if h[0] > 0 and h[2] > 0)

    def panel(side, at, start, end, low, high):
        def point(u, y):
            return (at, y, u) if side else (u, y, at)

        def paint(p):
            return tile_color(p[2] - z0 if side else p[0] - x0, p[1])

        k.flat([point(start, low), point(end, low), point(end, high), point(start, high)],
               paint, axis=(0, 0, 1) if side else (1, 0, 0), res=WALL_DENSITY,
               margin=0, thick=TILE_RISE)

    panel(False, z1 - TILE_RISE / 2, x0, x1, bottom, top)
    panel(False, FRONT_TILE_Z + TILE_RISE / 2, x0, x1, lip, top)
    panel(False, FRONT_TILE_Z + TILE_RISE / 2, x0, left, bottom, lip)
    panel(True, x1 - TILE_RISE / 2, z0, z1, lip, top)
    panel(True, x1 - TILE_RISE / 2, rear, z1, bottom, lip)


def head(k):
    x, y, z = SHOWER_HEAD
    k.flat([(x+i, y+.015, z+j) for i, j in ((-1,-1), (1,-1), (1,1), (-1,1))],
           head_pixel, axis=(1, 0, 0), margin=0, thick=.03, res=32)


def neck(k):
    x, y, z = SHOWER_HEAD
    # The edge is visible from the aisle. Join the face to the cap with short chords.
    rim = [(x+math.cos(i*math.pi/8), z+math.sin(i*math.pi/8)) for i in range(17)]
    for a, b in zip(rim, rim[1:]):
        a, b = sorted((a, b))
        k.flat([(a[0], y, a[1]), (b[0], y, b[1]), (b[0], y+.78, b[1]), (a[0], y+.78, a[1])],
               lambda p: COLORS["ivory"], axis=(b[0]-a[0], 0, b[1]-a[1]), margin=0, thick=.05, res=2)


def cap(k):
    x, y, z = SHOWER_HEAD
    def paint(p):
        return (*COLORS["white"][:3], 255 if math.hypot(p[0]-x, p[2]-z) <= 1 else 0)
    k.flat([(x+i, y+.765, z+j) for i, j in ((-1,-1), (1,-1), (1,1), (-1,1))],
           paint, axis=(1, 0, 0), margin=0, thick=.03, res=16)


def bracket(k):
    def paint(p):
        x, y = p[0]-17.2, p[1]-42.4
        if math.hypot(x, y) > .77:
            return (*COLORS["dark"][:3], 0)
        for sign in (-1, 1):
            dx, dy = x + sign*.42, y - sign*.33
            if math.hypot(dx, dy) < .11 and abs(dy) > .022:
                return COLORS["chrome"]
        return COLORS["dark"]

    k.flat([(17.2+i, 42.4+j, 55.32) for i,j in ((-.77,-.77), (.77,-.77), (.77,.77), (-.77,.77))],
           paint, axis=(1, 0, 0), margin=0, thick=.04, res=24)


def orient_segments(k, points, width):
    # Kit.bar runs along local Z. Put the length on Y for a single in-plane turn.
    for i, (a, b) in enumerate(zip(points, points[1:])):
        along = norm(sub(b, a))
        z = (0, 0, 1)
        cube = k.cubes[i]
        k.cubes[i] = cube._replace(size=(width, cube.size[2], width),
                                   basis=(cross(along, z), along, z))


def hose(k):
    x, y, z = HOSE_START
    points = [(x + HOSE_WIDTH*t, y - HOSE_DROP*math.sin(math.pi*t) - HOSE_END_DROP*t, z)
              for t in (0, .27, .42, .49, .53, .57, .64, .79, 1)]
    width = 2 * HOSE_RADIUS
    k.tube(points, width, COLORS["steel"])
    orient_segments(k, points, width)


def grip(k):
    points = [*GRIP_ENDS, (16.9, 41.8, 54.15)]
    width = .52
    for a, b in zip(points, points[1:]):
        k.bar(a, b, width, width, COLORS["ivory"])
    orient_segments(k, points, width)


def inset(k):
    a, b = GRIP_ENDS
    side = cross(norm(sub(a, b)), (0, 0, 1))
    def point(p, sign):
        return (p[0]+sign*.12*side[0], p[1]+sign*.12*side[1], 53.87)
    start, end = (19.62, 44.71), (18.13, 43.35)
    k.flat([point(start,-1), point(end,-1), point(end,1), point(start,1)],
           lambda p: COLORS["dark"], axis=side, margin=0, thick=.045, res=2)


@cache
def _pieces() -> tuple[camper_plates.Piece, ...]:
    pieces = []
    for draw, bone, material in (
        (walls, "body", Material.TILE),
        (head, "body_cutout", Material.METAL),
        (neck, "body", Material.LACQUER),
        (cap, "body_cutout", Material.STONE),
        # The grille swatch uses default roughness 255. Carpet is closest at 250.
        (bracket, "body_cutout", Material.CARPET),
        (grip, "body", Material.LACQUER),
        (inset, "body", Material.METAL),
        (hose, "body", Material.METAL),
    ):
        k = Kit()
        k.group(draw.__name__)
        draw(k)
        pieces.extend(camper_plates.Piece(c, bone, material) for c in k.cubes)
    return tuple(pieces)


def register_regions(registry):
    camper_plates.register(registry, AREA, _pieces())


def build() -> AreaCubes:
    kit.prepare_layout()
    result = camper_plates.emit(kit.REGISTRY, AREA, _pieces())
    result.merge(room_base())
    result["body"].extend([
        box(16.93, 42.15, 54.4, 17.47, 42.65, 55.3, "chrome"),
        box(16.83, 42.03, 54.03, 17.57, 42.77, 54.48, "chrome"),
        box(16.65, 41.35, 53.9, 17.15, 41.85, 54.4, "chrome"),
        box(19.35, 37.25, 53.9, 19.85, 37.75, 54.4, "chrome"),
    ])
    return result
