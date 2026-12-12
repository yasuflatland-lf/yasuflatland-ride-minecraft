"""Use the unmirrored scooter frame so the shield shares its profile with the body."""

import math
from collections import defaultdict
from functools import cache

from tool_loader import load_tool

D = load_tool("scooter_dims")
kit = load_tool("scooter_kit")
atlas = load_tool("scooter_atlas")
plates = load_tool("plate_kit")
adapter = load_tool("scooter_plates")
shade = load_tool("render_preview").shade
Material = atlas.Material
AREA = "shield"
ALLOCATION: int = 330
ASSEMBLIES: dict[str, int] = {
    "shield_face": 124,
    "shield_trim": 40,
    "shield_ridge": 55,
    "shield_fender": 111,
}

SPINE_TOP = (570,188,.36)
SPINE_FOOT = (630,331,1.78)
SPINE_STATIONS = 8
ROWS = (D.SHIELD_BOTTOM,5.4,6.8,8.4,10.1,11.7,13.3,14.8,
        D.SHIELD_TOP-D.SHIELD_CORNER_RADIUS)
SPINE_SECTIONS = (-1,-.65,0,.65,1)
TOP = ((553,412),(565,381),(580,358),(600,341),(630,331),
       (660,328),(690,333),(715,345),(735,362),(746,381))
BOT = ((553,446),(565,435),(585,418),(610,402),(640,392),
       (670,391),(700,395),(725,392),(746,384))
FENDER_STATIONS = (553,565,583,608,620,640,665,690,710,724,736,742,746)
FENDER_WIDTH = ((715,1),(730,.98),(746,.92))
LIP_DROP = ((700,1),(724,.8),(738,.36),(746,.12))
FENDER_BOLTS = ((592,378),(606,371))
HORN_POSITION = (615,296)
BOLT_COLOR = (184,190,194)


def _bead(u,v):
    return atlas._chrome(0,(2,1,2,3)[u])


atlas.register("shield_bead",4,1,Material.CHROME,_bead)


def _shield_top(x):
    r = D.SHIELD_CORNER_RADIUS
    d = abs(x)-(D.SHIELD_HALF_WIDTH-r)
    return D.SHIELD_TOP if d <= 0 else D.SHIELD_TOP-r+math.sqrt(max(0,r*r-d*d))


def _face_point(x,y):
    y = min(y,_shield_top(x))
    return (x,y,kit.shield_z(x,y))


def _fender_width(xi):
    if xi < D.SHIELD_FENDER_WIDTH_FULL:
        return (D.SHIELD_FENDER_REAR_WIDTH+(xi-D.SHIELD_FENDER_REAR)
                *D.SHIELD_FENDER_WIDTH_GAIN/D.SHIELD_FENDER_WIDTH_SPAN)
    return D.SHIELD_FENDER_HALF_WIDTH*kit.smooth(FENDER_WIDTH,xi)


def _lip_drop(xi):
    return kit.smooth(LIP_DROP,xi)


def _lip_bottom(xi):
    u = max(0,(xi-D.SHIELD_FENDER_LIP_START)/D.SHIELD_FENDER_LIP_SPAN)
    upper = kit.smooth(TOP,xi)+D.SHIELD_FENDER_LIP_UPPER*_lip_drop(xi)
    return kit.smooth(BOT,xi)*(1-u**4)+(upper+D.SHIELD_FENDER_LIP_END)*u**4


def _fender_rings():
    rings = []
    for xi in FENDER_STATIONS:
        z,y = D.i2m(xi,kit.smooth(TOP,xi))
        _,bottom = D.i2m(xi,_lip_bottom(xi))
        w = _fender_width(xi)
        arch = []
        for u in (-1, -.84, -.5, 0, .5, .84, 1):
            drop = D.SHIELD_FENDER_ARCH_DROP*(1-math.sqrt(max(0,1-u*u)))
            arch_y = y-drop*_lip_drop(xi)
            # Leave room for the chord and opaque texels between shield stations.
            arch_z = min(z,kit.shield_z(u*w,arch_y)-.14) if xi <= 583 else z
            arch.append((u*w,arch_y,arch_z))
        rings.append([(-w,bottom,z),*arch,(w,bottom,z)])
    return rings


def _ivory(point, normal, smooth=None):
    height = kit.clamp((point[1]-D.SHIELD_BOTTOM)/(D.SHIELD_TOP-D.SHIELD_BOTTOM))
    light = .47 + .23*height + .2*normal[1] - .08*abs(normal[0])
    factor = atlas.PAINT_EDGE_FACTOR + (1-atlas.PAINT_EDGE_FACTOR)*light
    if smooth is not None:
        # Match the diffuse light across the curved pressings within the available ivory range.
        correction = factor*(shade(smooth)/shade(normal)-1)
        room = 1-factor if correction > 0 else factor-atlas.PAINT_EDGE_FACTOR
        factor += room*math.tanh(correction/room)
    factor = min(1, max(atlas.PAINT_EDGE_FACTOR, factor))
    return tuple(round(c*factor) for c in atlas.PAINT_IVORY)


def _plane_normal(points):
    winding = (0,0,0)
    for p,q in zip(points,points[1:]+points[:1]):
        winding = plates.add(winding,plates.cross(p,q))
    return plates.norm(winding)


class _Panels(defaultdict):
    def __init__(self):
        super().__init__(list)

    def panel(self, points, assembly, normal, density, axis, detail=None, shading=None,
              margin=.07, surface=None, bleed=.065, thickness=D.SHIELD_PANEL_THICKNESS):
        sheet = plates.Kit()
        plane = _plane_normal(points)
        if plates.dot(plane, normal) < 0:
            points = list(reversed(points))
            plane = plates.mul(plane,-1)

        def face_color(p, side, face_normal):
            if surface is None:
                return _ivory(p, plane, shading(p) if shading else None)
            # Both skins sample one continuous pressing. Undo each actual plate's
            # directional light before applying the light of the smooth surface.
            factor = max(atlas.PAINT_EDGE_FACTOR,min(1,surface(p,side,face_normal)/shade(face_normal)))
            return tuple(round(c*factor) for c in atlas.PAINT_IVORY)

        sheet.flat(points, lambda p: (detail(p) if detail else None) or face_color(p,1,plane),
                   res=density, axis=axis, bleed=bleed, margin=margin, thick=thickness)
        for cube in sheet.cubes:
            if assembly == "shield_face":
                back = plates.Kit()
                # The folded web meets the front skin at the centreline. Give the
                # inner skin clearance there, tapering it to the original rim.
                span = D.SHIELD_HALF_WIDTH-D.SHIELD_CORNER_RADIUS
                inner = [(x,y,z+D.SHIELD_WEB_CLEARANCE*max(0,1-abs(x)/span))
                         for x,y,z in reversed(points)]
                inner_normal = _plane_normal(inner)
                back.flat(inner, lambda p: face_color(p,-1,inner_normal), res=8,
                          axis=axis, bleed=.065, margin=.07, thick=D.SHIELD_PANEL_THICKNESS)
                self[assembly,Material.PAINT].extend(back.cubes)
            if not detail:
                self[assembly,Material.PAINT].append(cube)
                continue
            # Complementary texels keep the fastener chrome when the fender is dyed.
            tile = cube.tex
            paint, chrome = bytearray(tile.rgba), bytearray(len(tile.rgba))
            for i in range(0,len(paint),4):
                if tuple(paint[i:i+3]) == BOLT_COLOR and paint[i+3]:
                    chrome[i:i+4] = paint[i:i+4]
                    paint[i:i+4] = bytes(4)
            for pixels, material in ((paint,Material.PAINT),(chrome,Material.CHROME)):
                if any(pixels[3::4]):
                    self[assembly,material].append(cube._replace(tex=tile._replace(rgba=bytes(pixels))))

    def skin(self, rows, assembly, density, axis, shading=None, surface=None):
        outside = (0, 1, 0) if assembly == "shield_fender" else (0, 0, -1)
        for a,b in zip(rows,rows[1:]):
            for j in range(len(a)-1):
                points = [a[j],a[j+1],b[j+1],b[j]]
                normal = plates.norm(plates.cross(plates.sub(points[2],points[0]),
                                                  plates.sub(points[3],points[1])))
                if plates.dot(normal, outside) < 0:
                    normal = plates.mul(normal,-1)
                warp = abs(plates.dot(plates.sub(points[1],points[0]),normal))
                polys = (points[:3], [points[0],points[2],points[3]]) if warp > .07 else (points,)
                for poly in polys:
                    self.panel(poly, assembly, normal, density, axis, shading=shading,
                               surface=surface)


def _leg_shield(panels):
    def shield_light(p,side,face_normal):
        x,y,_ = p
        dx = kit.shield_z(x+.01,y)-kit.shield_z(x-.01,y)
        dy = kit.shield_z(x,y+.01)-kit.shield_z(x,y-.01)
        normal = plates.norm((dx,dy,-.02))
        height = kit.clamp((y-D.SHIELD_BOTTOM)/(D.SHIELD_TOP-D.SHIELD_BOTTOM))
        if side > 0:
            ivory = .935 - .065*(x/D.SHIELD_HALF_WIDTH)**2 + .018*(1-height)
        else:
            ivory = .935 - .045*(x/D.SHIELD_HALF_WIDTH)**2 + .025*(1-height)
        return ivory*shade(plates.mul(normal,side))

    w,r = D.SHIELD_HALF_WIDTH,D.SHIELD_CORNER_RADIUS

    # Fan the shoulder into the rounded corners without a horizontal seam under the trim.
    shoulder = [(-w+r-r*math.cos(t),D.SHIELD_TOP-r+r*math.sin(t))
                for t in (0,math.pi/4,math.pi/2)]
    shoulder += [(0,D.SHIELD_TOP),*((-x,y) for x,y in reversed(shoulder))]
    rows = [[_face_point(x,y) for x,_ in shoulder] for y in ROWS]
    baseline = D.SHIELD_TOP-r
    panels.skin(rows,"shield_face",10,(1,0,0),surface=shield_light)
    rim = []
    for (x,y),(xx,yy) in zip(shoulder,shoulder[1:]):
        xs = [x+(xx-x)*i/4 for i in range(5)]
        upper = [_face_point(u,_shield_top(u)) for u in xs]
        rim.extend(upper[:-1])
        lower = [_face_point(x,baseline), _face_point(xx,baseline)]
        normal = plates.norm(plates.cross(plates.sub(lower[1],lower[0]),
                                          plates.sub(upper[2],lower[0])))
        panels.panel([*lower,*reversed(upper)], "shield_face", plates.mul(normal,-1),
                     12,(1,0,0),surface=shield_light)
    rim.append(_face_point(*shoulder[-1]))

    trim = plates.Kit()
    edge = [row[0] for row in rows[:-1]] + rim
    edge += [row[-1] for row in reversed(rows[:-1])]
    trim.tube([(x,y,z+D.SHIELD_TRIM_OFFSET) for x,y,z in edge],D.SHIELD_TRIM_SIZE,(184,187,185))
    # With the tangent on local Y, V measures distance along all four long faces.
    panels["shield_trim",Material.CHROME].extend(
        bar._replace(size=(bar.size[1],bar.size[2],bar.size[0]),
                     basis=(bar.basis[1],bar.basis[2],bar.basis[0])) for bar in trim.cubes)

    horn, = _horn().cubes
    _spine(panels,horn)
    panels["shield_ridge",Material.CHROME].append(horn)


def _spine(panels,horn):
    top_z,top_y = D.i2m(*SPINE_TOP[:2])
    foot_z,foot_y = D.i2m(*SPINE_FOOT[:2])
    top_width,foot_width = SPINE_TOP[2],SPINE_FOOT[2]
    top_edge = kit.shield_z(top_width,top_y)-.16
    foot_edge = kit.shield_z(foot_width,foot_y)-.16

    def width(t):
        return top_width+(foot_width-top_width)*(.23*t+.77*t*t)

    def light(p,side,face_normal):
        t = kit.clamp((top_y-p[1])/(top_y-foot_y))
        u = min(1,abs(p[0])/width(t))
        # Retain some directional light on the steep web and folded returns.
        ivory = .88+.07*(1-u*u)**2-.025*t
        return .25*(.612+.065*(1-u*u)**2)+.75*ivory*shade(face_normal)

    rows = []
    for i in range(SPINE_STATIONS+1):
        t = i/SPINE_STATIONS
        y = top_y+(foot_y-top_y)*t
        center = top_z+(foot_z-top_z)*t-.25*4*t*(1-t)
        edge = top_edge+(foot_edge-top_edge)*t-(.28+1.7*t)*4*t*(1-t)
        row = [(width(t)*u,y-D.SHIELD_SPINE_END_DROP*u*u*t*t,
                edge+(center-edge)*math.cos(u*math.pi/2)) for u in SPINE_SECTIONS]
        rows.append(row)

    for a,b in zip(rows,rows[1:]):
        for j in range(len(a)-1):
            outer,inner = (j,j+1) if j < len(a)//2 else (j+1,j)
            p,q,r,s = a[outer],b[outer],b[inner],a[inner]
            if b is rows[-1]:
                # At the foot both the longitudinal edge and the hem are exposed.
                # Each triangle puts one of those edges on a texture boundary.
                faces = (([p,q,s],plates.sub(q,p)),([q,r,s],plates.sub(r,q)))
            else:
                faces = (([p,q,r,s],plates.sub(q,p)),)
            for points,axis in faces:
                panels.panel(points,"shield_ridge",(0,0,-1),16,axis,
                             surface=light,margin=.045)
    for end in (0,-1):
        for a,b in zip(rows,rows[1:]):
            p,q = a[end],b[end]
            def flange(v):
                x,y,_ = v
                # Tuck the return beneath the flare to leave the ridge itself
                # as the visible outline, even where the shield curves away.
                inset = min(abs(x)*.8,max(.12,(kit.shield_z(x,y)-v[2]) * 1.5+.14))
                x -= math.copysign(inset,x)
                return (x,y,kit.shield_z(x,y)-.14)
            panels.panel([p,q,flange(q),flange(p)],"shield_ridge",
                         (math.copysign(1,p[0]),0,0),12,plates.sub(q,p),
                         surface=light,margin=.05)

    # The folded pressing has a web on its centreline. Follow the shield's
    # actual row chords here so the web meets the skin along its entire height.
    shell_y = [*ROWS,D.SHIELD_TOP]
    shell = [(y,kit.shield_z(0,y)) for y in shell_y]
    heights = [top_y,*[y for y in reversed(shell_y) if foot_y < y < top_y],foot_y]
    back = [(0,y,plates.lerp(shell,y)) for y in heights]
    centerline = [row[len(row)//2] for row in rows]
    front = [(0,y,z+.045) for _,y,z in centerline]
    radius = horn.size[1]/2
    up = (0, math.cos(D.SHIELD_HORN_PITCH), math.sin(D.SHIELD_HORN_PITCH))
    lip = [plates.add(plates.add(horn.center,(0,0,.045)),plates.mul(up,h*radius)) for h in (.94,-.94)]
    front = [p for p in front if not lip[1][1] <= p[1] <= lip[0][1]]
    front = sorted([*front,*lip],key=lambda p:-p[1])
    for side in (-1,1):
        panels.panel([*front,*reversed(back)],"shield_ridge",(side,0,0),20,(0,1,0),
                     surface=light,margin=0,bleed=.012)


def _fender(panels):
    rings = _fender_rings()

    def arch_normal(p):
        x,_,z = p
        xi = D.I2M_ORIGIN_X-z/D.I2M_SCALE
        u = max(-.995,min(.995,x/_fender_width(xi)))
        slope = D.SHIELD_FENDER_ARCH_DROP*_lip_drop(xi)*u/(_fender_width(xi)*math.sqrt(1-u*u))
        pitch = (kit.smooth(TOP,xi+1)-kit.smooth(TOP,xi-1))/2
        return plates.norm((slope,1,-pitch))
    panels.skin([ring[1:-1] for ring in rings],"shield_fender",12,(0,0,1),arch_normal)
    bolts = [D.i2m(x,y) for x,y in FENDER_BOLTS]

    def bolt(p):
        if any(math.hypot(p[2]-z,p[1]-y) <= D.SHIELD_BOLT_HALF_SIZE for z,y in bolts):
            return BOLT_COLOR
    for end,inner in ((0,1),(-1,-2)):
        for a,b in zip(rings,rings[1:]):
            p,q = a[end],b[end]
            def hem_shading(point):
                t = kit.clamp((point[2]-p[2])/(q[2]-p[2]))
                edge = p[1]+t*(q[1]-p[1])
                roll = kit.clamp((point[1]-edge)/D.SHIELD_FENDER_CURL_RISE)
                return plates.norm((math.copysign(1,p[0]),roll-1,0))
            normal = (math.copysign(1,p[0]),0,0)
            top_a,top_b = a[inner],b[inner]
            if a is rings[0]:
                # Keep the upper backing inside the trailing contour. Its visible
                # face sits behind the hem where the two alpha masks overlap.
                mid_a = plates.mul(plates.add(p,top_a),.5)
                mid_b = plates.mul(plates.add(q,top_b),.5)
                panels.panel([mid_a,mid_b,top_b,top_a],"shield_fender",normal,14,(0,0,1),
                             thickness=D.SHIELD_PANEL_THICKNESS-2*D.SHIELD_VALANCE_RECESS)
                top_a, top_b = mid_a, mid_b
            # Put the wheel opening on a horizontal texture boundary. Cutting this
            # long diagonal across the texel grid leaves teeth in the silhouette.
            panels.panel([p,q,top_b,top_a],"shield_fender",normal,14,plates.sub(q,p),
                         bolt if end==-1 else None, shading=hem_shading, margin=0)
    for ring,sign in ((rings[0],-1),(rings[-1],1)):
        if sign < 0:
            # The return folds inside the pointed hem. Its cutout needs room for bleed.
            ring = [(x,y+.22 if i in (0,len(ring)-1) else y,z)
                    for i,(x,y,z) in enumerate(ring)]
        lip = [[p,(p[0]*D.SHIELD_FENDER_END_SCALE,p[1]+D.SHIELD_FENDER_END_RISE,
                   p[2]+sign*D.SHIELD_FENDER_END_OFFSET)] for p in ring]
        panels.skin(lip,"shield_fender",8,None)

    crown = plates.Kit()
    xs = [D.SHIELD_CROWN_HALF_WIDTH*(2*i/D.SHIELD_CROWN_STEPS-1)
          for i in range(D.SHIELD_CROWN_STEPS+1)]
    arc = [(x,D.SHIELD_CROWN_Y-D.SHIELD_CROWN_DROP*(x/D.SHIELD_CROWN_HALF_WIDTH)**2,
            D.SHIELD_CROWN_Z) for x in xs]
    crown.flat([*arc,*[(x,y-D.SHIELD_CROWN_HEIGHT,z) for x,y,z in reversed(arc)]],
               lambda _: D.SHIELD_CROWN_COLOR, res=D.SHIELD_CROWN_DENSITY-4, axis=(1,0,0),
               bleed=0, thick=D.SHIELD_CROWN_THICKNESS)
    panels["shield_fender",Material.RUBBER].extend(crown.cubes)


@cache
def _surfaces():
    panels = _Panels()
    _leg_shield(panels)
    _fender(panels)
    return panels


def _horn():
    z,y = D.i2m(*HORN_POSITION)
    radius = D.SHIELD_HORN_DIAMETER*D.SHIELD_HORN_SCALE/2
    pitch = D.SHIELD_HORN_PITCH
    depth = D.SHIELD_HORN_DEPTH*D.SHIELD_HORN_SCALE/2
    center = (0,y+depth*math.sin(pitch),z+D.SHIELD_HORN_OFFSET-depth*math.cos(pitch))
    up = (0,math.cos(pitch),math.sin(pitch))

    def color(p):
        x = .5+p[0]/(2*radius)
        v = .5-plates.dot(plates.sub(p,center),up)/(2*radius)
        r = math.hypot(2*x-1,2*v-1)
        if r > D.SHIELD_HORN_RIM_RADIUS:
            return None
        if (D.SHIELD_HORN_SLOT_TOP <= v < D.SHIELD_HORN_SLOT_BOTTOM and
            any(0 <= x-D.SHIELD_HORN_SLOT_START-i*D.SHIELD_HORN_SLOT_STEP < D.SHIELD_HORN_SLOT_WIDTH
                for i in range(D.SHIELD_HORN_SLOT_COUNT))):
            return D.SHIELD_HORN_SLOT_COLOR
        return (D.SHIELD_HORN_FACE_COLOR if r < D.SHIELD_HORN_FACE_RADIUS
                else atlas._chrome(0,int(v*atlas.REGION_TEXELS))[:3])
    horn = plates.Kit()
    horn.flat([plates.add(center,(x,h*up[1],h*up[2])) for x,h in
               ((-radius,radius),(radius,radius),(radius,-radius),(-radius,-radius))],
              color,res=30,axis=(1,0,0),bleed=0,thick=.02)
    return horn


def build() -> kit.AreaCubes:
    result = kit.AreaCubes()
    surfaces = _surfaces()
    for (assembly, material), cubes in surfaces.items():
        bone = "steer" if assembly == "shield_fender" else "body"
        adapter.add_plates(result,bone,cubes,material,assembly,assembly)
        for cube in result[bone][-len(cubes):]:
            if assembly == "shield_trim":
                uv = atlas.faces("shield_bead",0,0,4,1)
                for cap in ("up","down"):
                    uv[cap] = atlas.face("shield_bead",0,0,1,1)
                cube["uv"] = uv
            elif material != Material.RUBBER:
                del cube["uv"]["north"]
    return result
