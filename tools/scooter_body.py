"""Pressed scooter body in the spike frame (+x is the rider's right)."""

import math
from collections import defaultdict
from functools import cache

from render_preview import shade
from tool_loader import load_tool

D = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
plates = load_tool("plate_kit")
adapter = load_tool("scooter_plates")
AREA = "body"
ALLOCATION: int = 520
ASSEMBLIES: dict[str, int] = {
    "body_cowl": 250,
    "body_tail": 81,
    "body_frame": 104,
    "body_floor": 85,
}

# Side-photo control points from the frozen scooter spike, before perspective correction.
COWL_OUTLINE = ((48,415),(65,392),(80,367),(100,344),(125,324),(150,310),
    (175,301),(200,297),(223,297),(248,301),(270,309),(290,321),(305,337),
    (315,360),(321,382),(317,403),(308,421),(294,438),(279,442),(250,443),
    (190,440),(130,434),(87,425))
COWL_WIDTH = ((48,2.05),(95,3.35),(145,3.96),(205,4.1),(260,3.9),
              (300,3.2),(312,2.65),(323,2.22))
COWL_BASE = ((48,1.58),(95,1.95),(145,2.25),(205,2.42),(260,2.5),(323,2.15))
COWL_STATIONS = (48.2, 62, 82, 105, 132, 160, 190, 220, 250, 278, 299, 313, 320.8)
COWL_CROSS = ((0,1,0,0),(.15,.28,.72,0),(.4,0,1,.12),
              (.65,0,1,.5),(.84,0,1,.48),(.94,0,1,.35),(1,0,1,.3))
COWL_SECTIONS = (0, .12, .30, .52, .75, 1)


VENTS = ((154,221,371),(149,224,379.4),(146,225,388),(144,225,396.6),
         (144,223,405.4),(145,221,414.2),(148,218,423))
FRAME_FRONT = ((262,397),(279,380),(297,363),(319,348),(345,340),
               (370,341),(393,350),(413,369),(428,397))
FRAME_REAR = ((262,165),(270,164),(279,156),(297,128),(319,105),
              (345,88),(370,74),(393,61),(413,50),(428,95))
SEAT_OUTLINE = ((165,267),(165,240),(170,224),(180,214),(193,216),
    (212,226),(260,231),(310,230),(354,226),(386,220),(393,229),(397,242),
    (391,251),(360,258),(280,265),(200,269))
SEAT_WIDTH = ((165,1.86),(170,2.2),(182,2.32),(240,2.32),(270,2.26),
              (310,1.83),(350,1.31),(382,.9),(392,.82),(396,.74),(397,.65))
TUNNEL_EXTENSION = ((0,5.6,2.1,.8),(-2.3,5.6,1.85,.8),(-4.25,5.95,1.6,.9),
    (-5.45,6.95,1.35,1),(-6.35,8.65,1.15,.95))
COLUMN_ROWS = ((-7,10.8,.95,.8),
    (-6.9,12.4,.78,.65),(-6.45,14.2,.65,.5),(-5.85,16.1,.58,.4),(-5.65,17.35,.54,.32))
# Inner cowls, the saddle plate and the floor underside are rastered at this
# density; the rider camera never sees them, so their texels cap at 4 per px.
HIDDEN_DENSITY = 3
HIDDEN_TEXEL_LIMIT = 4
TEXEL_LIMIT = 12
COVER_SECTIONS = (-1, -.65, 0, .65, 1)
# The rim has fuller shoulders to meet the cap without changing the crown or side edges.
COLUMN_RIM_SECTIONS = ((-1,0),(-.65,.72),(0,1),(.65,.72),(1,0))
WALL_SECTIONS = (0, .6, .96, 1)
FLOOR_STATIONS = ((4.75, 0, 0), (3.7, .5, 0), (3, 1, 0), (-4.5, 1, 0), (-5.15, .55, .1))
ROLL_PROFILE = ((3.8,5.38),(4.02,5.24),(4.12,4.95),(4.02,4.63),(3.92,4.5))


def _span(poly, x):
    ys = [a[1]+(x-a[0])*(b[1]-a[1])/(b[0]-a[0])
          for a,b in zip(poly, (*poly[1:],poly[0]))
          if a[0] != b[0] and min(a[0],b[0]) <= x <= max(a[0],b[0])]
    return min(ys), max(ys)


def _cos_steps(a,b,n):
    return [a+(b-a)*(1-math.cos(math.pi*i/n))/2 for i in range(n+1)]


@cache
def _outline():
    return kit.spline(COWL_OUTLINE,D.BODY_OUTLINE_STEPS,True)


def _surface(xi,yi,x):
    # The calibrated photo rays remove the flank's parallax relative to the axle-plane i2m.
    rx,ry,rz = D.BODY_PHOTO_ROTATION
    vx,vy,vz = ((xi-D.BODY_PHOTO_CENTER[0])/D.BODY_PHOTO_FOCAL,
                (D.BODY_PHOTO_CENTER[1]-yi)/D.BODY_PHOTO_FOCAL,-1)
    vx,vy = math.cos(rz)*vx-math.sin(rz)*vy, math.sin(rz)*vx+math.cos(rz)*vy
    vy,vz = math.cos(rx)*vy-math.sin(rx)*vz, math.sin(rx)*vy+math.cos(rx)*vz
    vx,vz = math.cos(ry)*vx+math.sin(ry)*vz, -math.sin(ry)*vx+math.cos(ry)*vz
    origin = D.BODY_PHOTO_ORIGIN
    scale = (x-origin[0])/vx
    return [x,origin[1]+scale*vy,origin[2]+scale*vz]


def _saddle(xi):
    _,bottom = _span(SEAT_OUTLINE,max(D.BODY_SEAT_MIN,min(D.BODY_SEAT_MAX,xi)))
    z,y = D.i2m(xi,bottom)
    return [kit.smooth(SEAT_WIDTH,xi)+D.BODY_SADDLE_OVERHANG,y-D.BODY_SADDLE_DROP,z]


def _blend_saddle(point,xi,yi):
    t = kit.clamp((D.BODY_SADDLE_BLEND_Y-yi)/D.BODY_SADDLE_BLEND_SPAN)
    t = t*t*(3-2*t)
    return [a+(b-a)*t for a,b in zip(point,_saddle(xi))]


def _cowl_point(xi,t,side):
    top,bottom = _span(_outline(),xi)
    yi = top+(bottom-top)*(1-math.cos(t*math.pi))/2
    _,y = D.i2m(xi,yi)
    width,base = kit.smooth(COWL_WIDTH,xi),kit.smooth(COWL_BASE,xi)
    front = kit.clamp((D.BODY_COWL_FRONT-xi)/D.BODY_COWL_FRONT_ROLL)
    cross = [(t,base*b+width*w+front*r) for t,b,w,r in COWL_CROSS]
    x = kit.smooth(cross,t)
    along = kit.clamp((xi-D.BODY_COWL_REAR)/D.BODY_COWL_LENGTH)
    roll = max(0,(t-D.BODY_COWL_ROLL_START)/(1-D.BODY_COWL_ROLL_START))
    yi = D.I2M_ORIGIN_Y-(y+D.BODY_COWL_LIP_RISE*math.sin(along*math.pi)**2*roll*roll)/D.I2M_SCALE
    p = _surface(xi,yi,x)
    p[0] += (D.BODY_COWL_BULGE*math.exp(-((p[1]-D.BODY_COWL_BULGE_Y)/D.BODY_COWL_BULGE_HEIGHT)**2)
             * math.sin(math.pi*t)**D.BODY_COWL_BULGE_CROSS_POWER
             * math.sin(math.pi*along)**D.BODY_COWL_BULGE_LENGTH_POWER)
    p[0] *= side
    return p


def _camera_point(point):
    x,y,z = [p-o for p,o in zip(point,D.BODY_PHOTO_ORIGIN)]
    rx,ry,rz = D.BODY_PHOTO_ROTATION
    x,z = math.cos(ry)*x-math.sin(ry)*z,math.sin(ry)*x+math.cos(ry)*z
    y,z = math.cos(rx)*y+math.sin(rx)*z,-math.sin(rx)*y+math.cos(rx)*z
    x,y = math.cos(rz)*x+math.sin(rz)*y,-math.sin(rz)*x+math.cos(rz)*y
    return x,y,z


def _photo(point):
    x,y,z = _camera_point(point)
    return D.BODY_PHOTO_CENTER[0]-D.BODY_PHOTO_FOCAL*x/z,D.BODY_PHOTO_CENTER[1]+D.BODY_PHOTO_FOCAL*y/z


def _interpolate_normal(p, points, corners):
    # Mean value coordinates interpolate linearly on shared edges.
    offsets = [plates.sub(q, p) for q in points]
    lengths = [max(.00001, plates.length(d)) for d in offsets]
    tangents = []
    for k in range(4):
        h = (k+1)%4
        tangents.append(plates.length(plates.cross(offsets[k], offsets[h])) /
                        max(.000001, lengths[k]*lengths[h]+plates.dot(offsets[k], offsets[h])))
    weights = [(tangents[k-1]+tangents[k])/lengths[k] for k in range(4)]
    return plates.norm(tuple(sum(w*n[k] for w,n in zip(weights, corners))
                             for k in range(3)))


def _paint(point, normal, face):
    height = kit.clamp((point[1] - D.BODY_PAINT_LOW) / (D.BODY_PAINT_HIGH - D.BODY_PAINT_LOW))
    factor = .918 + .085 * height + .005 * normal[1]
    # Compensate for Bedrock's directional facet lighting before dye tinting.
    factor = max(atlas.PAINT_EDGE_FACTOR, min(1, factor*shade(normal)/shade(face)))
    return tuple(round(channel * factor) for channel in atlas.PAINT_IVORY)


def _bounded_tile(cube, limit):
    # Kit rounds raster dimensions up. Narrow returns must still meet the density cap.
    tile = cube.tex
    width = min(tile.w, max(1, int(cube.size[0] * limit)))
    height = min(tile.h, max(1, int(cube.size[1] * limit)))
    if (width, height) == (tile.w, tile.h):
        return tile
    pixels = bytearray()
    for y in range(height):
        row = int((y + .5) * tile.h / height)
        for x in range(width):
            column = int((x + .5) * tile.w / width)
            start = 4 * (row * tile.w + column)
            pixels.extend(tile.rgba[start:start + 4])
    return plates.Tex(width, height, bytes(pixels))


@cache
def _surfaces():
    groups = defaultdict(list)

    def panel(points, assembly, density, outside, detail=None, mask=None,
              thickness=D.BODY_PANEL_THICKNESS, axis=None, shading=None, margin=0, min_area=.025):
        edges = zip(points, [*points[1:], points[0]])
        normal = plates.norm(tuple(map(sum, zip(*(plates.cross(a,b) for a,b in edges)))))
        if plates.dot(normal, outside) < 0:
            points = list(reversed(points))
            normal = plates.mul(normal, -1)
        sheet = plates.Kit()
        def color(point):
            if mask and not mask(point):
                return None
            trim = detail(point) if detail else None
            return trim or _paint(point, shading(point) if shading else normal, normal)
        hidden = density == HIDDEN_DENSITY
        sheet.flat(points, color, res=density, thick=thickness, axis=axis, margin=margin,
                   min_area=min_area, min_extent=.251 if hidden else .084, bleed=.20 if hidden else .75/density)
        for cube in sheet.cubes:
            # Put the visible face through the section vertices on either side of a bend.
            cube = cube._replace(center=plates.sub(cube.center, plates.mul(cube.basis[2], thickness/2)))
            tile = _bounded_tile(cube, HIDDEN_TEXEL_LIMIT if hidden else TEXEL_LIMIT)
            if not detail:
                if any(tile.rgba[3::4]):
                    groups[assembly, atlas.Material.PAINT].append(cube._replace(tex=tile))
                continue
            # Partition one rasterization so the two passes meet at the same texel.
            paint = bytearray(tile.rgba)
            trim = bytearray(len(paint))
            for i in range(0, len(paint), 4):
                if paint[i+3] and tuple(paint[i:i+3]) == D.BODY_SLOT_COLOR:
                    trim[i:i+4] = paint[i:i+4]
                    paint[i:i+4] = bytes(4)
            for pixels, material in ((paint, atlas.Material.PAINT), (trim, atlas.Material.RUBBER)):
                if any(pixels[3::4]):
                    groups[assembly, material].append(cube._replace(tex=tile._replace(rgba=bytes(pixels))))

    def skin(rows, assembly, outside, density=6, cowl=False, wall=False, skip=None, axis_hint=None,
             end_margin=0):
        rows = list(rows)
        side_sign = outside(rows[0], rows[1], 0)[0] if cowl else 1
        last = len(rows[0])-2
        normals = defaultdict(list)
        cells = []
        for i, (a, b) in enumerate(zip(rows, rows[1:])):
            for j in range(len(a)-1):
                if skip and skip(i,j):
                    continue
                points = [a[j], a[j+1], b[j+1], b[j]]
                outward = outside(a, b, j)
                normal = plates.norm(plates.cross(plates.sub(points[2], points[0]),
                                                  plates.sub(points[3], points[1])))
                # Cowl rows run from crown to lip on both mirrored flanks.
                if (side_sign if cowl else plates.dot(normal, outward)) < 0:
                    normal = plates.mul(normal, -1)
                for point in points:
                    normals[tuple(point)].append(normal)
                cells.append((points, normal if cowl else outward, normal, i, j))
        projections = defaultdict(list)
        for points, outward, normal, i, j in cells:
            corners = [plates.norm(tuple(map(sum, zip(*normals[tuple(q)])))) for q in points]
            axis = plates.sub(points[3], points[0])
            if j == last and last > 0:
                axis = plates.sub(points[2], points[1])
            elif wall and (j != 0 or i >= 5):
                # Long, shallow tail panels pack tightly along their longest edge.
                axis = None
            if wall and i == len(rows)-2:
                axis = plates.sub(points[2], points[3])

            tolerance = .048 if cowl else .025 if wall and j > 0 else .09
            split = abs(plates.dot(plates.sub(points[1], points[0]), normal)) > tolerance
            if cowl and not split:
                # Two acceptable quad projections can fall on opposite sides of a shared corner.
                center = plates.mul(tuple(map(sum,zip(*points))), .25)
                offsets = [plates.mul(normal, plates.dot(normal,plates.sub(q,center))) for q in points]
                split = any(math.dist(delta,other) > .025 for q,delta in zip(points,offsets)
                            for other in projections[tuple(q)])
                if not split:
                    for q,delta in zip(points,offsets):
                        projections[tuple(q)].append(delta)
            if split:
                a,b,c,d = points
                polys = [(a,b,c),(a,c,d)]
                if cowl:
                    def area(triangle):
                        u,v,w = triangle
                        return plates.dot(normal, plates.cross(plates.sub(v,u), plates.sub(w,u))) * side_sign
                    polys = max((polys, [(a,b,d),(b,c,d)]), key=lambda pair: min(map(area,pair)))
            else:
                polys = [points]
            overlap = end_margin if i == len(rows)-2 else 0
            if wall and j > 0:
                overlap = .07
            elif cowl and 0 < j < last:
                overlap = .035
            res = 11 if cowl or (wall and j == 0) else density
            for poly in polys:
                raster_axis = axis
                if cowl and len(poly) == 3:
                    # A diagonal raster axis preserves taper even on long, narrow tip facets.
                    a,b,c = poly
                    long = max((plates.sub(b,a),plates.sub(c,b),plates.sub(a,c)), key=plates.length)
                    if plates.length(plates.cross(plates.sub(b,a),plates.sub(c,a))) < .3*plates.length(long):
                        direction = plates.norm(long)
                        raster_axis = plates.add(direction,plates.cross(normal,direction))
                panel(poly, assembly, res, outward,
                      axis=axis_hint or (raster_axis if raster_axis and plates.length(raster_axis) > .01 else None),
                      shading=lambda p: _interpolate_normal(p, points, corners), margin=overlap,
                      min_area=.001 if cowl else .025)

    _shell(groups, panel, skin)
    _floor(groups, panel, skin)
    return groups


def _vent_panel(rings, first, last, panel):
    # One pressed flat on the bulging flank carries the entire vent field.
    # Keeping its long edge parallel to the slots preserves thin binary lines.
    def slot_corner(xi):
        return _surface(xi, 358+(xi-COWL_STATIONS[first])*D.BODY_VENT_SLOPE, D.BODY_VENT_X)
    start, end = slot_corner(COWL_STATIONS[first]), slot_corner(COWL_STATIONS[last])
    along = plates.norm(plates.sub(end, start))
    down = (0, along[2], -along[1])
    depth = math.dist(start, _surface(COWL_STATIONS[first], 429, D.BODY_VENT_X))
    for i in range(first, last+1):
        weight = (COWL_STATIONS[i]-COWL_STATIONS[first])/(COWL_STATIONS[last]-COWL_STATIONS[first])
        top = plates.add(start, plates.mul(plates.sub(end,start),weight))
        for j in (2,3,4):
            rings[i][j] = plates.add(top, plates.mul(down, depth*(j-2)/2))
    corners = [rings[first][2], rings[last][2], rings[last][4], rings[first][4]]
    def slots(p):
        # Sample the row at the centre of the field, independent of column.
        middle = plates.add(p, plates.mul(along, plates.dot(plates.sub(start,p),along)
                                           + math.dist(start,end)/2))
        x, _ = _photo(p)
        mid_x, mid_y = _photo(middle)
        for xa, xb, yi in VENTS:
            if xa <= x <= xb and abs(mid_y-yi-(mid_x-xa)*D.BODY_VENT_SLOPE) < D.BODY_VENT_HALF_HEIGHT:
                return D.BODY_SLOT_COLOR
    panel(corners, "body_cowl", 11, (1,0,0), slots, axis=along)


def _shell(groups, panel, skin):
    frame_ys = _cos_steps(FRAME_FRONT[0][0],FRAME_FRONT[-1][0],D.BODY_FRAME_STEPS)
    # The first two photo samples double back beneath the saddle. Bridge them
    # from the actual saddle contact to the descending part of the frame.
    frame_steps = [0, *range(2,D.BODY_FRAME_STEPS+1)]
    frame_ys = [frame_ys[i] for i in frame_steps]
    tunnel = []
    for step,yi in zip(frame_steps,frame_ys):
        xi = kit.smooth(FRAME_FRONT,yi)
        p = _blend_saddle(_surface(xi,yi,D.BODY_FRAME_PHOTO_X),xi,yi)
        t = step/D.BODY_FRAME_STEPS
        tunnel.append((p[2],p[1],D.BODY_FRAME_WIDTH+D.BODY_FRAME_FLARE*t**D.BODY_FRAME_FLARE_POWER,
                       D.BODY_FRAME_RISE+D.BODY_FRAME_RISE_GAIN*math.sin(t*math.pi/2)))
    tunnel.extend(TUNNEL_EXTENSION)
    column_start = len(tunnel)-1
    tunnel.extend(COLUMN_ROWS)
    cover = []
    for i,(z,y,w,rise) in enumerate(tunnel):
        prev,nxt = tunnel[max(0,i-1)],tunnel[min(len(tunnel)-1,i+1)]
        dy,dz = nxt[1]-prev[1],nxt[0]-prev[0]
        length = math.hypot(dy,dz)
        sections = (COLUMN_RIM_SECTIONS if i >= len(tunnel)-2
                    else [(u,math.cos(u*math.pi/2)) for u in COVER_SECTIONS])
        cover.append([(u*w,y-v*rise*dz/length,z+v*rise*dy/length) for u,v in sections])
    def tunnel_outside(a, b, j):
        # The arched spine runs up the shield at one end and the seat at the other.
        dy, dz = b[0][1]-a[0][1], b[0][2]-a[0][2]
        return (0, -dz, dy)
    # The final loft cells project onto different planes. Overlap their seams so
    # they stay closed where they meet the rim, even at a grazing angle.
    skin(cover, "body_frame", tunnel_outside, end_margin=.035)
    # Above the bend the two edges of the arched cover form the column silhouette.
    # Close its back along the same edges to keep the side silhouette continuous.
    skin([[row[0], row[-1]] for row in cover[column_start:]], "body_frame",
         lambda *_: (0, 0, -1), axis_hint=(1,0,0))
    # The head turns independently. Close the static column on its own rim plane,
    # using the arch profile and its straight back as one cutout.
    panel(cover[-1], "body_frame", TEXEL_LIMIT, plates.sub(cover[-1][0], cover[-2][0]),
          axis=(1,0,0))
    for j, side in ((0,-1), (-1,1)):
        skirt = []
        for row in cover[len(frame_ys)-1:column_start+1]:
            x,y,z = row[j]
            inset = kit.clamp((-z-4.5)/2)
            bend_y, column_y = TUNNEL_EXTENSION[-2][1], TUNNEL_EXTENSION[-1][1]
            depth = 1-kit.clamp((y-bend_y)/(column_y-bend_y))
            foot = (x, y-depth*(1-inset)*max(.34,y-D.BODY_DECK_Y+.05), z-depth*inset*.60)
            skirt.append([row[j], foot])
        skin(skirt, "body_frame", lambda *_: (side,0,0))
    walls = []
    opening = plates.Kit()
    for side in (-1,1):
        rings = []
        for i,yi in enumerate(frame_ys):
            rear,front = kit.smooth(FRAME_REAR,yi),kit.smooth(FRAME_FRONT,yi)
            ring = []
            for u in WALL_SECTIONS:
                xi = rear+(front-rear)*u
                z,y = D.i2m(xi,yi)
                base = (D.BODY_TAIL_WIDTH+D.BODY_TAIL_Y_TAPER*(y-D.BODY_TAIL_TAPER_Y)
                        -D.BODY_TAIL_Z_TAPER*max(0,z-D.BODY_TAIL_TAPER_Z))
                p = _blend_saddle(_surface(xi,yi,base*(1-u*u)+tunnel[i][2]*u*u),xi,yi)
                if u == 1:
                    p = list(cover[i][-1])
                p[0] *= side
                ring.append(p)
            rings.append(ring)
        opening.tube([(side*(row[-1][0]+D.BODY_EDGE_OFFSET), *row[-1][1:])
                      for row in cover[:len(frame_ys)]], D.BODY_FRAME_EDGE_SIZE, D.BODY_EDGE_COLOR)
        # Close the lower frame against the skirt at the front and the deck at
        # the rear. Its long straight bottom edge stays on an actual plate edge.
        far, near, front = rings[-1][-3:]
        at_deck_end = (FLOOR_STATIONS[0][0]-front[2])/(far[2]-front[2])
        rear_foot = plates.add(front,plates.mul(plates.sub(far,front), at_deck_end))
        deck_y = D.BODY_DECK_Y-.05
        feet = [(rear_foot[0],deck_y,rear_foot[2]), (front[0],deck_y,front[2])]
        panel([front,near,far,*feet], "body_tail", 6, (side,0,0),
              axis=plates.sub(feet[0], feet[1]))
        walls.append(rings)
        skin(rings, "body_tail", lambda *_: (side, 0, 0), wall=True)
    groups["body_frame", atlas.Material.CHROME].extend(opening.cubes)
    back = [[left[0],right[0]] for left,right in zip(walls[0][:-1],walls[1][:-1])]
    skin(back, "body_tail", lambda *_: (0, 0, 1), axis_hint=(1,0,0))
    bottom = list(zip(walls[0][-1], walls[1][-1]))
    cut_z = D.REAR_AXLE_Z - D.TYRE_RADIUS
    for rear, front in zip(bottom, bottom[1:]):
        if front[0][2] >= cut_z:
            continue
        if rear[0][2] > cut_z:
            rear = [plates.add(a, plates.mul(plates.sub(b,a), (cut_z-a[2])/(b[2]-a[2])))
                    for a,b in zip(front,rear)]
        panel([*rear, *reversed(front)], "body_tail", HIDDEN_DENSITY, (0,-1,0), axis=(1,0,0))
    top = list(zip(walls[0][0],walls[1][0]))
    # The rear stem terminates within the first saddle plate at y=13.26 (ADR 0251).
    for (left, right), (next_left, next_right) in zip(top, top[1:]):
        panel([left, right, next_right, next_left], "body_tail", HIDDEN_DENSITY, (0, 1, 0),
              thickness=D.BODY_SADDLE_THICKNESS)

    for side in (-1,1):
        rings = [[_cowl_point(xi,t,side) for t in COWL_SECTIONS] for xi in COWL_STATIONS]
        # At each tip the crown and rolled lip meet on one straight edge.
        # Projecting every section of the bulge here folds the cap over itself.
        for ring in (rings[0], rings[-1]):
            tip = plates.sub(ring[-1], ring[0])
            ring[:] = [plates.add(ring[0], plates.mul(tip,t)) for t in COWL_SECTIONS]
        first, last = COWL_STATIONS.index(132), COWL_STATIONS.index(250)
        if side == 1:
            _vent_panel(rings, first, last, panel)
        skin(rings, "body_cowl", lambda *_: (side, 0, 0), cowl=True,
             skip=lambda i,j: side == 1 and first <= i < last and j in (2,3))
        piping = plates.Kit()
        seam = []
        for i, row in enumerate(rings):
            along = plates.sub(rings[min(i+1,len(rings)-1)][0], rings[max(0,i-1)][0])
            across = plates.sub(row[1],row[0])
            normal = plates.norm(plates.cross(along,across))
            if normal[1] < 0:
                normal = plates.mul(normal,-1)
            seam.append(plates.add(plates.add(row[0],plates.mul(across,.45)),plates.mul(normal,D.BODY_SEAM_SIZE/2)))
        piping.tube(seam, D.BODY_SEAM_SIZE, D.BODY_PIPE_COLOR)
        groups["body_cowl", atlas.Material.RUBBER].extend(piping.cubes)
        returns = []
        for ring in rings:
            p = ring[-1]
            width = abs(p[0])-D.BODY_COWL_INNER_X
            # Sweep the inner edge behind the front lip as the opening turns upward.
            sweep = kit.clamp((D.BODY_RETURN_SWEEP_END-p[2])/D.BODY_RETURN_SWEEP_RUN)
            q = [side*D.BODY_COWL_INNER_X, p[1]+width*D.BODY_RETURN_RISE, p[2]+width*sweep]
            returns.append([p,q])
        # Across the broad middle of the lip, two hidden cells fit one plate within .012 px.
        for i in (2,4,6):
            a,b,c = returns[i:i+3]
            panel([a[0],b[0],c[0],c[1],b[1],a[1]], "body_cowl", HIDDEN_DENSITY, (0,-1,0))
        for end in (returns[:3], returns[8:]):
            skin(end, "body_cowl", lambda *_: (0, -1, 0), density=HIDDEN_DENSITY)
        lip = plates.Kit()
        lip.tube([row[-1] for row in rings], D.BODY_LIP_SIZE, D.BODY_LIP_COLOR)
        groups["body_cowl", atlas.Material.CHROME].extend(lip.cubes)
        inner = [p for _, p in returns]
        crown = [(side*D.BODY_COWL_INNER_X, row[0][1], row[0][2]) for row in rings]
        profile = [(p[2], p[1]) for p in inner + list(reversed(crown))]
        zs, ys = zip(*profile)
        rectangle = [(side*D.BODY_COWL_INNER_X, y, z)
                     for z, y in ((min(zs), min(ys)), (min(zs), max(ys)),
                                  (max(zs), max(ys)), (max(zs), min(ys)))]
        panel(rectangle, "body_cowl", HIDDEN_DENSITY, (-side, 0, 0),
              mask=lambda p: plates.in_poly(p[2], p[1], profile))
        for index, direction in ((0, 1), (-1, -1)):
            top, lip = rings[index][0], rings[index][-1]
            for triangle in ([top, lip, inner[index]], [top, inner[index], crown[index]]):
                panel(triangle, "body_cowl", 6, (0,0,direction), axis=plates.sub(lip,top))
        wall = walls[side == 1]
        joins = []
        for ring in rings:
            p = ring[0]
            joins.append([p,[side*_wall_half_width(wall, p),p[1],p[2]]])
        skin(joins, "body_cowl", lambda *_: (0, 1, 0))


def _wall_half_width(wall, p):
    # Project p along x onto the tail wall; the last triangle that contains its
    # (y, z) wins, and points beside the wall keep the fallback width.
    x = D.BODY_JOIN_FALLBACK_X
    for a,b in zip(wall,wall[1:]):
        for j in range(len(a)-1):
            for A,B,C in ((a[j],a[j+1],b[j]),(a[j+1],b[j+1],b[j])):
                den = (B[2]-C[2])*(A[1]-C[1])+(C[1]-B[1])*(A[2]-C[2])
                if abs(den) < kit.FRAME_EPSILON:
                    continue
                u = ((B[2]-C[2])*(p[1]-C[1])+(C[1]-B[1])*(p[2]-C[2]))/den
                v = ((C[2]-A[2])*(p[1]-C[1])+(A[1]-C[1])*(p[2]-C[2]))/den
                if u >= 0 and v >= 0 and u+v <= 1:
                    x = abs(u*A[0]+v*B[0]+(1-u-v)*C[0])
    return x


def _floor(groups, panel, skin):
    # Each station supplies both lips, so the underside closes against the rolled edge.
    right = []
    for z, radius, lift in FLOOR_STATIONS:
        right.append([(D.BODY_ROLL_X + (x-D.BODY_ROLL_X)*radius,
                       D.BODY_DECK_Y + (y-D.BODY_DECK_Y)*radius + lift, z)
                      for x, y in ROLL_PROFILE])
    # Two facets retain the tapered outline where four would each raster to one row.
    for j in (1,3):
        right[1][j] = plates.mul(plates.add(right[1][j-1],right[1][j+1]),.5)
    left = [[plates.mirror_x(p) for p in row] for row in right]
    for side, roll in ((-1,left),(1,right)):
        skin(roll[1:], "body_floor", lambda *_: (side,0,0))
        for j in (0,2):
            tip, a, b = roll[0][0], roll[1][j], roll[1][j+2]
            panel([tip,a,b], "body_floor", 6, (side,0,0), axis=plates.sub(a,tip))
    ridge = [(0,row[0][1]+D.BODY_ROLL_X*D.BODY_DECK_CAMBER*(radius if z > 0 else 1),z)
             for row,(z,radius,_) in zip(right,FLOOR_STATIONS)]
    for roll in (left, right):
        skin([(row[0], mid) for row,mid in zip(roll,ridge)], "body_floor",
             lambda *_: (0,1,0), axis_hint=(1,0,0))
    # Across-board texel rows end exactly at each station. A lengthwise
    # raster lets the low-density underside show past the tapered rear edge.
    skin([(a[-1], b[-1]) for a,b in zip(left,right)], "body_floor",
         lambda *_: (0,-1,0), density=HIDDEN_DENSITY, axis_hint=(1,0,0))
    panel([*left[-1], *reversed(right[-1]), ridge[-1]], "body_floor", HIDDEN_DENSITY, (0,0,-1), axis=(1,0,0))

    chrome, rubber = plates.Kit(), plates.Kit()
    for roll in (left, right):
        side = math.copysign(1, roll[0][0][0])
        chrome.tube([(side * (abs(row[2][0]) + .035), row[2][1], row[2][2])
                     for row in roll], D.BODY_FLOOR_EDGE_SIZE, D.BODY_RAIL_COLOR)
    for x in D.BODY_RAIL_X:
        lift = (D.BODY_ROLL_X-abs(x))*D.BODY_DECK_CAMBER
        rail_y = D.BODY_RAIL_Y+lift
        rise = []
        for t in (0, .5, 1):
            y = rail_y + D.BODY_RAIL_RISE*t*t
            rise.append((x,y,kit.shield_z(x,y)+D.BODY_RAIL_SHIELD_OFFSET))
        chrome.tube([(x,rail_y,D.BODY_RAIL_REAR),*rise],
                    D.BODY_RAIL_SIZE, D.BODY_RAIL_COLOR)
        rubber.box((x-D.BODY_TREAD_HALF_WIDTH,D.BODY_TREAD_BOTTOM+lift,D.BODY_TREAD_FRONT),
                   (x+D.BODY_TREAD_HALF_WIDTH,D.BODY_TREAD_TOP+lift,D.BODY_TREAD_REAR), D.BODY_TREAD_COLOR)
    groups["body_floor",atlas.Material.CHROME].extend(chrome.cubes)
    groups["body_floor",atlas.Material.RUBBER].extend(rubber.cubes)


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    for (assembly, material), cubes in _surfaces().items():
        adapter.add_plates(result, "body", cubes, material, assembly, assembly)
        # A closed shell only exposes the outward face of each textured plate.
        for source, cube in zip(cubes, result["body"][-len(cubes):], strict=True):
            if source.tex is not None:
                del cube["uv"]["north"]
    return result
