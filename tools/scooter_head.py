"""Pressed steering casting, rider instruments and opaque headlamp plates."""

import math
from collections import defaultdict
from functools import cache

from tool_loader import load_tool

dims = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
plates = load_tool("plate_kit")
adapter = load_tool("scooter_plates")
M = atlas.Material
AREA = "head"
ALLOCATION: int = 308
ASSEMBLIES: dict[str, int] = {
    "head_collar": 15,
    "head_headset": 32,
    "head_bib": 97,
    "head_lamp": 37,
    "head_meter": 19,
    "head_controls": 50,
    "head_levers": 8,
    "head_mirrors": 50,
}

# Extend the measured straight collar wall through the small end bevels.
COLLAR = ((17.25, -6.68, .651), (18.50, -6.305, .6385))
JOINT = ((-6.68, 18.05), (-7.25, 17.15), (-7.47, 16.55),
         (-7.15, 16.45), (-6.65, 17.22), (-6.05, 17.60))
# Measured lamp-side section of the horn (photo x, top, bottom, half width).
HORN_SHOULDER = (586, 113, 166, 1.35)
BIB = ((0, 20.65, 17.95, -8.25, -5), (.65, 20.5, 18.1, -8.1, -5.05),
       (1.2, 20.12, 18.46, -7.7, -5.05), (1.8, 19.55, 18.66, -6.9, -5.1),
       (2.4, 19.12, 18.48, -6.2, -5.15), (2.85, 19.02, 18.41, -6, -5.25))
WING_X = (-2.85,-1.8,-1.2,-.65,0,.65,1.2,1.8,2.85)
CONTROL_RINGS = ((2.8, 18.73, -5.65, .39), (3.85, 18.5725, -5.2, .38))
GRIP_CENTERS = ((3.85, 18.5725, -5.2), (5.65, 18.3025, -5.2))
LEVER = ((3.55, 18.8, -5.8), (4, 18.79, -6.05), (5.65, 18.54, -6.22),
         (6.05, 18.52, -6.12))
MIRROR_STEM = ((2.6, 18.7, -5.9), (2.6, 19.5, -5.9))
LENS_STOPS = ((0, (255, 255, 255)), (.35, (233, 237, 239)), (.5, (82, 93, 99)),
              (.65, (250, 252, 251)), (.9, (52, 62, 67)), (1, (233, 236, 238)))
DIAL_STOPS = ((0, (255, 254, 244)), (.72, (236, 232, 213)), (.85, (145, 155, 155)),
              (.91, (255, 255, 255)), (1, (89, 102, 109)))
BACK_STOPS = ((0, (228, 237, 240)), (.16, (255, 255, 255)), (.24, (39, 48, 55)),
              (.5, (16, 24, 28)), (.58, (227, 237, 239)), (.78, (255, 255, 255)),
              (1, (135, 150, 157)))
LENS_GRADIENT = ((54, 50, 6), (64, 64, 62))
LENS_SHADOW = (((7, 23), (27, 9), (34, 12), (42, 20)),
               ((42, 20), (24, 40), (23, 62), (34, 83)),
               ((12, 100), (-1, 70), (0, 48), (7, 23)))
LENS_CROSSBAR = ((7, 66), (40, 61), (95, 76), (122, 57))
LENS_ELLIPSES = ((64, 68, 13, 17, (81, 90, 96)), (60, 61, 8, 10, (246, 248, 245)))
LENS_ARC = (64, 64, 52, .3, 2.2, 7)
LENS_OPENING = 1.21
LENS_DENSITY = 20
LENS_FLUTES = (15, 118, 7, 1, .28)
LENS_CROSSBAR_STYLE = (5, .65, (35, 43, 46))
LENS_SHADOW_RGB = (36, 43, 48)
DIAL_TICKS = (96, 96, 54, 74, .75, 1.5, 12, 8)
DIAL_NEEDLE = ((96, 96), (53, 48), 9, (171, 44, 29))
DIAL_HUB = (96, 96, 6, (84, 91, 89))
DIAL_ARC = (94, 94, 80, 3.7, 5.2, 8)
DIAL_TICK_RGB = (52, 59, 60)
BACK_GRADIENT_VECTOR = (10, 128)
BACK_RIM = (64, 64, 62, 3, (237, 243, 245))


def _gradient(stops, t):
    t = max(0, min(1, t))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if a <= t <= b:
            return tuple(round(x+(y-x)*(t-a)/(b-a)) for x, y in zip(ca, cb))
    return stops[-1][1]


def _radial(x, y, circles):
    (ax, ay, ar), (bx, by, br) = circles
    dx, dy, dr = bx-ax, by-ay, br-ar
    px, py = x-ax, y-ay
    a = dx*dx+dy*dy-dr*dr
    b = -2*(px*dx+py*dy+ar*dr)
    c = px*px+py*py-ar*ar
    return max(0, (-b-math.sqrt(max(0, b*b-4*a*c)))/(2*a))


def _bezier(points):
    a, b, c, d = points
    return [tuple((1-t)**3*a[j]+3*(1-t)**2*t*b[j]+3*(1-t)*t*t*c[j]+t**3*d[j]
                  for j in range(2)) for t in (i/dims.HEAD_CURVE_STEPS for i in range(dims.HEAD_CURVE_STEPS+1))]


def _arc(x, y, shape):
    cx, cy, radius, start, end, width = shape
    return start <= math.atan2(y-cy, x-cx) % math.tau <= end and abs(math.hypot(x-cx, y-cy)-radius) <= width/2


def _blend(color, overlay, alpha):
    return tuple(round(a*(1-alpha)+b*alpha) for a, b in zip(color, overlay))


@cache
def _disc_pixel(kind):
    shadow = [p for curve in LENS_SHADOW for p in _bezier(curve)]
    crossbar = _bezier(LENS_CROSSBAR)

    def pixel(x, y):
        if kind == "back":
            dx, dy = BACK_GRADIENT_VECTOR
            color = _gradient(BACK_STOPS, (x*dx+y*dy)/(dx*dx+dy*dy))
            cx, cy, r, width, rim = BACK_RIM
            if abs(math.hypot(x-cx, y-cy)-r) <= width/2:
                color = rim
        elif kind == "lens":
            color = _gradient(LENS_STOPS, _radial(x, y, LENS_GRADIENT))
            if plates.in_poly(x, y, shadow):
                color = LENS_SHADOW_RGB
            if _arc(x, y, LENS_ARC):
                color = (dims.HEAD_ALPHA,)*3
            start, end, step, width, alpha = LENS_FLUTES
            if start-width <= x <= end:
                distance = abs((x-start+step/2)%step-step/2)
                # Average each narrow flute over a lens texel in artwork coordinates.
                footprint = 128/(2*LENS_OPENING*LENS_DENSITY)
                overlap = max(0,min(width,(footprint+width)/2-distance))
                color = _blend(color,(dims.HEAD_ALPHA,)*3,alpha*overlap/footprint)
            width, alpha, line_color = LENS_CROSSBAR_STYLE
            if any(plates.seg_dist(x, y, a, b) <= width/2 for a, b in zip(crossbar, crossbar[1:])):
                color = _blend(color, line_color, alpha)
            for cx, cy, rx, ry, fill in LENS_ELLIPSES:
                if ((x-cx)/rx)**2+((y-cy)/ry)**2 <= 1:
                    color = fill
        else:
            color = _gradient(DIAL_STOPS, math.hypot(x-96,y-96)/96)
            cx, cy, inner, outer, start, sweep, ticks, width = DIAL_TICKS
            for i in range(ticks+1):
                angle = math.pi*(start+i*sweep/ticks)
                a = (cx+inner*math.cos(angle), cy+inner*math.sin(angle))
                b = (cx+outer*math.cos(angle), cy+outer*math.sin(angle))
                if plates.seg_dist(x, y, a, b) <= width/2:
                    color = DIAL_TICK_RGB
            a, b, width, needle = DIAL_NEEDLE
            if plates.seg_dist(x, y, a, b) <= width/2:
                color = needle
            cx, cy, r, hub = DIAL_HUB
            if math.hypot(x-cx, y-cy) <= r:
                color = hub
            if _arc(x, y, DIAL_ARC):
                color = _blend(color, (dims.HEAD_ALPHA,)*3, dims.HEAD_DIAL_GLINT_ALPHA)
        return color
    return pixel


def _angles(count):
    return [math.tau*i/count for i in range(count)]


def _center(points):
    return tuple(sum(axis)/len(points) for axis in zip(*points))


def _panel(sheet, points, outside, color, density=12, axis=None, bleed=.035, margin=0):
    normal = plates.cross(plates.sub(points[1], points[0]), plates.sub(points[-1], points[0]))
    if plates.dot(normal, outside) < 0:
        points = list(reversed(points))
    sheet.flat(points, color, res=density, thick=.012, bleed=bleed,
               margin=margin, axis=axis, min_extent=.09)
    cube = sheet.cubes[-1]
    sheet.cubes[-1] = cube._replace(center=plates.sub(cube.center, plates.mul(cube.basis[2], .006)))


def _diffuse(normal):
    x,y,z = normal
    return .6*x*x + (.5 if y > 0 else 1)*y*y + .8*z*z


def _paint_factor(point, normal):
    height = kit.clamp((point[1]-17)/4)
    light = kit.clamp(.36*height + .45*(.5+.5*normal[1]) + .19*math.exp(-(point[0]/1.4)**2))
    return atlas.PAINT_EDGE_FACTOR + (1-atlas.PAINT_EDGE_FACTOR)*light


def _paint(point, normal, face=None):
    shade = _paint_factor(point,normal)
    if face is not None:
        shade = max(atlas.PAINT_EDGE_FACTOR, min(1, shade*_diffuse(normal)/_diffuse(face)))
    return tuple(round(c*shade) for c in atlas.PAINT_IVORY)


def _shell(sheet, rings, color, density=12, longitudinal=False):
    for a,b in zip(rings, rings[1:]):
        ca,cb = _center(a),_center(b)
        run = plates.sub(cb,ca)
        center = plates.mul(plates.add(ca,cb),.5)
        for i in range(len(a)):
            points = [a[i-1], a[i], b[i], b[i-1]]
            radial = plates.sub(_center(points), center)
            face = plates.norm(plates.cross(plates.sub(points[2],points[0]),plates.sub(points[3],points[1])))
            if plates.dot(face,radial) < 0:
                face = plates.mul(face,-1)
            def sample(p):
                dp = plates.sub(p,ca)
                along = plates.dot(dp,run)/plates.dot(run,run)
                smooth = plates.norm(plates.sub(dp,plates.mul(run,along)))
                return _paint(p,smooth,face) if color is _paint else color(p,smooth)
            axis = plates.sub(b[i],a[i]) if longitudinal else plates.sub(a[i],a[i-1])
            _panel(sheet, points, radial, sample, density, axis=axis)


def _paint_casting(groups, panels):
    normals = defaultdict(list)
    faces = []
    for assembly,points,outside in panels:
        plane = plates.norm(plates.cross(plates.sub(points[2],points[0]),
                                         plates.sub(points[3],points[1])))
        twist = abs(plates.dot(plates.sub(points[1],points[0]),plane))
        polygons = [points[:3],[points[0],*points[2:]]] if twist>.06 else [points]
        for poly in polygons:
            normal = plates.norm(tuple(map(sum,zip(*(plates.cross(poly[i-1],p) for i,p in enumerate(poly))))))
            if plates.dot(normal,outside)<0:
                normal = plates.mul(normal,-1)
            for vertex in poly:
                normals[vertex].append(normal)
            faces.append((assembly,poly,normal))

    # Adjacent facets share a lit value at each corner whenever both can
    # reproduce it within the ivory tint range. Interpolate those values
    # along the edge before converting back to the individual face's texels.
    light = {}
    for point,neighbors in normals.items():
        smooth = plates.norm(_center(neighbors))
        target = _diffuse(smooth)*_paint_factor(point,smooth)
        levels = [_diffuse(n) for n in neighbors]
        low,high = max(levels)*atlas.PAINT_EDGE_FACTOR,min(levels)
        light[point] = max(low,min(high,target)) if low<=high else (low+high)/2
    for assembly,poly,normal in faces:
        diffuse = _diffuse(normal)
        shades = [max(atlas.PAINT_EDGE_FACTOR,min(1,light[v]/diffuse)) for v in poly]
        def color(p):
            offsets = [plates.sub(v,p) for v in poly]
            lengths = [max(1e-8,plates.length(d)) for d in offsets]
            half = [plates.length(plates.cross(d,offsets[i-1])) /
                    max(1e-8,lengths[i]*lengths[i-1]+plates.dot(d,offsets[i-1]))
                    for i,d in enumerate(offsets)]
            weights = [(half[i]+half[(i+1)%len(poly)])/length for i,length in enumerate(lengths)]
            shade = sum(w*s for w,s in zip(weights,shades))/sum(weights)
            return tuple(round(c*shade) for c in atlas.PAINT_IVORY)
        _panel(groups[assembly,M.PAINT],poly,normal,color,18,bleed=.035,margin=.018)


def _casting(groups):
    collar = groups["head_collar", M.PAINT]
    # A flat facet faces forward so its highlight runs across the column.
    angles = [a+math.pi/8 for a in _angles(8)]
    column = [[(r*math.cos(a)/math.cos(math.pi/8), y, z+r*math.sin(a)/math.cos(math.pi/8))
               for a in angles] for y,z,r in COLLAR]
    _shell(collar,column,_paint,16)
    _panel(collar,column[0],(0,-1,0),lambda p: _paint(p,(0,-1,0)),12)

    cheeks = [[(x,y,z) for z,y in JOINT] for x in (-.35,.35)]
    for side, cheek in zip((-1,1), cheeks):
        _panel(collar,cheek,(side,0,0),lambda p: _paint(p,(side,0,0)),18,axis=(0,1,0))
    # The two upper returns are enclosed by the collar. Close the exposed
    # lower casting across its full width where it crosses the shield bead.
    left,right = cheeks
    for i in range(4):
        points = [left[i],right[i],right[i+1],left[i+1]]
        _,dy,dz = plates.sub(left[i+1],left[i])
        normal = plates.norm((0,-dz,dy))
        _panel(collar,points,normal,lambda p: _paint(p,normal),18,axis=(1,0,0))

    # The measured transverse bib is the rear of the casting, including the
    # saddle under the meter. Loft the lamp neck from an opening in its front.
    rings = []
    for x in WING_X:
        high,low,front,back = (kit.smooth(BIB,abs(x),c) for c in (1,2,3,4))
        ring = []
        for i,a in enumerate(_angles(12)):
            y = (high+low)/2+(high-low)*math.cos(a)/2
            z = (front+back)/2+(back-front)*math.sin(a)/2
            if i in (0,1,2,3):
                # Flatten the crown onto the tilted dial seat before it rolls
                # over the rider-facing edge of the casting.
                weight = kit.clamp((1.2-abs(x))/.55)
                if i == 2:
                    z += .10*weight
                if i == 3:
                    z += .38*weight
                    y += .18*weight
                else:
                    cy,cz = dims.HEAD_METER_POSITION[1:]
                    seat = cy-(z-cz)*math.tan(dims.HEAD_METER_TILT)
                    y += weight*(seat-y)
            ring.append((x,y,z))
        rings.append(ring)
    panels = []
    for row,(a,b) in enumerate(zip(rings,rings[1:])):
        for i in range(12):
            if 2 <= row < 6 and (7 <= i < 11 or 3 <= i < 5):
                continue
            points = [a[i],a[(i+1)%12],b[(i+1)%12],b[i]]
            radial = plates.sub(_center(points),_center(a+b))
            panels.append(("head_bib",points,(0,*radial[1:])))
    # Start at the right equator of the port and walk through its crown.
    port = [rings[x][i] for x,i in ((6,9),(6,10),(6,11),(5,11),
            (4,11),(3,11),(2,11),(2,10),(2,9),(2,8),(2,7),(3,7),
            (4,7),(5,7),(6,7),(6,8))]
    rear_port = [rings[x][i] for x,i in ((6,4),(6,3),(5,3),(4,3),(3,3),(2,3),
                                            (2,4),(2,5),(3,5),(4,5),(5,5),(6,5))]
    z,y = dims.i2m(*dims.HEAD_LAMP_PHOTO)
    nose = [(1.42*math.cos(a),y+1.40*math.sin(a),z+.10) for a in _angles(16)]
    station,high,low,width = HORN_SHOULDER
    shoulder_z,top = dims.i2m(station,high)
    _,bottom = dims.i2m(station,low)
    throat = [(width*math.cos(a),(top+bottom+(top-bottom)*math.sin(a))/2,shoulder_z)
              for a in _angles(16)]
    for a,b in ((nose,throat),(throat,port)):
        for i in range(16):
            points = [a[i-1],a[i],b[i],b[i-1]]
            radial = plates.sub(_center(points),_center(a+b))
            panels.append(("head_headset",points,(*radial[:2],0)))
    bib = groups["head_bib", M.PAINT]
    ends = ((-1,rings[0]),(1,rings[-1]))
    # Fair the junction of the two lofts while retaining the bezel, socket
    # and dial mating surfaces. Each shared vertex moves only once per pass.
    fixed = set(nose+throat+port+rear_port+rings[0]+rings[-1])
    fixed.update(ring[i] for ring in rings[3:6] for i in (1,2))
    adjacent = defaultdict(set)
    for _,points,_ in panels:
        for i,p in enumerate(points):
            adjacent[p].update((points[i-1],points[(i+1)%len(points)]))
    # Retain the small waist where the bell meets the broader handlebar wings.
    vertices = {p:p for p in adjacent}
    for p,a in zip(port,_angles(len(port))):
        vertices[p] = (1.07*math.cos(a),19.57+1.04*math.sin(a),-7.37)
    boss_y = dims.i2m(524,156.5)[1]
    for p,a in zip(rear_port,_angles(len(rear_port))):
        dy = .57*math.sin(a)
        vertices[p] = (1.05*math.cos(a),boss_y+dy,-4.91-.25*dy)
    for _ in range(2):
        vertices = {p: v if p in fixed else plates.add(plates.mul(v,.52),
                    plates.mul(_center([vertices[q] for q in sorted(adjacent[p])]),.48))
                    for p,v in vertices.items()}
    _paint_casting(groups,[(name,[vertices[p] for p in points],outside)
                            for name,points,outside in panels])
    boss = [[vertices[p] for p in rear_port],
            [(.76*math.cos(a),boss_y+.34*math.sin(a),-4.63-.12*math.sin(a))
             for a in _angles(len(rear_port))]]
    _shell(bib,boss,_paint,18)
    def boss_face(p):
        radius = math.hypot(p[0]/.76,(p[1]-boss_y)/.34)
        shade = .98-.15*math.exp(-((radius-.83)/.12)**2)
        return tuple(round(c*shade) for c in atlas.PAINT_IVORY)
    _panel(bib,boss[-1],(0,0,1),boss_face,20,axis=(1,0,0))
    for side,ring in ends:
        center = _center(ring)
        def ferrule(p):
            if math.hypot(p[1]-center[1],p[2]-center[2]) < .26:
                return atlas.RUBBER
        for sheet, color in ((bib, lambda p: None if ferrule(p) else _paint(p,(side,0,0))),
                             (groups["head_bib", M.RUBBER], ferrule)):
            _panel(sheet,ring,(side,0,0),color,axis=(0,1,0))


def _disc(sheet, center, horizontal, vertical, radius, color, density, sides):
    points = [plates.add(center,plates.add(plates.mul(horizontal,radius*math.cos(a)),
                                           plates.mul(vertical,radius*math.sin(a)))) for a in _angles(sides)]
    normal = plates.cross(horizontal,vertical)
    def pixel(p):
        delta = plates.sub(p, center)
        return color(plates.dot(delta,horizontal)/radius,plates.dot(delta,vertical)/radius)
    _panel(sheet,points,normal,pixel,density,axis=horizontal,bleed=0)


def _rim(sheet, origin, horizontal, vertical, radius, opening, depth, sides=20, density=20):
    # Each chord is one deep plate. Its two annular faces share the mitered
    # mask and its straight outer edge carries the chrome sidewall.
    normal = plates.cross(horizontal,vertical)
    directions = [plates.add(plates.mul(horizontal,math.cos(a)),plates.mul(vertical,math.sin(a)))
                  for a in _angles(sides)]
    for i,d in enumerate(directions):
        e = directions[i-1]
        points = [plates.add(origin,plates.mul(direction,r))
                  for direction,r in ((e,radius),(d,radius),(d,opening),(e,opening))]
        radial = plates.norm(plates.add(e,d))
        def metal(p):
            distance = plates.dot(plates.sub(p,origin),radial)/plates.dot(d,radial)
            t = (distance-opening)/(radius-opening)
            return _gradient(((0,(118,130,139)),(.4,(237,242,243)),(1,(164,177,184))),t)
        _panel(sheet,points,normal,metal,density,axis=plates.sub(points[1],points[0]),bleed=.04)
        cube = sheet.cubes[-1]
        sidewall = "up" if plates.dot(cube.basis[1],radial)>0 else "down"
        sheet.cubes[-1] = cube._replace(group=sidewall,size=(*cube.size[:2],depth),
            center=plates.sub(cube.center,plates.mul(normal,(depth-cube.size[2])/2)))


def _lamp(groups):
    z,y = dims.i2m(*dims.HEAD_LAMP_PHOTO)
    opening = LENS_OPENING
    _rim(groups["head_lamp",M.CHROME],(0,y,z-.34),(1,0,0),(0,-1,0),1.44,opening,.47)

    # Rectangle ends lie underneath the bezel. The switched entity material
    # ignores alpha, so each strip has a completely opaque rectangular tile.
    lens = groups["head_lamp", M.LENS]
    # Even thousandths keep both edges and the pivot exact in the rounded pack.
    half_step = math.ceil(opening/17*1000)/1000
    for i in range(17):
        low,high = ((2*j-17)*half_step for j in (i,i+1))
        nearest = max(low,-high,0)
        width = math.sqrt(opening**2-nearest**2)+.046
        points = [(x,y+dy,z-.29) for x,dy in ((-width,low),(-width,high),(width,high),(width,low))]
        def glass(p):
            return _disc_pixel("lens")(64+64*p[0]/opening,64-64*(p[1]-y)/opening)
        _panel(lens,points,(0,0,-1),glass,LENS_DENSITY,axis=(1,0,0),bleed=0)


def _meter(groups):
    center = dims.HEAD_METER_POSITION
    c,s = math.cos(dims.HEAD_METER_TILT), math.sin(dims.HEAD_METER_TILT)
    up = (0,c,s)
    along = (0,s,-c)
    top = plates.add(center,plates.mul(up,.085))
    _rim(groups["head_meter",M.CHROME],top,(1,0,0),along,.59,.42,.10,18,16)
    face = plates.add(top,plates.mul(up,.004))
    def dial_color(x,v):
        # Average the artwork over a texel to retain the circular bezel and
        # even tick lengths at the size of the rider instrument.
        dial = _disc_pixel("dial")
        samples = [dial(96*(1+x)+dx,96*(1+v)+dy)
                   for dx in (-2.4,0,2.4) for dy in (-2.4,0,2.4)]
        return tuple(round(channel/len(samples)) for channel in map(sum,zip(*samples)))
    _disc(groups["head_meter",M.PLATE],face,(1,0,0),along,.51,
          dial_color,23,32)


def _controls(groups,side):
    chrome = groups["head_controls",M.CHROME]
    rings = [[(side*x,y+r*math.cos(a),z+r*math.sin(a)) for a in _angles(8)]
             for x,y,z,r in CONTROL_RINGS]
    def housing(p,n):
        rib = .5+.5*math.cos((abs(p[0])-2.88)*math.tau/.32)
        return _blend((70,81,87),(238,244,246),.12+.76*rib+.10*n[1])
    _shell(chrome,rings,housing,18)
    grip = groups["head_controls",M.LEATHER]
    radius = dims.HEAD_GRIP_RADIUS
    rings = [[(side*x,y+radius*math.cos(a),z+radius*math.sin(a)) for a in _angles(8)]
             for x,y,z in GRIP_CENTERS]
    def leather(p,n):
        shade = .90+.10*n[1]
        return tuple(round(c*shade) for c in dims.HEAD_GRIP_RGB)
    _shell(grip,rings,leather,18,True)
    cap = plates.add(_center(rings[-1]),(side*.025,0,0))
    for i,a in enumerate(rings[-1]):
        b = rings[-1][i-1]
        _panel(grip,[cap,a,b],(side,0,0),lambda p: dims.HEAD_GRIP_RGB,18,
               axis=plates.sub(b,a),bleed=.035)
    x,y,z,r = CONTROL_RINGS[-1]
    shoulder = [(side*x,y+r*math.cos(a),z+r*math.sin(a)) for a in _angles(8)]
    _panel(chrome,shoulder,(side,0,0),lambda p: (172,185,192),axis=(0,1,0))
    lever = groups["head_levers",M.CHROME]
    silver = (193,207,215)
    lever.tube([(side*x,y,z) for x,y,z in LEVER],dims.HEAD_LEVER_SIZE,silver)
    x = side*dims.HEAD_LEVER_PIVOT_X
    y0,y1 = dims.HEAD_LEVER_PIVOT_Y
    z0,z1 = dims.HEAD_LEVER_PIVOT_Z
    w = dims.HEAD_LEVER_PIVOT_HALF_WIDTH
    lever.box((x-w,y0,z0),(x+w,y1,z1),silver)


def _mirror(groups,side):
    chrome = groups["head_mirrors",M.CHROME]
    x,y,z = dims.HEAD_MIRROR_POSITION
    center = (side*x,y,z)
    dx,dy,dz = dims.HEAD_MIRROR_SOCKET_OFFSET
    socket = (side*(x+dx),y+dy,z+dz)
    chrome.tube([(side*x,y,z) for x,y,z in MIRROR_STEM]+[socket,center],
                dims.HEAD_MIRROR_STEM_SIZE,(177,195,204))
    angle = side*dims.HEAD_MIRROR_TILT
    horizontal = (math.cos(angle),0,-math.sin(angle))
    normal = (math.sin(angle),0,math.cos(angle))
    _rim(chrome,plates.add(center,plates.mul(normal,.15)),horizontal,(0,1,0),.96,.83,.35)
    for front,depth in ((True,-.18),(False,.13)):
        origin = plates.add(center,plates.mul(normal,depth))
        def reflection(x,v):
            if front:
                return _disc_pixel("back")(64*(1+x),64*(1+v))
            return (21,22,23)
        _disc(chrome,origin,horizontal,(0,-1 if front else 1,0),.91,reflection,22,20)


@cache
def _surfaces():
    groups = defaultdict(plates.Kit)
    _casting(groups)
    _lamp(groups)
    _meter(groups)
    for side in (-1,1):
        _controls(groups,side)
        _mirror(groups,side)
    return groups


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    for (assembly,material),sheet in _surfaces().items():
        lens = assembly == "head_lamp" and material == M.LENS
        bone = "headlights" if lens else "steer"
        adapter.add_plates(result,bone,sheet.cubes,material,assembly,"head_lens" if lens else assembly)
        for source,cube in zip(sheet.cubes,result[bone][-len(sheet.cubes):],strict=True):
            if source.group in ("up","down"):
                cube["uv"][source.group] = atlas.face("chrome",0,4,1,1 if assembly == "head_meter" else 8)
            elif source.tex:
                del cube["uv"]["north"]
            else:
                # A single interior swatch texel also fits the thin mirror stems.
                for face in cube["uv"].values():
                    face["uv_size"] = [1,1]
    return result
