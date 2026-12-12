"""Plate-built scooter saddle, tail light and number plate."""

import math
from functools import cache

from tool_loader import load_tool

dims = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
plates = load_tool("plate_kit")
adapter = load_tool("scooter_plates")
body = load_tool("scooter_body")

ALLOCATION: int = 200
ASSEMBLIES: dict[str, int] = {
    "rear_seat": 102,
    "rear_lamp": 42,
    "rear_dome": 19,
    "rear_cage": 10,
    "rear_flange": 2,
    "rear_plate": 8,
}

# Profile and half-width measured in the calibrated side view of the spike.
SEAT_OUTLINE = ((165, 267), (165, 240), (170, 224), (180, 214), (193, 216), (212, 226), (260, 231),
                (310, 230), (354, 226), (386, 220), (393, 229), (397, 242), (391, 251), (360, 258),
                (280, 265), (200, 269))
SEAT_WIDTH = ((165, 1.86), (170, 2.2), (182, 2.32), (240, 2.32), (270, 2.26), (310, 1.83),
              (350, 1.31), (382, 0.9), (392, 0.82), (396, 0.74), (397, 0.65))
SEAT_RING_PHOTO_X = (165.05, 170, 182, 205, 240, 295, 345, 382, 396.95)

SEAT_CROWN_ARC = (.3, .5, .7)
SEAT_SHOULDER_ARC = .125
SEAT_SIDE_SLOPE = .19
SEAT_SEAM_BAND = .14
SEAT_BELLY_DROP = .145
SEAT_DENSITY = 14
HIDDEN_DENSITY = 4
LAMP_DENSITY = 18
PLATE_SKIN = .018
EDGE_BLEED = .043

LAMP_CENTER_Y = 9.774
LAMP_SCALE = .9
LAMP_TILT = -.23
LAMP_OFFSET = .45
LAMP_EMBED = .13
LAMP_SQUARENESS = 3
LAMP_HOUSING = ((.97, .48, -.46), (1.15, .48, -.06), (1.19, .56, .68), (1.13, .61, .98))
LAMP_LOWER = ((.82, .10, -.72, -.62), (1.08, .13, .10, -.61), (.92, .09, .75, -.54))
CHROME = (185, 194, 197)
DARK_CHROME = (77, 85, 89)
LAMP_STOPS = ((0, (63, 5, 8)), (.57, (124, 13, 17)), (1, (180, 58, 48)))

PLATE_TILT = -.36
PLATE_WIDTH = 3.
PLATE_HEIGHT = 3.3
PLATE_INK = (29, 60, 107)
PLATE_PAPER = (242, 242, 238)
PLATE_BORDER = 5
FASTENER_X = 1.32
FASTENER_Y = 1.47
FASTENER_HALF = .065
PLATE_GRID = (128, 140)
LINE_ROWS = ((18, 64), (78, 124))
GLYPH_SCALE = 6
GLYPHS = {
    "M": ("10001", "11011", "10101", "10101", "10001", "10001", "10001"),
    "D": ("11110", "10001", "10001", "10001", "10001", "10001", "11110"),
    "R": ("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
    "3": ("01110", "10001", "00001", "00110", "00001", "10001", "01110"),
    "9": ("01110", "10001", "10001", "01111", "00001", "10001", "01110"),
}


def _span_at(x):
    ys = [a[1] + (x-a[0])*(b[1]-a[1])/(b[0]-a[0])
          for a, b in zip(SEAT_OUTLINE, (*SEAT_OUTLINE[1:], SEAT_OUTLINE[0]))
          if min(a[0], b[0]) <= x <= max(a[0], b[0]) and a[0] != b[0]]
    return min(ys), max(ys)


def _seat_profile():
    for x in SEAT_RING_PHOTO_X:
        top, bottom = _span_at(x)
        z, upper = dims.i2m(x, top)
        _, lower = dims.i2m(x, bottom)
        yield z, lower, upper, kit.smooth(SEAT_WIDTH, x)


def _panel(model, points, outer, pixel, density, *, axis=None, bleed=EDGE_BLEED, margin=None, thick=PLATE_SKIN, twist=.027):
    def outward(polygon):
        edges = zip(polygon, [*polygon[1:], polygon[0]])
        normal = tuple(map(sum, zip(*(plates.cross(a, b) for a, b in edges))))
        return polygon[::-1] if plates.dot(normal, outer) < 0 else polygon

    points = outward(points)
    before = len(model.cubes)
    polygons = [points]
    if len(points) == 4:
        # A twisted strip segment needs a real diagonal to keep its shared edges in 3D.
        a, b, c, d = points
        normal = plates.norm(plates.cross(plates.sub(b, a), plates.sub(c, a)))
        if abs(plates.dot(plates.sub(d, a), normal)) > twist:
            polygons = [outward([a, b, c]), outward([a, c, d])]
    hidden = density == HIDDEN_DENSITY
    for polygon in polygons:
        model.flat(polygon, pixel, res=density, thick=thick, bleed=bleed, margin=margin, axis=axis,
                   min_extent=1/HIDDEN_DENSITY if hidden else 0)
    # The normal points outside the shell. Keep the textured surface on the measured plane.
    for i in range(before, len(model.cubes)):
        cube = model.cubes[i]
        tile = body._bounded_tile(cube, HIDDEN_DENSITY) if hidden else cube.tex
        center = plates.add(cube.center, plates.mul(cube.basis[2], -thick/2))
        model.cubes[i] = cube._replace(center=center, tex=tile)


def _band(model, front, back, center, pixel, density, **options):
    for i in range(len(front)):
        j = (i+1) % len(front)
        points = [front[i], front[j], back[j], back[i]]
        outside = plates.sub(kit._centroid(points), center)
        _panel(model, points, outside, pixel, density, axis=plates.sub(front[j], front[i]), **options)


def _seat():
    model = plates.Kit()
    profile = list(_seat_profile())
    rings = []
    rear_z = profile[0][0]
    for z, lower, upper, half in profile:
        cap_z = z + .11*kit.clamp(1-(rear_z-z)/.45)
        crown = [(half*math.cos(a), lower+(upper-lower)*math.sin(a), cap_z)
                 for a in (math.pi*section for section in SEAT_CROWN_ARC)]
        drop = SEAT_BELLY_DROP + .08*kit.clamp(1-(rear_z-z)/.65)
        hem = lower-drop
        shoulder_y = lower+(upper-lower)*math.sin(math.pi*SEAT_SHOULDER_ARC)
        shoulder_x = half - SEAT_SIDE_SLOPE*(shoulder_y-hem)
        band_y = shoulder_y-SEAT_SEAM_BAND
        band_x = shoulder_x+SEAT_SIDE_SLOPE*SEAT_SEAM_BAND
        ring = [(shoulder_x, shoulder_y, cap_z), *crown, (-shoulder_x, shoulder_y, cap_z),
                (-band_x, band_y, cap_z), (-half, hem, cap_z), (half, hem, cap_z), (band_x, band_y, cap_z)]
        rings.append(ring)

    def leather(_):
        return atlas.LEATHER

    left_shoulder = len(SEAT_CROWN_ARC)+1
    for a, b in zip(rings, rings[1:]):
        inside = kit._centroid(a+b)
        for i in range(len(a)):
            j = (i+1) % len(a)
            points = [a[i], a[j], b[j], b[i]]
            outer = plates.sub(kit._centroid(points), inside)
            edge = plates.sub(b[i], a[i])
            if i in (left_shoulder, len(a)-1):
                k = left_shoulder if i == left_shoulder else 0
                edge = plates.sub(b[k], a[k])
                along = plates.norm(edge)
                band_offset = plates.sub(a[i if k == 0 else j], a[k])
                band_width = plates.length(plates.cross(band_offset, along))

                def skirt(p):
                    # The band edges are parallel. Only its middle raster row carries stitching.
                    distance = plates.length(plates.cross(plates.sub(p, a[k]), along))
                    return atlas.LEATHER_SEAM if band_width/3 < distance < band_width*2/3 else atlas.LEATHER

                _panel(model, points, outer, skirt, 20, axis=edge, bleed=.032, margin=0)
            else:
                if i < left_shoulder//2 or i == left_shoulder+1:
                    edge = plates.sub(b[j], a[j])
                underside = i == left_shoulder+2
                _panel(model, points, outer, leather, HIDDEN_DENSITY if underside else SEAT_DENSITY,
                       axis=(1, 0, 0) if underside else edge,
                       bleed=0 if underside else .037, margin=0, twist=.012)
    for ring, sign in ((rings[0], 1), (rings[-1], -1)):
        _panel(model, ring, (0, 0, sign), leather, SEAT_DENSITY, axis=(1, 0, 0), bleed=.015, margin=0)
    return model


def _frame(origin, angle, scale=1):
    c, s = math.cos(angle), math.sin(angle)

    def place(p):
        x, y, z = p
        return plates.add(origin, (scale*x, scale*(c*y-s*z), scale*(s*y+c*z)))
    return place


def _box(model, place, angle, lo, hi, color, scale=1):
    c, s = math.cos(angle), math.sin(angle)
    size = plates.mul(plates.sub(hi, lo), scale)
    model.box((0, 0, 0), size, color, basis=((1, 0, 0), (0, c, s), (0, -s, c)))
    cube = model.cubes[-1]
    center = place(plates.mul(plates.add(lo, hi), .5))
    model.cubes[-1] = cube._replace(center=center)


def _tail_wall():
    # Same calibrated cowl section as the pilot body. Keep the lamp skirt inside the wall.
    return tuple(sorted((p[1], p[2]-.45) for p in
                        (body._surface(x, y, 0) for y, x in body.FRAME_REAR[:-1])))


def _lamp_frame():
    origin = (0, LAMP_CENTER_Y, plates.lerp(_tail_wall(), LAMP_CENTER_Y)+LAMP_OFFSET)
    return _frame(origin, LAMP_TILT, LAMP_SCALE)


def _ring(w, h, z, cy=0, *, steps=8):
    def component(t):
        return math.copysign(abs(t)**(2/LAMP_SQUARENESS), t)
    return [(w*component(math.cos(a)), cy+h*component(math.sin(a)), z)
            for a in (math.tau*(i+.5)/steps for i in range(steps))]


def _rgb(stops, t):
    return tuple(round(plates.lerp([(pos, rgb[i]) for pos, rgb in stops], t)) for i in range(3))


def _rim_texture(y):
    return tuple(round(a+(b-a)*y) for a, b in zip(DARK_CHROME, CHROME))


def _lamp():
    place = _lamp_frame()
    housing, lens, dome, dome_lens, cage, flanges = (plates.Kit() for _ in range(6))
    rearward = plates.sub(place((0, 0, 1)), place((0, 0, 0)))
    origin = place((0, 0, 0))
    c, s = math.cos(LAMP_TILT), math.sin(LAMP_TILT)

    def local_y(p):
        return (c*(p[1]-origin[1])+s*(p[2]-origin[2]))/LAMP_SCALE

    def local_z(p):
        return (-s*(p[1]-origin[1])+c*(p[2]-origin[2]))/LAMP_SCALE

    def ring(*args):
        return [place(p) for p in _ring(*args)]

    def ribbed(p):
        # Turn the stripes around the drum. The red shoulder is the edge of the lens.
        z = local_z(p)
        if z > .54:
            return atlas.TAIL_LENS
        return (210, 221, 225) if (z / .16) % 1 < .60 else (120, 129, 133)

    def chrome(p):
        return _rim_texture(kit.clamp(.87 + .23*local_y(p)))

    front, start, shoulder, rim = [ring(*row) for row in LAMP_HOUSING]
    wall = _tail_wall()
    contact = [(x, y, plates.lerp(wall, y)-LAMP_EMBED) for x, y, _ in front]
    _band(housing, contact, front, kit._centroid(contact+front), chrome, HIDDEN_DENSITY)
    _band(housing, front, start, kit._centroid(front+start), lambda _: (145, 155, 158), 8, bleed=.02)
    _band(housing, start, shoulder, kit._centroid(start+shoulder), ribbed, LAMP_DENSITY, bleed=.02)
    _band(housing, shoulder, rim, kit._centroid(shoulder+rim), chrome, LAMP_DENSITY, bleed=.02)

    def glass(p):
        y = local_y(p)
        return (184, 58, 58) if .28 < y < .34 else _rgb(LAMP_STOPS, (y+.47)/.94)

    def bezel(p):
        x, y = p[0]/LAMP_SCALE, local_y(p)
        radius = abs(x/1.13)**3 + abs(y/.61)**3
        if abs(x/.96)**3 + abs(y/.48)**3 <= 1:
            return glass(p)
        return (69, 67, 63) if radius > .86 else (226, 230, 227)

    _panel(housing, rim, rearward, bezel, LAMP_DENSITY, axis=(1, 0, 0))

    def insert(model, x, bottom, top, z, pixel):
        _panel(model, [place(p) for p in ((-x, bottom, z), (x, bottom, z), (x, top, z), (-x, top, z))],
               rearward, pixel, LAMP_DENSITY, axis=(1, 0, 0), bleed=0)

    # The lamp materials draw opaque rectangles. Inset each insert inside a matching
    # fixed lens surround so the full rounded silhouette has no clear lamp texels.
    for bottom, top, half in ((-.46, -.38, .52), (-.38, -.26, .73), (-.26, .26, .89),
                            (.26, .38, .73), (.38, .46, .52)):
        insert(lens, half, bottom, top, .99, glass)

    # A shallow chrome crosspiece joins the flanges beneath the drum.
    _box(housing, place, LAMP_TILT, (-.88, -.71, -.44), (.88, -.49, .75), CHROME, LAMP_SCALE)

    def hood_ring(z, scale=1):
        return [place((.45*scale*math.cos(a), max(.72, .925+.50*scale*math.sin(a)), z))
                for a in (math.tau*(i+.5)/8 for i in range(8))]

    def amber(_):
        return atlas.AMBER_LENS

    # An octagonal barrel with bevelled ends keeps the dome rounded in profile.
    # Its straight faces are opaque rectangles, so they can glow in their entirety.
    nose, first, last, cap = (hood_ring(z, scale) for z, scale in
                              ((-.14, .79), (.01, 1), (.58, 1), (.65, .94)))
    _band(dome, nose, first, kit._centroid(nose+first), amber, LAMP_DENSITY, bleed=.018, margin=0)
    _band(dome_lens, first, last, kit._centroid(first+last), amber, LAMP_DENSITY, bleed=0)
    _band(dome, last, cap, kit._centroid(last+cap), amber, LAMP_DENSITY, bleed=.018, margin=0)
    _panel(dome, cap, rearward, amber, LAMP_DENSITY, axis=(1, 0, 0), bleed=.018, margin=0)
    _panel(dome, nose, plates.mul(rearward, -1), amber, 8, axis=(1, 0, 0), bleed=.018, margin=0)
    for bottom, top, half in ((.73, 1.105, .378), (1.105, 1.22, .277), (1.22, 1.32, .18)):
        insert(dome_lens, half, bottom, top, .652, amber)

    _box(housing, place, LAMP_TILT, (-.42, .72, -.18), (.42, .80, .66), CHROME, LAMP_SCALE)
    for sign in (-1, 1):
        cage.tube([place((sign*x, y, z)) for x, y, z in
                   ((.95, .42, .87), (.85, .66, .25), (.6, 1.29, -.03), (.35, 1.35, -.03))], .061, CHROME)
        cage.tube([place((sign*w, cy, z)) for w, _, z, cy in LAMP_LOWER], .045, CHROME)

    # Align the long chrome edges and the dark inset to the same raster axes.
    # Only the two short bevels behind the drum need a cutout.
    angle = -.115
    fcos, fsin = math.cos(angle), math.sin(angle)
    flange = ((-.81, -.60), (.39, -.60), (.73, -.38), (.73, .32),
              (.50, .50), (-.81, .50))

    def flange_pixel(p):
        z, y = local_z(p), local_y(p)
        u, v = fcos*z+fsin*y, fcos*y-fsin*z
        edge = min(plates.seg_dist(u, v, a, b) for a, b in zip(flange, flange[1:]+flange[:1]))
        return (208, 217, 222) if edge < .12 else atlas.RUBBER_DARK

    axis = plates.sub(place((0, fsin, fcos)), origin)
    for sign in (-1, 1):
        _panel(flanges, [place((sign*1.043, fcos*v+fsin*u, fcos*u-fsin*v)) for u, v in flange],
               (sign, 0, 0), flange_pixel, 12, axis=axis, bleed=.035, margin=0)
    return housing, lens, dome, dome_lens, cage, flanges


def _plate_frame():
    lamp = _lamp_frame()
    top = lamp((0, -.72, .75))
    # Overlap the lower housing. A thin air gap here reads like a detached sign from below.
    y = min(lamp(p)[1] for row in LAMP_LOWER for p in _ring(*row)) + .035
    offset = _frame((0, 0, 0), PLATE_TILT)((0, PLATE_HEIGHT/2, 0))
    return _frame(plates.sub((0, y, top[2]), offset), PLATE_TILT)


def _plate():
    sign, bracket = plates.Kit(), plates.Kit()
    place = _plate_frame()
    w, h = PLATE_WIDTH/2, PLATE_HEIGHT/2

    width, height = PLATE_GRID

    def print_plate(u, v):
        x = ((u+.5)/width-.5)*PLATE_WIDTH
        y = (.5-(v+.5)/height)*PLATE_HEIGHT
        if abs(abs(x)-FASTENER_X) <= FASTENER_HALF and abs(abs(y)-FASTENER_Y) <= FASTENER_HALF:
            return CHROME
        if min(u, v, width-1-u, height-1-v) < PLATE_BORDER:
            return PLATE_INK
        for line, (top, bottom) in zip(("MDR", "39"), LINE_ROWS):
            if top <= v <= bottom:
                span = len(line)*6-1
                column = (u-(width-span*GLYPH_SCALE)//2)//GLYPH_SCALE
                if 0 <= column < span:
                    index, within = divmod(column, 6)
                    row = (v-top)*7//(bottom-top+1)
                    if within < 5 and GLYPHS[line[index]][row][within] == "1":
                        return PLATE_INK
        return PLATE_PAPER

    # Chrome around the flat sign gives the backing the same silhouette as the paper.
    _box(sign, place, PLATE_TILT, (-w, -h, -PLATE_SKIN), (w, h, 0), PLATE_PAPER)
    rgba = bytes(c for v in reversed(range(height)) for u in range(width) for c in (*print_plate(u, v), 255))
    sign.cubes[0] = sign.cubes[0]._replace(color=None, tex=plates.Tex(width, height, rgba))
    # The top of the backing meets the lower chrome shell. The cowl is visible below it.
    _box(bracket, place, PLATE_TILT, (-w, -h, -.15), (w, h, -PLATE_SKIN), CHROME)
    lamp = _lamp_frame()
    for x in (-.60, .60):
        bracket.bar(place((x, h-.08, -.10)), lamp((x, -.63, .63)), .12, .12, CHROME)
    bracket.tube([place((x, -1.71+.035*(x/1.56)**2, .015))
                  for x in (-1.56, -.78, 0, .78, 1.56)], .055, CHROME)
    return sign, bracket


@cache
def _surfaces():
    housing, lens, dome, dome_lens, cage, flanges = _lamp()
    sign, bracket = _plate()
    material = atlas.Material
    return (
        ("body", _seat(), material.LEATHER, "rear_seat", "rear_leather"),
        ("body", housing, material.CHROME, "rear_lamp", "rear_housing"),
        ("tail_lights", lens, material.LENS, "rear_lamp", "lens_tail_glow"),
        ("body", dome, material.LENS, "rear_dome", "rear_dome_glass"),
        ("tail_lights", dome_lens, material.LENS, "rear_dome", "lens_amber"),
        ("body", cage, material.CHROME, "rear_cage", "rear_cage"),
        ("body", flanges, material.CHROME, "rear_flange", "rear_flange"),
        ("body", sign, material.PLATE, "rear_plate", "rear_plate_text"),
        ("body", bracket, material.CHROME, "rear_plate", "rear_plate_mount"),
    )


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    for bone, model, material, assembly, prefix in _surfaces():
        adapter.add_plates(result, bone, model.cubes, material, assembly, prefix, owner="rear")
        for source, cube in zip(model.cubes, result[bone][-len(model.cubes):], strict=True):
            # The shell plates face outward and the sign has a chrome backing.
            if source.tex is not None:
                del cube["uv"]["north"]
    return result
