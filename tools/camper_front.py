"""Squared camper nose and folded cab-over (ADRs 0199, 0226 and 0234)."""

import math
from functools import cache

from plate_kit import Kit, Tex, add, mul, norm, sub
from tool_loader import load_tool

kit = load_tool("camper_kit")
camper_plates = load_tool("camper_plates")
cube_tilt = load_tool("cube_tilt")
Material = camper_plates.camper_regions.Material
BOTTOM, FRONT, HW = kit.BOTTOM, kit.FRONT, kit.HW
ROOF, SIDE0, TOP_FRONT, WS_Z = kit.ROOF, kit.SIDE0, kit.TOP_FRONT, kit.WS_Z
MIRROR_CHROME_REGION = kit.MIRROR_CHROME_REGION
MIRROR_THIN_UV = kit.MIRROR_THIN_UV
box = kit.box

AREA = "front"
ALLOCATION = 400
ASSEMBLIES: dict[str, int] = {"front_panels": 4}

FRONT_YAW = WS_YAW = 8
EDGE_INSET = .4
FRONT_LEAN_SLOPE = .15
FRONT_LEAN = math.degrees(math.atan(FRONT_LEAN_SLOPE))
LEAN_SIN, LEAN_COS = math.sin(math.radians(FRONT_LEAN)), math.cos(math.radians(FRONT_LEAN))
YAW_TAN, YAW_COS = math.tan(math.radians(FRONT_YAW)), math.cos(math.radians(FRONT_YAW))
EDGE_BACK = 1
NOSE_Z = FRONT + .5 + EDGE_BACK - HW * YAW_TAN
PANEL_TOP = BOTTOM + (34 - BOTTOM) / LEAN_COS
SILL_TOP = NOSE_Z - (34 - BOTTOM) * FRONT_LEAN_SLOPE
WS_APEX = WS_Z - HW * YAW_TAN
BUMPER_SLOPE = .25
GRILLE_HALF = HW - EDGE_INSET
DIVIDER = GRILLE_HALF * 7.5 / 19.5
FRAME = .45
PITCH = .9
PODS = ((17.8, 13, 2.1, 2.6, "lens"), (13.9, 12.6, 1.1, 1.4, "amber"))
WHITE, CHROME, STEEL, BLACK = (kit.PALETTE[s] for s in ("white", "chrome", "steel", "black"))
X = (1, 0, 0)


def shade(color, factor):
    return tuple(min(255, round(c * factor)) for c in color[:3])


def grille(p):
    x, h, _ = p
    x = abs(x)
    if h >= 33:
        return WHITE
    if h >= 19:
        distance = h - 19.5
        background = kit.PALETTE["grille"]
        if min(abs(x - DIVIDER), GRILLE_HALF - x) < .4:
            return shade(background, .7)
    else:
        distance = 18.95 - h
        edge = 8 + 4 * (h - 8) / 11
        if h < BOTTOM + FRAME or x >= edge - FRAME:
            return BLACK
        background = BLACK
    row = distance % PITCH
    if distance < 0 or row >= FRAME:
        return shade(background, 1.12 if row < .7 else 1.52)
    return shade(kit.PALETTE["slat"], 1.07 if row < .18 else .96)


def frame(p):
    x, h, _ = p
    x = abs(x)
    if x >= GRILLE_HALF or 19 <= h <= 33 and (
            min(h - 19, 33 - h, GRILLE_HALF - x) < FRAME or abs(x - DIVIDER) < FRAME / 2):
        return CHROME
    if h < 19:
        if 0 <= x - (8 + 4 * (h - 8) / 11) < FRAME:
            return CHROME
    return None


def panel_point(side, x, h, depth):
    nose = (0, BOTTOM + (h - BOTTOM) * LEAN_COS, NOSE_Z - (h - BOTTOM) * LEAN_SIN)
    turn = cube_tilt.panel_matrix(FRONT_LEAN, -side * FRONT_YAW)
    return add(nose, cube_tilt.apply_matrix(turn, (side * x, 0, depth)))


def panels(k, paint, depth):
    # The lean drifts sideways after yaw. Cut the tile along the true centre line
    # and leave half a texel of overlap so the two halves close at every height.
    mid = (BOTTOM + PANEL_TOP) / 2

    def sample(p):
        x, h, _ = p
        offset = YAW_TAN * ((h - mid) * LEAN_SIN - depth * LEAN_COS)
        if x + offset < -.12:
            return None
        return paint(p)

    a, b = -.45, HW / YAW_COS - .27
    k.flat([(a, BOTTOM, 0), (b, BOTTOM, 0), (b, PANEL_TOP, 0), (a, PANEL_TOP, 0)],
           sample, margin=0, axis=X, res=6 / PITCH if paint is frame else 4 / PITCH, thick=.04)
    local = k.cubes.pop()
    for side in (-1, 1):
        basis = tuple(zip(*cube_tilt.panel_matrix(FRONT_LEAN, -side * FRONT_YAW)))
        center = panel_point(side, local.center[0], mid, depth)
        k.cubes.append(local._replace(center=center, basis=basis))


def band(k, a, b, profile, color):
    def row(x):
        return [(x, y, z) for y, z in profile]
    k.strip(row(a), row(b), lambda p: color, axis=X, margin=0, thick=.04, res=2)


def rail(k, a, b, start, end, depth, color):
    """A trim strip with exposed edges along a line in the side elevation."""
    y, z = start
    dy, dz = end[0] - y, end[1] - z
    tangent = norm((0, dy, dz))
    center = ((a + b) / 2, y + dy / 2, z + dz / 2)
    half = (abs(b - a) / 2, math.hypot(dy, dz) / 2, depth / 2)
    k.box(sub(center, half), add(center, half), color, (X, tangent, (0, -tangent[2], tangent[1])))


def bumper(k):
    low = FRONT - 2.5 + 5 * BUMPER_SLOPE
    high = FRONT - 2.5
    for x, outer, offset in ((-23.5, 23.5, 0), (-24.5, -23.5, 1.5), (23.5, 24.5, 1.5)):
        profile = [(3, low + offset), (8, high + offset), (8, high + 4 + offset),
                   (3, low + 4 + offset), (3, low + offset)]
        band(k, x, outer, profile, STEEL)
        for edge in (x, outer):
            if offset and abs(edge) == 23.5:
                edge = math.copysign(23.53, edge)
            k.flat([(edge, y, z) for y, z in profile[:-1]], lambda p: STEEL,
                   axis=(0, 0, -1), margin=0, thick=.04, res=2)


def ribs(p):
    return kit.region_pixel(kit.RIB_REGION, 0, math.floor((ROOF - p[1]) * kit.RIB_TEXELS_PER_PX))


def sides(k, profile, paint):
    for x in (-HW + .035, HW - .035):
        k.flat([(x, y, z) for y, z in profile], paint, axis=(0, 0, -1), margin=0, thick=.04, res=2)


def trim(k):
    rail(k, -23.5, 23.5, (7.6, -58.45), (8, -58.55), .14, CHROME)
    rail(k, -.45, .45, (32.7, SILL_TOP - .05), (34, SILL_TOP - .25), .4, CHROME)
    rail(k, -.45, .45, (34, SILL_TOP), (35.95, WS_APEX), .3, CHROME)
    rail(k, -.3, .3, (49.5, WS_APEX - .5), (52, -62), .35, CHROME)
    for s in (-1, 1):
        # The divider and corner mouldings stand proud of the slats when
        # viewed along the grille from the side.
        x = DIVIDER * YAW_COS
        z = NOSE_Z + x * YAW_TAN
        rail(k, s * (x - .22), s * (x + .22), (19, z - 1.65), (32.7, z - 3.705), .68, CHROME)
        for a, b in (((8, -54.47), (34, -58.37)), ((34, -58.4), (35.8, WS_Z)),
                     ((35.8, WS_Z), (35.8, SIDE0)), ((49.5, -54), (56, -59)),
                     ((56, -59), (64, TOP_FRONT))):
            rail(k, s * (HW - .4), s * (HW + .2), a, b, .57, CHROME)


def bezels(k):
    # The lenses turn about z only. Keep the rim concentric in that same
    # plane, just behind the lens face, even at the low outer corner.
    for side in (-1, 1):
        for x, h, _, outer, _ in PODS:
            cx, cy, cz = panel_point(side, x, h, -.65)
            def rim(p):
                d = math.hypot(p[0] - cx, p[1] - cy)
                if d <= outer:
                    return shade(CHROME, 1.08 if p[1] >= cy else .98)
            k.flat([(cx + dx * outer, cy + dy * outer, cz + .06)
                    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                   rim, axis=X, margin=0, res=14, thick=.04)


def sill(k):
    # The sill rises toward the glass. Narrow chords keep the step at
    # each exposed edge under .04 px without adding a compound turn.
    width = .6
    for i in range(round(HW / width)):
        a = i * width
        dz = (a + width / 2) * YAW_TAN
        for side in (-1, 1):
            rail(k, side * a, side * (a + width), (33.92, SILL_TOP + dz),
                 (35.8, WS_APEX + dz), .25, WHITE)


def cab_over(k):
    def skin(p):
        x, y, _ = p
        edge = 52 + 4 * abs(x) / HW
        if y < edge - .08:
            return None
        line = int((ROOF - y) * 8) % 2
        return (255, 255, 247) if line or y < edge else (242, 240, 231)

    def profile(x):
        return [(x, 52, -62), (x, 56, -59), (x, ROOF, TOP_FRONT)]

    k.strip(profile(HW), profile(-HW), skin, axis=X, margin=0, thick=.04, res=6.4)
    # Above the chevrons every column carries the same fine lines.
    upper = k.cubes.pop()
    tile = upper.tex
    rows = b"".join(tile.rgba[i:i + 8] for i in range(0, len(tile.rgba), 4 * tile.w))
    k.cubes.append(upper._replace(tex=Tex(2, tile.h, rows)))
    # Plates are centred on the profile. Align the exposed faces with the roof.
    cap_back = WS_Z + 6
    top = ROOF - .02
    band(k, -HW, HW, [(top, TOP_FRONT), (top, cap_back)], WHITE)
    band(k, -HW, HW, [(ROOF, cap_back - .02), (49.52, cap_back - .02), (49.52, WS_Z)], WHITE)
    k.flat([(-HW, 49.56, -53.5), (0, 49.56, WS_APEX), (HW, 49.56, -53.5)],
           lambda p: WHITE, axis=X, margin=0, thick=.04, res=2)
    # Level chords follow the old nose and wall profiles independently.
    # Their depth closes the steps on the underside of the overhang.
    for side in (-1, 1):
        for i in range(13):
            y = 49.75 + .5 * i
            x = HW * max(0, y - 52.25) / 4
            if y < 52:
                z = WS_APEX - .5 + (-62 - WS_APEX + .5) * (y - 49.5) / 2.5
            else:
                # Keep the top corner behind the sloping skin by one plate thickness.
                z = -62 + .75 * (y + .25 - 52) + .04
            edge = -54 - 5 * (y - 49.5) / 6.5
            axis = norm((HW - x, 0, side * (edge - z)))
            normal = (-axis[2], 0, axis[0])
            center = add((side * (HW + x) / 2, y, (z + edge) / 2), mul(normal, .55))
            half = (math.hypot(HW - x, edge - z) / 2, .25, .55)
            k.box(sub(center, half), add(center, half), shade(WHITE, .985), (axis, (0, 1, 0), normal))


def wipers(k):
    for x, side in ((-14, -1), (5, 1)):
        z = WS_APEX + abs(x) * YAW_TAN - .3
        def paint(p):
            return BLACK if abs(p[1] - 36.9 - (p[0] - x) * math.tan(math.radians(25))) < .33 and p[0] - x < 7.3 else None
        k.flat([(x, 36.5, 0), (x + 8, 36.5, 0), (x + 8, 40.9, 0), (x, 40.9, 0)],
               paint, axis=X, margin=0, res=6)
        blade = k.cubes.pop()
        basis = tuple(zip(*cube_tilt.panel_matrix(0, -side * WS_YAW)))
        k.cubes.append(blade._replace(center=add((x, 38.7, z), mul(basis[0], 4)), basis=basis))


@cache
def _pieces() -> tuple[camper_plates.Piece, ...]:
    pieces = []

    def draw(material, fn, *args, assembly=None):
        k = Kit()
        k.group(fn.__name__)
        fn(k, *args)
        for cube in k.cubes:
            cut = cube.tex and 0 in cube.tex.rgba[3::4]
            pieces.append(camper_plates.Piece(cube, "body_cutout" if cut else "body", material, assembly))

    draw(Material.SLAT, panels, grille, .08, assembly="front_panels")
    draw(Material.CHROME, panels, frame, -.13, assembly="front_panels")
    draw(Material.CHROME, bezels)
    draw(Material.BRUSHED_STEEL, bumper)
    draw(Material.STONE, band, -4.5, 4.5, [(4, -57.7), (6.4, -58.3)], WHITE)
    draw(Material.CHROME, trim)
    draw(Material.SKIRT, sides, [(8, -54.5), (15, -55.55), (15, SIDE0), (8, SIDE0)], lambda p: kit.PALETTE["tan"])
    draw(Material.STONE, sides, [(15, -55.55), (34, -58.4), (36, WS_Z), (36, SIDE0), (15, SIDE0)], ribs)
    draw(Material.STONE, sides, [(35.4, -52.9), (49.5, -52.9), (49.5, -50.5), (35.4, -50.5)], ribs)
    draw(Material.STONE, sides, [(49.5, -54), (56, -59), (64, TOP_FRONT), (64, -47.5), (49.5, -47.5)], ribs)
    draw(Material.STONE, sill)
    draw(Material.STONE, cab_over)
    draw(Material.MATTE, wipers)
    return tuple(pieces)


def register_regions(registry):
    camper_plates.register(registry, AREA, _pieces())


def build() -> kit.AreaCubes:
    kit.prepare_layout()
    result = camper_plates.emit(kit.REGISTRY, AREA, _pieces())
    # Both halves sample one tile. U runs towards the fold on the reflected half.
    for panel in result.assemblies["front_panels"]:
        del panel["uv"]["south"]
        if panel["pivot"][0] < 0:
            for face in panel["uv"].values():
                face["uv"][0] += face["uv_size"][0]
                face["uv_size"][0] *= -1
    body = result["body"]
    for cube in body:
        if cube.group == "sill":
            # The pane hides the back edge and the next chord hides the
            # inward edge. Leave the top, the front lip and the outer return.
            for face in ("up", "south", "west" if cube["pivot"][0] > 0 else "east"):
                del cube["uv"][face]
    for side in (-1, 1):
        for x, h, radius, _, color in PODS:
            # The radial lamp boxes keep their swatches and turn about z alone.
            center = panel_point(side, x, h, -.65)
            half = (radius, radius * math.tan(math.pi / 32), .15)
            for angle in kit.STEPS_32:
                body.append(box(*sub(center, half), *add(center, half), color, [0, 0, angle], center))

    def ws_piece(sx, a, b, y0, y1, w0, w1, color):
        """A cube on pane sx: a and b are distances along the pane from the centre line, over the true x."""
        x0, x1 = sorted((sx * a / YAW_COS, sx * b / YAW_COS))
        return box(x0, y0, WS_APEX + w0, x1, y1, WS_APEX + w1, color, [0, -sx * WS_YAW, 0], [0, (y0 + y1) / 2, WS_APEX])

    windshield = []
    for sx in (-1, 1):
        windshield.append(ws_piece(sx, 0.7, HW - EDGE_INSET - 0.6, 36, 49.5, 0.2, 0.4, "glass"))
        windshield.append(ws_piece(sx, HW - EDGE_INSET - 0.6, HW - EDGE_INSET, 36, 49.5, -0.2, 0.6, "black"))
        windshield.append(ws_piece(sx, 0, HW - EDGE_INSET, 35.4, 36, -0.2, 0.6, "black"))
        windshield.append(ws_piece(sx, 0, HW - EDGE_INSET, 49.5, 50.1, -0.2, 0.6, "black"))
        windshield.append(ws_piece(sx, HW - EDGE_INSET, HW, 35.4, 50.1, -0.2, 0.6, "aluminium"))
    windshield.append(box(-0.7, 36, WS_APEX - 0.2, 0.7, 49.5, WS_APEX + 0.6, "chrome"))
    body.extend(windshield)
    for sx in (-1, 1):
        body.append(ws_piece(sx, 0, HW, 49.2, 49.7, -0.8, 1.7, "chrome"))
    mirror = []
    # Roof-edge lamps: a clearance dome near each corner and three identification lamps at the centre,
    # the middle one a flat lens.
    for x, half, dome in ((-21.5, 0.7, True), (-6, 0.7, True), (0, 1.2, False), (6, 0.7, True), (21.5, 0.7, True)):
        body.append(box(x - half - 0.2, ROOF - 0.1, TOP_FRONT - 0.1, x + half + 0.2, ROOF + 0.1, TOP_FRONT + 1.1, "chrome"))
        body.append(box(x - half, ROOF - 0.1, TOP_FRONT, x + half, ROOF + 0.7, TOP_FRONT + 1.0, "marker_amber"))
        if dome:
            body.append(box(x - 0.4, ROOF + 0.7, TOP_FRONT + 0.2, x + 0.4, ROOF + 1.0, TOP_FRONT + 0.8, "marker_amber"))
    for sx in (1, -1):
        # Rectangular side marker high on the wall, just behind the upper leg of the molding
        x0, x1 = sorted((sx * HW, sx * (HW + 0.25)))
        body.append(box(x0, 60.4, -51.8, x1, 61.8, -49.2, "amber"))
        # West-coast mirrors, as on the owner's photo: a chrome rod standing off the front pillar on
        # two brackets, carrying a tall rectangular housing strapped twice across its back. All of it
        # sits in the mirror bone, so one pass can draw it with the PBR texture set (ADR 0234).
        def xs(a, b):
            return min(sx * a, sx * b), max(sx * a, sx * b)
        mz = WS_Z + 3
        MY0, MY1, MX0, MX1 = 37, 47.5, HW + 0.8, HW + 6.2
        for by in (35.5, 49.5):  # brackets from the pillar out to the rod
            x0, x1 = xs(HW, HW + 3)
            mirror.append(box(x0, by - 0.3, mz - 0.3, x1, by + 0.3, mz + 0.3, MIRROR_CHROME_REGION, uv_size=MIRROR_THIN_UV))
        x0, x1 = xs(HW + 2.6, HW + 3.4)
        mirror.append(box(x0, 35.2, mz - 0.4, x1, 49.8, mz + 0.4, MIRROR_CHROME_REGION, uv_size=MIRROR_THIN_UV))  # rod
        x0, x1 = xs(MX0, MX1)
        mirror.append(box(x0, MY0, mz + 0.4, x1, MY1, mz + 1.2, MIRROR_CHROME_REGION))
        x0, x1 = xs(MX0 - 0.1, MX1 + 0.1)
        for strap_y in (MY0 + 3.3, MY1 - 3.3):
            mirror.append(box(x0, strap_y - 0.15, mz + 0.3, x1, strap_y + 0.15, mz + 1.3, MIRROR_CHROME_REGION, uv_size=MIRROR_THIN_UV))

    result["mirror"] = mirror
    return result
