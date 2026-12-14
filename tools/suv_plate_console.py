import suv_plate_dims as D
from plate_marks import Face, Label, Line, Mark, Rect, Ring, painter
from suv_plate_interior_kit import BLACK, EDGE, HIDE, PIPING, RED, RUBBER, SHADOW, STEEL, TRIM, Part

ALLOCATION = 16
ASSEMBLIES = {"interior_console": 1}
WHITE = (250, 250, 244)
STITCH = (242, 68, 44)
# The driver faces -Z. Project both tunnel panels onto the same plan for continuous trim.
PLAN = Face((0, 0, 0), (1, 0, 0), (0, 0, -1))


def top(kit, key, points, ink, *, res=10):
    kit.flat(points, ink, margin=0, axis=PLAN.u, region="interior.console." + key,
             res=res, samples=3)


def tunnel(kit, k):
    left, right = D.TUNNEL_EDGES
    profile = D.TUNNEL_PROFILE
    k.shell("tunnel", left, right, profile, [BLACK, None, None, BLACK, None], RUBBER)
    marks = [
        Mark(Rect(-2.22, 3.1, 2.22, 13, 0.42), EDGE),
        Mark(Rect(-2.09, 3.2, 2.09, 12.87, 0.36), BLACK),
        Mark(Rect(-1.99, 3.3, 1.99, 12.75, 0.32), TRIM),
        Mark(Rect(-2, 6.52, 1.42, 11.15, 0.46), BLACK),
        Mark(Ring(-1.42, 7.35, 0.34, 0.57), EDGE),
        Mark(Ring(-1.42, 7.35, 0.46, 0.55), STEEL),
        Mark(Rect(1.39, 7.9, 2.23, 11.6, 0.22), STEEL),
        Mark(Rect(1.48, 8, 2.14, 11.5, 0.15), BLACK),
        Mark(Rect(1.52, 10.65, 2.1, 11.42, 0.1), RED),
    ]
    for i, letter in enumerate("PRND"):
        if letter == "N":
            marks.extend([
                Mark(Line((1.62, 9.06), (1.62, 9.56), 0.11), WHITE),
                Mark(Line((1.62, 9.56), (1.98, 9.06), 0.11), WHITE),
                Mark(Line((1.98, 9.06), (1.98, 9.56), 0.11), WHITE),
            ])
            continue
        marks.append(Mark(Label(letter, 1.8, 11.065 - i * 0.875, 0.5), WHITE))
    for x in (-1.12, 0.63):
        marks.extend([
            Mark(Ring(x, 4.75, 0, 0.86), BLACK),
            Mark(Ring(x, 4.75, 0.64, 0.82), STEEL),
            Mark(Ring(x, 4.75, 0.51, 0.65, 20, 150), SHADOW),
            Mark(Ring(x, 4.75, 0.32, 0.48, 215, 110), EDGE),
        ])
    # Handbrake pivot, narrow neck, leather grip and release button.
    marks.extend([
        Mark(Ring(1.82, 3.65, 0, 0.39), BLACK),
        Mark(Ring(1.82, 3.65, 0, 0.16), EDGE),
        Mark(Rect(1.67, 3.86, 1.97, 5.18), EDGE),
        Mark(Rect(1.62, 7.21, 2.02, 7.72, 0.1), STEEL),
        Mark(Rect(1.5, 4.88, 2.14, 7.37, 0.19), BLACK),
        Mark(Line((1.65, 5.08), (1.65, 7.00), 0.14), EDGE),
        Mark(Rect(1.54, 7.05, 2.1, 7.25), STEEL),
    ])
    ink = painter(PLAN, TRIM, marks)
    for i in (1, 2):
        (z, y), (end, height) = profile[i:i+2]
        top(kit, f"tunnel{i}", [(left, y, z), (right, y, z),
                               (right, height, end), (left, height, end)], ink)


def lid(kit, k):
    left, right = D.LID_EDGES
    front, back = D.LID_Z
    k.solid(SHADOW).box((left, D.TUNNEL_PROFILE[2][1], front),
                        (right, D.LID_TOP - 0.08, back), SHADOW)
    face = PLAN._replace(origin=(0, D.LID_TOP - 0.06, 0))
    marks = [Mark(Rect(-2.31, -1.9, 2.31, 2.9, 0.36), HIDE),
             Mark(Rect(-1.91, -1.9, 1.91, 2.9, 0.22), SHADOW)]
    for x in (-2.08, 2.08):
        for i in range(10):
            v = i * 0.47 - 1.72
            marks.append(Mark(Line((x, v), (x, v + 0.25), 0.16), STITCH))
    top(kit, "lid", face.quad(left, -back, right, -front), painter(face, RUBBER, marks))


def lever(kit, name, stem, knob, radius, marks, *, res):
    kit.region(f"interior.console.{name}.stem").bar(*stem, STEEL)
    kit.region(f"interior.console.{name}.grip").box(*knob, RUBBER)
    (x, _, z), (right, y, back) = knob
    face = PLAN._replace(origin=((x + right) / 2, y + 0.03, (z + back) / 2))
    rim = [Mark(Ring(0, 0, 0, radius), STEEL), Mark(Ring(0, 0, 0, radius - 0.06), BLACK)]
    top(kit, name, face.quad(-radius, -radius, radius, radius),
        painter(face, None, rim + marks), res=res)


def shift_boot(kit, k):
    k.solid(RUBBER).box((-0.65, 17.85, -10.85), (1.29, 18.9, -8.45), RUBBER)
    face = PLAN._replace(origin=(0.32, 18.93, -9.65))
    marks = [
        Mark(Rect(-0.94, -1.16, 0.94, 1.16, 0.28), BLACK),
        Mark(Rect(-0.82, -1.02, 0.82, 1.02, 0.29), SHADOW),
        Mark(Rect(-0.72, -0.93, 0.72, 0.93, 0.25), HIDE),
    ]
    for x in (-1, 1):
        marks.extend([
            Mark(Line((x * 0.60, 0.76), (x * 0.17, 0.13), 0.25), RUBBER),
            Mark(Line((x * 0.44, 0.76), (x * 0.09, 0.22), 0.15), PIPING),
            Mark(Line((x * 0.68, 0.04), (x * 0.20, -0.06), 0.18), RUBBER),
            Mark(Line((x * 0.65, -0.12), (x * 0.24, -0.17), 0.13), EDGE),
            Mark(Line((x * 0.60, -0.83), (x * 0.18, -0.25), 0.26), RUBBER),
            Mark(Line((x * 0.43, -0.83), (x * 0.10, -0.34), 0.16), PIPING),
        ])
        for i in range(3):
            u, v = 0.29 + i * 0.14, -0.39 - i * 0.19
            marks.append(Mark(Line((x * u, v), (x * (u + 0.06), v - 0.08), 0.12), STITCH))
    marks.extend([
        Mark(Ring(0, -0.05, 0, 0.54), BLACK),
        Mark(Ring(0, -0.05, 0.37, 0.50), EDGE),
        Mark(Ring(0, -0.05, 0.38, 0.52, 20, 150), PIPING),
    ])
    top(kit, "boot", face.quad(-0.97, -1.2, 0.97, 1.2), painter(face, RUBBER, marks))


def build(kit) -> None:
    k = Part(kit, "console")
    tunnel(kit, k)
    lid(kit, k)
    shift_boot(kit, k)

    pattern = [
        Mark(Line((0, -0.145), (0, 0.075), 0.11), WHITE),
        Mark(Line((-0.155, 0.34), (0.155, 0.34), 0.085), WHITE),
        Mark(Line((0, 0.245), (0, 0.435), 0.085), WHITE),
        Mark(Line((-0.135, -0.325), (0.135, -0.325), 0.085), WHITE),
    ]
    lever(kit, "shift", D.SHIFTER, D.SHIFT_KNOB, D.SHIFT_CAP_RADIUS, pattern, res=29)
    # The 64-texel tile gives each 0.05 px font pixel a clean 4-by-4 block.
    lever(kit, "transfer", D.TRANSFER, D.TRANSFER_KNOB, D.TRANSFER_CAP_RADIUS, [
        Mark(Line((-0.11, 0.215), (-0.11, 0), 0.07), WHITE),
        Mark(Line((-0.11, 0), (0.11, 0), 0.07), WHITE),
        Mark(Line((0.11, 0), (0.11, -0.215), 0.07), WHITE),
        Mark(Label("H", 0.125, 0.175, 0.25), WHITE),
        Mark(Label("L", -0.125, -0.175, 0.25), WHITE),
    ], res=80)
