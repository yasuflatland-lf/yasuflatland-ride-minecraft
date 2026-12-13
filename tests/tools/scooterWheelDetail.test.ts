import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());
const setup = `import math, sys
from unittest.mock import patch
sys.path.insert(0, 'tools')
from tool_loader import load_tool
r = load_tool('scooter_running')
t = load_tool('cube_tilt')
`;

it("exports every running cube once through its bone, material and assembly", async () => {
  await python.run(`${setup}
seen = set()
exported = []
add = r.adapter.add_plates
def record(area, bone, cubes, material, assembly, prefix):
    key = bone, material, assembly
    assert key not in seen
    seen.add(key)
    count = add(area, bone, cubes, material, assembly, prefix)
    exported.extend(area[bone][-count:])
    return count
with patch.object(r.adapter, 'add_plates', record):
    area = r.build()
assert sorted(map(id, exported)) == sorted(id(c) for cs in area.values() for c in cs)
assert len(exported) <= r.ALLOCATION == 420
assert {k:len(v) for k,v in area.assemblies.items()} == r.ASSEMBLIES
# First area in the base source geometry: 780 cubes per wheel, 132 on steer and 3 on body.
old = {
    'wheel_front': ((-1.517166,-.000899,-16.100899),(1.833,8.600899,-7.499101)),
    'wheel_rear': ((-1.520015,.171727,7.671725),(1.818,8.428273,15.928226)),
    'steer': ((-2.289,3.65,-14.02),(-.813056,8.6,-9.912)),
    'body': ((-2.05,5.32,-4.482),(-1.25,6.526,-1.992)),
}
assert area.keys() == old.keys()
r.kit.mirror_to_game([dict(name=n,pivot=[0,0,0],cubes=cs) for n,cs in area.items()])
for n,cs in area.items():
    for actual,expected in zip(t.bounds(cs),old[n]):
        assert max(abs(a-b) for a,b in zip(actual,expected)) <= .5, (n,actual,expected)
`);
});

it("rolls both tyre crowns on the axle circle and retains the hover locator depth", async () => {
  await python.run(`${setup}
area = r.build()
for side,axle,scale,outer in [('front',-11.8,1,-1.833),('rear',11.8,.96,-1.818)]:
    wheel = area['wheel_'+side]
    rubber = [c for c in wheel if r.atlas.REGISTRY._regions[c['uv']['south'].region].material == r.M.RUBBER]
    assert 16 <= len(rubber)/3 <= 24
    # The opaque outward face of each crown plate spans one chord of the rolling circle.
    radius = 4.3*scale
    radii = []
    bearings = []
    for cube in rubber:
        face, = cube['uv'].values()
        region = r.atlas.REGISTRY._regions[face.region]
        assert region.pixel(0,0)[3] == 255
        # The south face is local +z (corners 4..7); only this face carries tyre texels.
        points = t.corners(cube)[4:]
        radii.extend(math.hypot(y-4.3,z-axle) for _,y,z in points)
        if min(x for x,_,_ in points) < 0 < max(x for x,_,_ in points):
            y = sum(p[1] for p in points)/4-4.3
            z = sum(p[2] for p in points)/4-axle
            assert abs(math.hypot(y,z)-radius) < .1
            bearings.append(math.atan2(y,z) % math.tau)
    assert abs(max(radii)-radius) <= .1
    assert 16 <= len(bearings) <= 24
    bearings.sort()
    for a,b in zip(bearings,bearings[1:]+[bearings[0]+math.tau]):
        assert abs(b-a-math.tau/len(bearings)) < .002
    assert abs(t.bounds(wheel)[0][0]-outer) < 1e-6
    # Roll about x leaves lateral separation invariant. The exposed cap lies opposite the fork.
    assert t.bounds(area['steer'])[0][0] > 0
    cap = [c for c in wheel if r.atlas.REGISTRY._regions[c['uv']['south'].region].material == r.M.CHROME]
    exposed = [c for c in cap if c["pivot"][0] < 0]
    assert t.bounds(exposed)[1][0] < 0
    # Rotation preserves distance to the dropped axle at every angle of the fold.
    surface = r._surfaces()['wheel_'+side,'running_wheel_'+side,r.M.CHROME]
    def swept_radius(cube, plate):
        if plate.tex.w == 1 or plate.tex.h == 1:
            return max(math.dist(p,(0,4.3,axle)) for p in t.corners(cube))
        # Rectangular cutout corners have no surface. Bound the entire visible texel by its diagonal.
        w,h,rgba = plate.tex
        dx,dy = plate.size[0]/w,plate.size[1]/h
        origin = (0,4.3,axle)
        cy,cz = [r.plates.dot(r.plates.sub(plate.center,origin),axis) for axis in plate.basis[:2]]
        max_radius = max(math.hypot(cy+(u+.5-w/2)*dx,cz+(v+.5-h/2)*dy)
                         for v in range(h) for u in range(w) if rgba[(w*v+u)*4+3])
        return math.hypot(abs(plate.center[0])+.008, max_radius+math.hypot(dx,dy)/2)
    sweep = max(swept_radius(c,p) for c,p in zip(cap,surface.cubes,strict=True))
    dropped = (0,4.3-r.dims.FOLD_DROP,axle)
    for fixed in area['steer']:
        lo,hi = t.bounds([fixed])
        nearest = [max(a,min(b,v)) for a,b,v in zip(lo,hi,dropped)]
        assert sweep < math.dist(dropped,nearest)
`);
});

it("keeps the tyre shoulders inside the whitewall outline on both wheel faces", async () => {
  await python.run(`${setup}
groups = r._surfaces()
half = r.dims.TYRE_HALF_WIDTH
for side, axle, scale in ('front', r.dims.FRONT_AXLE_Z, 1), ('rear', r.dims.REAR_AXLE_Z, .96):
    wheel = 'wheel_' + side
    def cubes(material):
        return groups[wheel, 'running_' + wheel, material].cubes
    def point(plate, u, v):
        k = r.plates
        origin = k.add(plate.center, k.mul(plate.basis[2], plate.size[2]/2))
        return k.add(origin, k.add(k.mul(plate.basis[0], u), k.mul(plate.basis[1], v)))

    for sign in (-1, 1):
        rim = []
        for plate in cubes(r.M.RUBBER):
            edge = [p for u in (-1, 1) for v in (-1, 1)
                    if sign*(p := point(plate, u*plate.size[0]/2, v*plate.size[1]/2))[0] >= half - 1e-6]
            if not edge:
                continue
            assert len(edge) == 2
            assert all(abs(x - sign*half) < 1e-6 for x, _, _ in edge)
            rim.extend(edge)
        assert len(rim) == 2*r.TYRE_FACETS
        assert all(abs(math.hypot(y-r.dims.AXLE_Y, z-axle)/scale - r.WALL_RADIUS) < .02
                   for _, y, z in rim)

        discs = [plate for plate in cubes(r.M.WHITEWALL) if plate.basis[2][0]*sign > .99]
        assert len(discs) == 4
        for degree in range(360):
            angle = math.radians(degree + .5)
            for radius, pale in ((2.96, False), (3.04, True), (3.68, True), (3.81, None)):
                point_at_radius = (sign*half,
                                   r.dims.AXLE_Y + scale*radius*math.cos(angle),
                                   axle + scale*radius*math.sin(angle))
                colors = []
                for plate in discs:
                    offset = r.plates.sub(point_at_radius, plate.center)
                    u, v = (r.plates.dot(offset, axis)/span + .5
                            for axis, span in zip(plate.basis[:2], plate.size))
                    w, h, rgba = plate.tex
                    if 0 <= u < 1 and 0 <= v < 1:
                        index = 4*(int(v*h)*w + int(u*w))
                        if rgba[index+3]:
                            colors.append(rgba[index:index+3])
                assert bool(colors) == (pale is not None), (side, sign, degree, radius, colors)
                if pale is not None:
                    assert all((min(rgb) >= 185) == pale for rgb in colors), (side, sign, degree, radius, colors)
`);
});

it("seats every hub cone on its side disc and leaves no flat chrome lip below the cap", async () => {
  await python.run(`${setup}
area = r.build()
for bone in ('wheel_front','wheel_rear'):
    for sign in (-1,1):
        def spans(material):
            for cube in area[bone]:
                face = cube['uv']['south']
                if r.atlas.REGISTRY._regions[face.region].material == material:
                    xs = [sign*p[0] for p in t.corners(cube)[4:]]
                    if min(xs) > 0:
                        yield min(xs),max(xs)
        discs = list(spans(r.M.WHITEWALL))
        assert len(discs) == 4
        plane = r.dims.TYRE_HALF_WIDTH
        assert all(abs(x-plane) < 1e-5 for disc in discs for x in disc)
        bead,cap = plane+.04,1.40
        cones = []
        for lo,hi in spans(r.M.CHROME):
            if hi-lo < 1e-5:
                assert not bead+1e-5 < lo < cap-1e-5, (bone,sign,lo)
            # Export rounds plate transforms to model precision.
            elif abs(hi-cap) < .002:
                cones.append(lo)
        assert len(cones) == r.TYRE_FACETS
        assert all(abs(x-plane) < .002 for x in cones), (bone,sign,cones)
`);
});

it("draws the lug washers, four nuts and six slotted screws on the exposed disc", async () => {
  await python.run(`${setup}
for side,axle,scale in [('front',-11.8,1),('rear',11.8,.96)]:
    bone = 'wheel_'+side
    discs = r._surfaces()[bone,'running_'+bone,r.M.WHITEWALL].cubes
    chrome = r._surfaces()[bone,'running_'+bone,r.M.CHROME].cubes
    beads = [p for p in chrome if abs(p.center[0]+1.082) < .001]
    hubs = [p for p in chrome if abs(abs(p.center[0])-1.392) < .001]
    assert (len(discs),len(beads),len(hubs)) == (8,4,2)
    for sign in (-1,1):
        def sample(panels,y,z):
            for c in panels:
                if c.center[0]*sign <= 0:
                    continue
                p = r.plates.sub((c.center[0],4.3+y*scale,axle+z*scale),c.center)
                uv = [r.plates.dot(p,c.basis[i])/c.size[i]+.5 for i in (0,1)]
                if all(-1e-8 <= value <= 1+1e-8 for value in uv):
                    u,v = [min(c.tex[i]-1,max(0,math.floor(value*c.tex[i]))) for i,value in enumerate(uv)]
                    start = 4*(v*c.tex.w+u)
                    if c.tex.rgba[start+3]:
                        return tuple(c.tex.rgba[start:start+3])
        for i in range(4):
            a = math.pi/4 + math.tau*i/4
            y,z = .82*math.cos(a),.82*math.sin(a)
            if sign < 0:
                assert sample(hubs,y,z) == r.NUT_FACE
                assert sample(hubs,y+.28,z) == r.WASHER
            else:
                assert sample(hubs,y,z) == r.CHROME
        if sign < 0:
            assert sample(discs,1.95,0) == r.CHROME
        else:
            assert sample(discs,1.95,0) == (183,174,152)
        assert sample(discs,3.55,3.55) is None
        assert sample(discs,3.3,0) == (230,228,221)
        for i in range(6):
            a = math.tau*i/6
            y,z = 2.43*math.sin(a),2.43*math.cos(a)
            assert sample(discs,y,z) == r.SHADOW
            assert sample(discs,y+.1*math.cos(a),z-.1*math.sin(a)) == r.SCREW
        for i in range(360):
            y,z = math.sin(math.radians(i)),math.cos(math.radians(i))
            assert max(sample(discs,2.96*y,2.96*z)) < 90
            if sign < 0:
                assert min(sample(beads,2.82*y,2.82*z)) >= 235
            else:
                assert sample(discs,2.82*y,2.82*z) == (219,220,212)
`);
});

it("bounds plate density and covers both fork leg sides with shaded paint inside the leg outline", async () => {
  await python.run(`${setup}
groups = r._surfaces()
shades = set()
for (bone,assembly,material),sheet in groups.items():
    for c in sheet.cubes:
        if c.tex is None:
            continue
        cap = 8 if bone == 'steer' else 4 if material == r.M.RUBBER else 36
        assert all(c.tex[i] <= c.size[i]*cap for i in (0,1))
        assert set(c.tex.rgba[3::4]) <= {0,255}
        if material == r.M.PAINT:
            for i in range(0,len(c.tex.rgba),4):
                if c.tex.rgba[i+3]:
                    shades.add(tuple(c.tex.rgba[i:i+3]))
assert len(shades) > 8
for shade in shades:
    assert all(round(v*r.atlas.PAINT_EDGE_FACTOR) <= s <= v for s,v in zip(shade,r.atlas.PAINT_IVORY))
sides = [c for c in groups['steer','running_fork',r.M.PAINT].cubes if abs(c.basis[2][0]) > .999]
assert sorted(round(c.basis[2][0]) for c in sides) == [-1,1]
for c in sides:
    w,h,rgba = c.tex
    assert rgba[3::4].count(255) > 50
    for v in range(h):
        for u in range(w):
            du = ((u+.5)/w-.5)*c.size[0]
            dv = ((v+.5)/h-.5)*c.size[1]
            _,y,z = r.plates.add(c.center,r.plates.add(r.plates.mul(c.basis[0],du),r.plates.mul(c.basis[1],dv)))
            inside = r.plates.in_poly(z,y,r.LEG)
            assert rgba[4*(v*w+u)+3] == (255 if inside else 0), (u,v,y,z,inside)
area = r.build()
for assembly in ('running_pedal','running_fork','running_spring'):
    hardware = [c for c in area.assemblies[assembly] if len(c['uv']) == 6
                and r.atlas.REGISTRY._regions[c['uv']['up'].region].material == r.M.CHROME]
    assert hardware
    for cube in hardware:
        for face in cube['uv'].values():
            assert face.region == 'chrome'
            assert face['uv_size'][1] >= 8
`);
});
