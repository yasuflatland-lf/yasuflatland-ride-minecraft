"""Helm and console bodies.

Helm parts are given as (u, v) pixels of a driver's-view drawing and cast from
_DRAWING_EYE onto tilted planes, so the model overlays the drawing from that eye.
The pitch, focal length and center below are that drawing's camera.
"""

import math

from plate_kit import add, cross, dot, length, mul, norm, sub
from sportsboat_hull_form import FLOOR
from sportsboat_palette import C, HELM_C as H

# Keep the drawing's camera fixed so a rideable seat change does not move the controls.
_DRAWING_EYE = (9.8, 29.3, 1.0)
_PITCH = 38 * math.pi / 180
_FORWARD = (0, -math.sin(_PITCH), math.cos(_PITCH))
_RIGHT = (1, 0, 0)
_UP = (0, math.cos(_PITCH), math.sin(_PITCH))
_FOCAL_LENGTH = 920
_CX, _CY = 366, 626


def _ray(u, v):
    return add(_FORWARD, add(mul(_RIGHT, (u - _CX) / _FOCAL_LENGTH),
                             mul(_UP, (_CY - v) / _FOCAL_LENGTH)))


def _project(point):
    offset = sub(point, _DRAWING_EYE)
    depth = dot(offset, _FORWARD)
    return (_CX + _FOCAL_LENGTH * dot(offset, _RIGHT) / depth,
            _CY - _FOCAL_LENGTH * dot(offset, _UP) / depth)


def _at(u, v, depth):
    return add(_DRAWING_EYE, mul(_ray(u, v), depth))


class _Plane:
    def __init__(self, point, normal):
        self.point = point
        self.normal = norm(normal)

    def on(self, u, v):
        ray = _ray(u, v)
        depth = dot(sub(self.point, _DRAWING_EYE), self.normal) / dot(ray, self.normal)
        return add(_DRAWING_EYE, mul(ray, depth))

    def lift(self, height):
        return _Plane(add(self.point, mul(self.normal, height)), self.normal)


def _leaning(u, v, depth, degrees):
    angle = degrees * math.pi / 180
    return _Plane(_at(u, v, depth), (0, math.sin(angle), -math.cos(angle)))


def _slab(kit, plane, points, thickness, paint, side=H["black"], res=10):
    top = [plane.on(*point) for point in points]
    bottom = [sub(point, mul(plane.normal, thickness)) for point in top]

    def top_paint(point):
        return paint(*_project(point)) if callable(paint) else paint

    def side_paint(_):
        return side

    kit.flat(top, top_paint, res=res, bleed=0.04)
    kit.flat(bottom, side_paint, res=4, bleed=0.04)
    for i, point in enumerate(top):
        j = (i + 1) % len(top)
        kit.quad(point, top[j], bottom[j], bottom[i], side_paint, res=6, bleed=0.03)


def _edge(kit, plane, points, width, color):
    edge = [plane.on(*point) for point in points]
    kit.tube([*edge, edge[0]], width, color)


def _line(kit, plane, a, b, width, height, color):
    kit.bar(plane.on(*a), plane.on(*b), width, height, color)


def _around(center, normal, radius, angle):
    ref = (0, 0, 1) if abs(normal[0]) > 0.9 else (1, 0, 0)
    x = norm(cross(ref, normal))
    y = cross(normal, x)
    return add(center, add(mul(x, math.cos(angle) * radius),
                           mul(y, math.sin(angle) * radius)))


def _disc(kit, center, axis, radius, height, color):
    # Four overlapping strips form the octagonal outline.
    normal = norm(axis)
    long = radius * 1.96
    short = long * math.tan(math.pi / 8)
    half = (long / 2, short / 2, height / 2)
    for i in range(4):
        x = sub(_around(center, normal, 1, i * math.pi / 4), center)
        offset = add(center, mul(normal, i * 0.002))
        kit.box(sub(offset, half), add(offset, half), color, (x, cross(normal, x), normal))


def _face(kit, center, axis, radius, paint):
    normal = norm(axis)
    points = [_around(center, normal, radius, i / 20 * math.pi * 2) for i in range(20)]
    kit.flat(points, lambda p: paint(length(sub(p, center)) / radius),
             res=math.ceil(8 / radius), thick=0.03, bleed=0.005)


def _world_radius(point, pixels):
    return dot(sub(point, _DRAWING_EYE), _FORWARD) * pixels / _FOCAL_LENGTH


def _button(kit, plane, u, v, pixels, height, color, paint, base=0):
    center = plane.on(u, v)
    normal = plane.normal
    radius = _world_radius(center, pixels)
    _disc(kit, add(center, mul(normal, base + height / 2)), normal, radius, height, color)
    if paint is not None:
        _face(kit, add(center, mul(normal, base + height + 0.03)), normal, radius * 0.85, paint)


def _block(kit, plane, top_left, top_right, bottom_left, low, high, color):
    origin = plane.on(*top_left)
    a = sub(plane.on(*top_right), origin)
    b = sub(plane.on(*bottom_left), origin)
    x = norm(a)
    y = cross(plane.normal, x)
    center = add(add(origin, mul(add(a, b), 0.5)), mul(plane.normal, (low + high) / 2))
    half = (length(a) / 2, length(b) / 2, (high - low) / 2)
    kit.box(sub(center, half), add(center, half), color, (x, y, plane.normal))


def _dash_shelf(kit, dash):
    shelf = dash.lift(-0.45)
    outline = [(96, 332), (600, 318), (664, 372), (806, 402),
               (820, 590), (626, 628), (102, 662), (66, 500)]
    _slab(kit, shelf, outline, 0.5, H["gloss"], H["black"], 4)
    _edge(kit, shelf, outline, 0.14, H["steel"])
    _slab(kit, dash.lift(-0.25), [(216, 346), (512, 344), (530, 430), (204, 432)],
          0.2, H["panel"], H["black"], 4)
    _slab(kit, dash.lift(-0.2), [(470, 500), (540, 500), (572, 588), (620, 590), (626, 614), (476, 622)],
          0.2, H["panel"], H["black"], 4)
    _button(kit, dash, 557, 547, 27, 0.3, H["black"],
            lambda r: H["black"] if r > 0.75 else H["chrome"] if r > 0.45 else H["panel"], -0.15)


def _left_panel(kit, dash):
    left = dash.lift(-0.1)
    _slab(kit, left, [(42, 468), (150, 456), (164, 642), (56, 656)], 0.3, H["panel"], H["black"], 6)
    _slab(kit, left.lift(0.03), [(56, 478), (140, 470), (146, 536), (62, 544)], 0.08, H["black"])
    for u, v in [(80, 508), (122, 504)]:
        _button(kit, left, u, v, 16, 0.18, H["chrome"], lambda r: H["chrome"] if r > 0.7 else H["white"])
    for u, v in [(84, 582), (130, 577)]:
        _button(kit, left, u, v, 17, 0.18, H["black"],
                lambda r: H["black"] if r > 0.7 else H["chrome"] if r > 0.4 else H["panel"])


def _gauges(u, v):
    if not (152 < u < 566 and 104 < v < 306):
        return H["gloss"]
    if v < 128:
        return H["blue"] if (u - 152) % 46 < 5 else tuple(c * 0.25 for c in H["chrome"])
    if v > 280:
        return H["chrome"] if (u - 152) % 70 < 4 else H["black"]
    for gx, gy in [(232, 204), (488, 204)]:
        dx, dy = u - gx, v - gy
        radius = math.hypot(dx, dy)
        angle = math.atan2(dy, dx)
        if 46 < radius < 56:
            if 0.6 < angle < 2.5:
                return H["panel"]
            return H["bright"] if angle < -2 or angle > 2.5 else H["led"]
        if radius < 17 and abs(dy) < 11 and abs(dx) < 15:
            return H["white"]
    if 306 < u < 416 and 140 < v < 270:
        return H["panel"] if (v - 140) % 26 < 17 else H["blue"]
    return (8, 22, 44)


def _display(kit):
    screen = _leaning(367, 210, 13.37, 21)
    bezel = [(128, 100), (142, 86), (578, 86), (592, 100),
             (579, 320), (566, 334), (162, 334), (149, 320)]
    _slab(kit, screen, bezel, 0.45, _gauges, H["black"], 14)
    _edge(kit, screen, bezel, 0.13, H["chrome"])


def _phone_holder(kit, dash):
    # The leftward turn exposes the holder's right side from the driver's eye.
    turn = math.pi / 6
    phone = _Plane(add(_DRAWING_EYE, mul(_FORWARD, 13)),
                   add(mul(_FORWARD, -math.cos(turn)), mul(_RIGHT, -math.sin(turn))))
    body = [(630, 150), (722, 160), (704, 336), (611, 322)]
    _slab(kit, phone, body, 0.55,
          lambda u, v: H["panel"] if 172 < v < 312 and 628 < u < 705 else H["black"], H["grip"], 8)
    _edge(kit, phone, body, 0.12, H["steel"])
    for a, b in [((640, 158), (668, 161)), ((686, 163), (712, 166)),
                 ((621, 316), (648, 320)), ((668, 323), (696, 327))]:
        _line(kit, phone, a, b, 0.3, 0.3, H["chrome"])
    kit.bar(phone.on(672, 322), dash.on(690, 372), 0.45, 0.45, H["black"])


def _jog_dial(kit, dash):
    panel = dash.lift(0.2)
    outline = [(682, 441), (786, 438), (793, 452), (779, 516),
               (765, 524), (708, 524), (694, 517), (681, 453)]
    _slab(kit, panel, outline, 0.45, H["black"], H["panel"])
    _edge(kit, panel, outline, 0.1, H["chrome"])
    for a, b in [((696, 500), (730, 502)), ((744, 502), (776, 499))]:
        _slab(kit, dash.lift(0.24), [a, b, (b[0] - 4, 517), (a[0] + 6, 519)], 0.05, H["panel"])
    foot = panel.on(737, 481)
    crown = dash.lift(1.5).on(737, 452)
    rise = sub(crown, foot)
    axis = norm(rise)
    height = length(rise)

    def along(t):
        return add(foot, mul(axis, height * t))

    radius = _world_radius(foot, 31)
    _disc(kit, along(0.12), axis, radius, height * 0.24, H["steel"])
    _disc(kit, along(0.55), axis, radius * 0.84, height * 0.66, H["chrome"])
    for i in range(16):
        angle = i / 16 * math.pi * 2
        kit.bar(_around(along(0.34), axis, radius * 0.83, angle),
                _around(along(0.86), axis, radius * 0.83, angle), 0.07, 0.07, H["black"])
    _disc(kit, along(0.93), axis, radius * 0.74, height * 0.1, H["black"])
    _face(kit, along(1), axis, radius * 0.68, lambda r: H["chrome"] if r > 0.72 else H["panel"])


def _switch_panel(kit):
    switches = _Plane(_at(930, 465, 12.34), (-0.5, 0.8, -0.35))
    outline = [(838, 332), (906, 351), (1017, 524), (1000, 540), (902, 631), (866, 632)]
    _slab(kit, switches, outline, 0.35, H["gloss"], H["black"], 6)
    _edge(kit, switches, outline, 0.13, H["led"])
    # Move the six buttons left of their traced positions to clear the blue edge.
    for u, v in [(901, 437), (938, 412), (944, 454), (952, 492), (912, 517), (905, 476)]:
        _button(kit, switches, u - 22, v, 13, 0.2, H["chrome"],
                lambda r: H["chrome"] if r > 0.72 else H["white"] if r > 0.3 else H["led"])


def _throttle(kit):
    first = len(kit.cubes)
    grip = _Plane(_at(990, 826, 7.9), (-0.198, 0.949, -0.247))
    bar = grip.lift(-0.5)
    grips = [
        ([(851, 820), (977, 791), (866, 883)], [(833, 832), (854, 827), (846, 880)],
         [((834, 840), (980, 806)), ((846, 871), (988, 840))]),
        ([(991, 789), (1127, 758), (1006, 854)], [(1124, 759), (1145, 754), (1137, 807)],
         [((993, 803), (1137, 770)), ((1002, 838), (1146, 806))]),
    ]

    def top(point):
        # Offset the intersection along the normal to keep the ridges over the bar.
        return add(bar.on(*point), mul(grip.normal, 0.51))

    for body, tip, ridges in grips:
        _block(kit, bar, *body, 0, 0.5, H["rim"])
        _block(kit, bar, *tip, 0.07, 0.43, H["rim"])
        for a, b in ridges:
            kit.bar(top(a), top(b), 0.035, 0.035, H["steel"])

    traced = [sub(grip.on(u, v), mul(grip.normal, 0.52)) for u, v in [(897, 868), (1100, 823)]]
    x_axis = (1, 0, 0)
    middle = mul(add(*traced), 0.5)
    # Rotate the traced grips about their midpoint to match the level pivot axle.
    slant = norm(sub(traced[1], traced[0]))
    turn = cross(slant, x_axis)
    turn_axis = norm(turn)
    cosine, sine = dot(slant, x_axis), length(turn)

    def level(vector):
        return add(add(mul(vector, cosine), mul(cross(turn_axis, vector), sine)),
                   mul(turn_axis, dot(turn_axis, vector) * (1 - cosine)))

    def swing(point):
        return add(middle, level(sub(point, middle)))

    ends = []
    for i in range(first, len(kit.cubes)):
        cube = kit.cubes[i]
        cube = cube._replace(center=swing(cube.center), basis=tuple(map(level, cube.basis)))
        kit.cubes[i] = cube
        half = sum(abs(axis[0]) * size for axis, size in zip(cube.basis, cube.size)) / 2
        ends.extend((cube.center[0] - half, cube.center[0] + half))
    # Center the arm points cast on the higher plane under the full span of the grips.
    offset = ((min(ends) + max(ends)) / 2 - middle[0], 0, 0)
    axle = add(middle, offset)
    tops = [add(swing(point), offset) for point in traced]
    y_axis = (0, math.cos(math.pi / 6), -0.5)
    z_axis = cross(x_axis, y_axis)
    center = sub(axle, mul(y_axis, 2.1))

    def local(x, y, z):
        return add(center, add(mul(x_axis, x), add(mul(y_axis, y), mul(z_axis, z))))

    spread = (tops[1][0] - tops[0][0]) / 2
    for side, arm_top in zip((-1, 1), tops):
        # Both pivots sit at the same y and z, directly in line with their grip in x.
        pivot = (arm_top[0], center[1], center[2])
        run = sub(arm_top, pivot)
        up = norm(run)
        flat = norm(sub(x_axis, mul(up, dot(x_axis, up))))
        deep = cross(flat, up)
        mid = mul(add(pivot, arm_top), 0.5)
        half = (0.17, length(run) / 2, 0.3)
        kit.box(sub(mid, half), add(mid, half), H["grip"], (flat, up, deep))
        _disc(kit, pivot, flat, 0.31, 0.34, H["grip"])
        _disc(kit, arm_top, flat, 0.31, 0.34, H["grip"])
        out = mul(flat, side * 0.19)
        kit.bar(add(pivot, out), add(arm_top, out), 0.06, 0.06, H["steel"])
        _disc(kit, local(side * (spread - 0.12), 0, 0), x_axis, 0.42, 0.36, H["gloss"])
        _disc(kit, local(side * (spread + 0.1), 0, 0), x_axis, 0.2, 0.08, H["chrome"])

    # Profile pairs are (z, y), from the aft foot over the axle to the front foot.
    profile = [(-0.7, -0.75), (-1.02, -0.3), (-0.98, 0.22), (-0.7, 0.72), (-0.28, 1.02),
               (0.25, 1.08), (0.7, 0.86), (0.98, 0.4), (1.02, -0.15), (0.8, -0.65)]
    half_width = 0.62
    near = [local(-half_width, y, z) for z, y in profile]
    far = [local(half_width, y, z) for z, y in profile]
    for face in (near, far):
        kit.flat(face, lambda _: H["steel"], res=16, bleed=0.03)
    skin = [H["steel"], H["chrome"], H["chrome"], H["chrome"], H["chrome"],
            H["gloss"], H["gloss"], H["steel"], H["black"], H["black"]]
    for i, point in enumerate(near):
        j = (i + 1) % len(near)

        def paint(point, index=i):
            offset = sub(point, center)
            x, z = abs(dot(offset, x_axis)), dot(offset, z_axis)
            if index < 5 and x < 0.38 and -0.98 + x * 0.8 < z < -0.3:
                return H["gloss"]
            if 5 <= index < 7 and x > half_width - 0.14:
                return H["chrome"]
            return skin[index]

        kit.quad(point, near[j], far[j], far[i], paint, res=14, bleed=0.03)

    bx, by, bz = center[0], center[1] - 0.7, center[2] + 0.1

    def oval(hx, hz, y):
        outline = [(-0.55, -1), (0.55, -1), (1, -0.65), (1, 0.65),
                   (0.55, 1), (-0.55, 1), (-1, 0.65), (-1, -0.65)]
        return [(bx + x * hx, y, bz + z * hz) for x, z in outline]

    kit.flat(oval(1.4, 2, by), lambda _: H["black"], res=8, thick=0.15, bleed=0.03)
    for hx, hz, width, color in [(1.4, 2, 0.16, H["chrome"]), (1.05, 1.55, 0.1, H["steel"])]:
        points = oval(hx, hz, by + 0.1)
        kit.tube([*points, points[0]], width, color)

    # Shrink the traced assembly about the midpoint between the axle and the base.
    scale = 0.75
    anchor = mul(add(axle, (bx, by, bz)), 0.5)

    def shrink(point):
        return add(anchor, mul(sub(point, anchor), scale))

    for i in range(first, len(kit.cubes)):
        cube = kit.cubes[i]
        kit.cubes[i] = cube._replace(center=shrink(cube.center), size=mul(cube.size, scale))

    # The mount spans from the coaming to the base at its scaled position.
    mount_low = shrink((bx - 1.3, by - 0.15, bz - 1.8))
    mount_high = shrink((bx, by - 0.15, bz + 1.8))
    kit.box((mount_low[0], 17.2, mount_low[2]), (18.2, mount_high[1], mount_high[2]), H["gloss"])
    _coaming(kit, grip.lift(-3.45))


def _coaming(kit, housing):
    _slab(kit, housing.lift(-0.75),
          [(872, 640), (1022, 616), (1086, 700), (1196, 1120), (1100, 1180), (960, 1020), (880, 760)],
          0.2, H["gloss"], H["panel"], 2)
    _slab(kit, housing.lift(-0.65), [(1068, 668), (1096, 712), (1204, 1112), (1156, 1130)],
          0.1, H["wall"], H["panel"], 2)
    key = housing.lift(0.15)
    _slab(kit, key, [(1030, 1070), (1100, 1058), (1124, 1150), (1052, 1164)],
          0.15, H["chrome"], H["steel"])
    _button(kit, key, 1068, 1088, 17, 0.2, H["black"],
            lambda r: H["black"] if r > 0.5 else H["chrome"], 0.05)
    _button(kit, key, 1082, 1132, 13, 0.3, H["red"], None, 0.05)


def _wheel(kit):
    center = (367, 533)
    depth = 10.3
    wheel = _leaning(*center, depth, 25)

    def polar(radius, angle):
        return (center[0] + radius * math.cos(angle), center[1] - radius * math.sin(angle))

    def px(pixels):
        return depth * pixels / _FOCAL_LENGTH

    rim = [wheel.on(*polar(238, i / 32 * math.pi * 2)) for i in range(33)]
    for a, b in zip(rim, rim[1:]):
        kit.bar(a, b, px(44), px(46), H["rim"])
    for start, end in [(0.2, 0.8), (1.17, 1.4), (1.6, 1.83)]:
        a, b = math.pi * start, math.pi * end
        points = [wheel.on(*polar(208, a + (b - a) * i / 8)) for i in range(9)]
        kit.tube(points, px(15), H["grip"])
    behind = wheel.lift(-0.12)
    for mirror_u in (False, True):
        def pt(u, v):
            return (2 * center[0] - u if mirror_u else u, v)

        _slab(kit, behind.lift(-0.1), [pt(285, 492), pt(160, 418), pt(142, 450), pt(272, 530)],
              0.08, H["panel"], H["black"], 4)
        _line(kit, wheel, pt(288, 482), pt(150, 402), px(24), px(22), H["grip"])
        _line(kit, wheel, pt(274, 532), pt(130, 449), px(24), px(22), H["grip"])
        paddle = [pt(222, 390), pt(246, 352), pt(262, 351), pt(268, 366), pt(263, 392), pt(240, 386)]
        _slab(kit, wheel.lift(-0.45), paddle, 0.2, H["chrome"], H["black"], 6)
    _slab(kit, behind.lift(-0.1), [(330, 625), (404, 625), (404, 752), (330, 752)],
          0.08, H["panel"], H["black"], 4)
    for u in (331, 405):
        _line(kit, wheel, (u, 622), (u, 756), px(25), px(22), H["grip"])

    def hub_paint(u, v):
        radius = math.hypot(u - center[0], v - center[1])
        for limit, color in [(92, H["black"]), (83, H["chrome"]), (62, H["black"]), (56, H["chrome"])]:
            if radius > limit:
                return color
        return H["white"]

    circle = [polar(103, i / 32 * math.pi * 2) for i in range(32)]
    _slab(kit, wheel.lift(0.28), circle, 0.65, hub_paint, H["black"], 40)
    hub = wheel.on(*center)

    def back(distance):
        return sub(hub, mul(wheel.normal, distance))

    kit.bar(back(0.3), back(3.2), 0.85, 0.85, H["black"])
    # Ribbed boot on the column. Step by repeated addition, as the prototype
    # does, so the disc positions match it exactly.
    distance = 1.0
    while distance < 2.4:
        _disc(kit, back(distance), wheel.normal, 0.82, 0.13, H["grip"])
        distance += 0.24
    _disc(kit, back(2.6), wheel.normal, 0.94, 0.3, H["black"])
    kit.bar(wheel.lift(-0.9).on(300, 600), wheel.lift(-1.1).on(282, 668), 0.35, 0.25, H["steel"])


def build(kit):
    kit.group("console")
    # Keep the passenger console below the deck so it does not thicken the windshield frame.
    kit.box((-18, FLOOR, 11), (-5, 24.5, 23), C["gloss"])
    kit.box((4.8, FLOOR, 15.8), (18, 24.2, 23), C["gloss"])
    kit.box((4.8, FLOOR, 12.8), (18, 20.4, 15.8), C["gloss"])

    kit.group("helm")
    dash = _Plane(_at(737, 456, 12.98), (0, 0.853, -0.522))
    _dash_shelf(kit, dash)
    _left_panel(kit, dash)
    _display(kit)
    _phone_holder(kit, dash)
    _jog_dial(kit, dash)
    _switch_panel(kit)
    _throttle(kit)
    _wheel(kit)
