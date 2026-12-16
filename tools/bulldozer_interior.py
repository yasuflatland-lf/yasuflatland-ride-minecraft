"""Cab interior, seat and display console."""

import math

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
bar = kit.bar
both = kit.both
box = kit.box
corner_bar = kit.corner_bar
disc = kit.disc
trapezoid = kit.trapezoid
BELT_LINE = layout.BELT_LINE
B_PILLAR = layout.B_PILLAR
CAB_FLOOR = layout.CAB_FLOOR
CAB_FRONT = layout.CAB_FRONT
CAB_HALF = layout.CAB_HALF
CAB_REAR = layout.CAB_REAR
CAB_ROOF = layout.CAB_ROOF
CENTER_GAP = layout.CENTER_GAP
CHAMFER_X = layout.CHAMFER_X
CHAMFER_Z = layout.CHAMFER_Z
CONSOLE_TOP = layout.CONSOLE_TOP
DOOR_FRONT = CHAMFER_Z  # the door wraps round the corner: the angled pane is part of it
DOOR_REAR = layout.DOOR_REAR
REAR_WIN_Z = layout.REAR_WIN_Z
WIN_TOP = layout.WIN_TOP
floor_half = layout.floor_half

ALLOCATION: int = 303

CONSOLE_BOTTOM = CAB_FLOOR + 0.2  # the console's foot, just above the floor
# Display console between the center posts, after the owner's photo: below the center window it
# widens toward the floor and leans out toward the driver, so it reads as a trapezoid from the seat.
# The small upper display and the larger lower one sit on its slanted face; the lower part is a
# perforated panel with a key row.
# Seen from the side the console is a ">": the upper face carrying the displays slopes out from the
# glass toward the driver, it stands out furthest at the black band, and the lower part falls back
# toward the floor (the owner's side photo).
CONSOLE_NOSE, CONSOLE_FACE = 31.0, (CAB_FRONT + 1.0, CAB_FRONT + 4.6, CAB_FRONT + 2.4)  # z at top, nose, floor


def console_face(y):
    top, nose, floor = CONSOLE_FACE
    if y >= CONSOLE_NOSE:
        return nose + (top - nose) * (y - CONSOLE_NOSE) / (CONSOLE_TOP - CONSOLE_NOSE)
    return nose + (floor - nose) * (CONSOLE_NOSE - y) / (CONSOLE_NOSE - CONSOLE_BOTTOM)


def console_half(y):
    t = (CONSOLE_TOP - y) / (CONSOLE_TOP - CONSOLE_BOTTOM)
    return CENTER_GAP + 0.2 + 0.9 * t  # kept inside the angled panes at the floor


def on_face(y0, y1, half, thick, color, lift):
    """A plate lying on the console's slanted face from y0 to y1, raised lift off it."""
    p, q = (console_face(y0), y0), (console_face(y1), y1)
    return bar(p, q, -half, half, thick, color, offset=-(lift + thick / 2))


SCREEN_SPAN = (31.6, 33.6, 2.2)  # bottom y, top y, half-width; the cab monitor covers it too


def build() -> AreaCubes:
    seat = []
    inside = []
    IN_X = CAB_HALF - 1.0
    HEADLINER = WIN_TOP - 0.3
    inside += trapezoid(CHAMFER_X, IN_X, CAB_FRONT + 1.0, CHAMFER_Z + 0.6, CAB_REAR - 1.0, HEADLINER, CAB_ROOF, "headliner")
    inside.append(box(-3.0, HEADLINER - 0.4, 20.0, 3.0, HEADLINER, 26.0, "headliner"))  # center console bulge
    # The molded headliner steps down into a header over the windshield and soffits along both sides,
    # after the owner's cab photo.
    # The header over the windshield follows the trapezoid, so it stays inside the angled panes.
    for z0, z1, depth in ((CAB_FRONT + 1.0, CAB_FRONT + 1.6, 1.0), (CAB_FRONT + 1.6, CAB_FRONT + 2.2, 1.0),
                          (CAB_FRONT + 2.2, CAB_FRONT + 3.0, 0.5)):
        w = floor_half(z0) - 0.4
        inside.append(box(-w, HEADLINER - depth, z0, w, HEADLINER, z1, "headliner"))
    # Thick side soffits stepping down to the side windows, lowest at the front corners, with a dark
    # seam where they meet the raised center panel
    inside += both([box(IN_X - 1.8, HEADLINER - 1.5, CHAMFER_Z, IN_X, HEADLINER, CAB_REAR - 1.0, "headliner"),
                    box(IN_X - 2.8, HEADLINER - 0.9, CHAMFER_Z, IN_X - 1.8, HEADLINER, CAB_REAR - 1.0, "headliner"),
                    box(IN_X - 3.6, HEADLINER - 0.4, CHAMFER_Z, IN_X - 2.8, HEADLINER, CAB_REAR - 1.0, "headliner"),
                    box(IN_X - 3.65, HEADLINER - 0.45, CHAMFER_Z + 1.0, IN_X - 3.55, HEADLINER - 0.35, CAB_REAR - 3.0, "interior_dark"),
                    box(IN_X - 2.4, HEADLINER - 2.2, CHAMFER_Z, IN_X, HEADLINER - 1.5, CHAMFER_Z + 4.0, "headliner"),
                    box(IN_X - 1.6, HEADLINER - 2.7, CHAMFER_Z, IN_X, HEADLINER - 2.2, CHAMFER_Z + 2.6, "headliner")])
    # The back of the cab, after the owner's photo looking back from the seat: the headliner drops into
    # a thick molded header over the rear window with an air vent at its left end; a tall gray cover
    # over the electrical panel hangs in the right rear corner, with a latch knob and a coat hook
    # beside it; a bolted black bracket and a cable run on the left rear pillar.
    REAR_IN = CAB_REAR - 1.0
    inside.append(box(-IN_X, HEADLINER - 1.2, REAR_IN - 2.4, IN_X, HEADLINER, REAR_IN, "headliner"))
    inside.append(box(-IN_X, HEADLINER - 1.9, REAR_IN - 1.2, IN_X, HEADLINER - 1.2, REAR_IN, "headliner"))
    inside.append(box(-IN_X + 0.4, HEADLINER - 1.8, REAR_IN - 1.25, -IN_X + 3.4, HEADLINER - 1.4, REAR_IN - 1.2, "black"))
    PANEL = (IN_X - 4.4, IN_X - 0.3, 33.6, HEADLINER - 1.9, REAR_IN - 2.4, REAR_IN - 0.2)
    px0, px1, py0, py1, pz0, pz1 = PANEL
    inside.append(box(px0, py0, pz0 + 0.4, px1, py1, pz1, "interior"))
    inside.append(box(px0 + 0.3, py0 + 0.4, pz0, px1 - 0.3, py1 - 0.5, pz0 + 0.4, "interior"))
    inside.append(box(px0 + 0.6, py0 + 0.8, pz0 - 0.05, px1 - 0.6, py1 - 1.8, pz0, "interior_dark"))  # door seam
    inside.append(box(px0 + 0.7, py0 + 0.9, pz0 - 0.06, px1 - 0.7, py1 - 1.9, pz0 - 0.04, "interior"))
    inside += disc("z", px1 - 1.4, py1 - 1.0, pz0 - 0.2, 0.45, 0.2, "black", STEPS_8)  # latch knob
    inside.append(box(px1 - 2.2, py0 + 4.6, pz0 - 0.07, px1 - 1.6, py0 + 5.2, pz0 - 0.05, "liner"))  # label
    inside += [box(px0 - 0.9, 40.6, pz0 + 0.6, px0 - 0.6, 42.0, pz0 + 1.0, "black"),  # coat hook
               box(px0 - 0.9, 40.6, pz0 + 0.0, px0 - 0.6, 40.9, pz0 + 1.0, "black"),
               box(px0 - 0.9, 40.6, pz0 + 0.0, px0 - 0.6, 41.2, pz0 + 0.3, "black")]
    inside.append(box(IN_X - 0.5, 26.0, REAR_IN - 0.9, IN_X - 0.2, py0, REAR_IN - 0.5, "black"))  # cable run
    inside.append(box(-IN_X, 28.6, REAR_IN - 0.4, -IN_X + 1.2, 40.0, REAR_IN, "black"))  # bracket
    for by in (29.4, 32.6, 36.0, 39.2):
        inside.append(box(-IN_X + 0.4, by, REAR_IN - 0.5, -IN_X + 0.8, by + 0.4, REAR_IN - 0.4, "steel"))
    for k in range(3):
        cx = -IN_X + 0.3 + k * 0.3
        inside.append(box(cx, 25.4, REAR_IN - 0.7, cx + 0.2, 28.6, REAR_IN - 0.5, "black"))
    # Lower trim panels under the rear side windows and the rear window
    inside += both([box(IN_X - 0.4, CAB_FLOOR, 18.4, IN_X, BELT_LINE - 0.6, REAR_WIN_Z[1], "interior")])
    inside.append(box(-IN_X, CAB_FLOOR, CAB_REAR - 1.4, IN_X, BELT_LINE, CAB_REAR - 1.0, "interior"))
    # Seat: air-suspension base, cushion, tall backrest with headrest
    SEAT_FRONT, SEAT_BACK = 19.0, 25.2
    # Air suspension under the seat: a stack of black bellows rings, and a red fire extinguisher
    # strapped ahead of it
    for k in range(4):
        inset = 0.0 if k % 2 == 0 else 0.4
        inside.append(box(-2.6 + inset, CAB_FLOOR + 0.2 + k * 0.85, SEAT_FRONT + 1.0 + inset, 2.6 - inset,
                          CAB_FLOOR + 1.05 + k * 0.85, SEAT_BACK - inset, "black" if k % 2 == 0 else "frame"))
    inside += disc("x", -1.6, 26.4, SEAT_FRONT + 0.2, 0.7, 3.0, "red", STEPS_8)
    inside.append(box(-0.4, 26.9, SEAT_FRONT - 0.2, 0.4, 27.6, SEAT_FRONT + 0.6, "black"))
    inside.append(box(-3.2, 27.6, SEAT_FRONT + 0.6, 3.2, 28.6, SEAT_BACK + 0.2, "black"))
    # Seat, after the owner's photos: a fabric cushion with a black front roll and raised sides, a black
    # backrest shell with a fabric insert and shoulder bolsters, a separate padded headrest on two
    # posts, and a yellow fore-and-aft adjuster loop with its latch plate under the cushion front.
    seat.append(box(-4.4, 28.6, SEAT_FRONT, 4.4, 29.8, SEAT_BACK, "seat"))
    seat.append(box(-3.6, 29.8, SEAT_FRONT + 0.9, 3.6, 30.6, SEAT_BACK - 0.2, "seat_fabric"))
    seat.append(box(-3.6, 29.8, SEAT_FRONT, 3.6, 30.4, SEAT_FRONT + 0.9, "seat"))  # front roll
    seat += both([box(3.6, 29.8, SEAT_FRONT, 4.4, 31.0, SEAT_BACK, "seat_fabric")])  # raised sides
    seat.append(box(-3.6, 30.6, SEAT_FRONT + 3.2, 3.6, 30.65, SEAT_FRONT + 3.4, "seat"))  # stitch line
    back_pivot = [0, 30.4, SEAT_BACK]
    RECLINE = [-8, 0, 0]
    seat.append(box(-4.4, 30.4, SEAT_BACK, 4.4, 39.6, SEAT_BACK + 1.6, "seat", RECLINE, back_pivot))  # shell
    seat.append(box(-3.2, 31.0, SEAT_BACK - 0.4, 3.2, 39.0, SEAT_BACK, "seat_fabric", RECLINE, back_pivot))
    seat.append(box(-3.2, 35.0, SEAT_BACK - 0.45, 3.2, 35.15, SEAT_BACK - 0.4, "seat", RECLINE, back_pivot))
    seat += both([box(3.2, 31.0, SEAT_BACK - 0.9, 4.4, 37.6, SEAT_BACK, "seat", RECLINE, back_pivot),  # side bolsters
                  box(3.6, 37.6, SEAT_BACK - 0.5, 4.4, 39.6, SEAT_BACK, "seat", RECLINE, back_pivot),
                  box(1.4, 39.6, SEAT_BACK + 0.5, 1.8, 40.4, SEAT_BACK + 0.9, "steel", RECLINE, back_pivot)])  # posts
    seat.append(box(-2.8, 40.4, SEAT_BACK - 0.1, 2.8, 42.6, SEAT_BACK + 1.3, "seat_fabric", RECLINE, back_pivot))  # headrest
    seat.append(box(-2.4, 42.6, SEAT_BACK + 0.1, 2.4, 42.9, SEAT_BACK + 1.1, "seat_fabric", RECLINE, back_pivot))
    seat += both([box(2.8, 40.6, SEAT_BACK + 0.1, 3.0, 42.4, SEAT_BACK + 1.3, "seat", RECLINE, back_pivot)])
    # Orange seat belt halves coming out at the foot of the backrest, the buckle with its red release on
    # the right, after the owner's close-up of the seat
    seat += both([box(4.0, 30.6, SEAT_BACK - 1.4, 4.5, 33.4, SEAT_BACK - 0.9, "belt")])
    seat.append(box(4.5, 30.4, SEAT_BACK - 2.0, 5.3, 32.0, SEAT_BACK - 0.8, "black"))
    seat.append(box(4.6, 31.4, SEAT_BACK - 2.1, 5.2, 31.9, SEAT_BACK - 1.9, "red"))
    # Adjuster loop: two arms out of the base and a cross bar ahead of the cushion, with a latch plate
    seat += both([box(2.2, 27.4, SEAT_FRONT - 1.0, 2.6, 27.8, SEAT_FRONT + 1.6, "button")])
    seat.append(box(-2.6, 27.4, SEAT_FRONT - 1.4, 2.6, 27.8, SEAT_FRONT - 1.0, "button"))
    seat.append(box(-0.9, 27.6, SEAT_FRONT - 0.2, 0.9, 28.6, SEAT_FRONT + 0.1, "button"))
    seat.append(box(-0.5, 27.9, SEAT_FRONT - 0.25, 0.5, 28.3, SEAT_FRONT - 0.2, "black"))
    # Armrests with a joystick at the front of each: steering on the left, blade on the right
    # The two controllers, after the owner's photos: a gray console pod on each armrest, the console's own color, a stepped
    # rubber boot, a black grip leaning forward, and a red lever on the inner side. The left (steering)
    # grip has a yellow thumb wheel; the right (blade) grip a yellow button cap.

    def controller(cx, left):
        inward = 1 if cx < 0 else -1
        cz = SEAT_FRONT + 0.6
        # The gray pod carries the stick; behind it a black padded armrest with rounded edges sits a
        # little higher, level with the seat's side bolsters, as in the owner's photos.
        pad_front = SEAT_FRONT + 2.0
        out = [box(cx - 1.4, 33.0, SEAT_FRONT - 1.4, cx + 1.4, 34.4, pad_front, "interior"),
               box(cx - 1.2, 34.4, SEAT_FRONT - 1.2, cx + 1.2, 34.6, pad_front, "interior"),
               box(cx - 1.2, 33.0, pad_front, cx + 1.2, 34.2, SEAT_BACK - 0.6, "interior"),
               box(cx - 1.3, 34.2, pad_front, cx + 1.3, 35.2, SEAT_BACK, "seat"),
               box(cx - 1.1, 35.2, pad_front + 0.2, cx + 1.1, 35.5, SEAT_BACK - 0.2, "seat"),
               box(cx - 1.3, 34.2, pad_front - 0.2, cx + 1.3, 35.0, pad_front, "seat"),
               box(cx - 1.0, 35.5, pad_front + 0.4, cx + 1.0, 35.52, SEAT_BACK - 0.4, "seat_fabric")]
        for i, half in enumerate((1.0, 0.85, 0.7, 0.55)):
            out.append(box(cx - half, 34.6 + i * 0.35, cz - half, cx + half, 34.95 + i * 0.35, cz + half,
                           "black" if i % 2 == 0 else "frame"))
        pivot = [cx, 36.0, cz]
        # The grip leans 30 degrees back and 30 degrees in toward the driver, slim and short (the owner's request).
        # A positive z turn written here tips the top toward -x in this frame, so each side turns its
        # grip toward the seat.
        turn = [30, 0, 30 if cx > 0 else -30]
        out.append(box(cx - 0.22, 36.0, cz - 0.25, cx + 0.22, 37.0, cz + 0.25, "black", turn, pivot))
        out.append(box(cx - 0.28, 37.0, cz - 0.35, cx + 0.28, 37.3, cz + 0.3, "black", turn, pivot))
        if left:
            out.append(box(cx - 0.05, 37.2, cz - 0.5, cx + 0.05, 37.45, cz - 0.2, "button", turn, pivot))
        else:
            out.append(box(cx - 0.25, 37.3, cz - 0.35, cx + 0.25, 37.42, cz + 0.2, "button", turn, pivot))
            out.append(box(cx - 0.1, 37.42, cz - 0.2, cx + 0.1, 37.47, cz - 0.05, "black", turn, pivot))
            out.append(box(cx - 1.0, 34.6, cz + 1.0, cx - 0.4, 34.65, cz + 1.6, "steel"))  # label
        return out

    inside += controller(-5.4, True) + controller(5.4, False)
    # A small ball-knob lever on the outer edge of the left console, and grooves on the right armrest
    inside += [box(-7.25, 33.0, SEAT_FRONT + 0.4, -6.95, 35.0, SEAT_FRONT + 0.7, "frame"),
               box(-7.45, 35.0, SEAT_FRONT + 0.25, -6.75, 35.7, SEAT_FRONT + 0.85, "black")]
    for k in range(2):
        inside.append(box(6.7, 34.5, SEAT_FRONT + 3.0 + k * 1.6, 6.75, 34.9, SEAT_FRONT + 4.2 + k * 1.6, "interior_dark"))
    inside.append(box(4.4, CAB_FLOOR + 0.2, SEAT_FRONT - 0.4, 7.4, 33.0, SEAT_BACK - 0.6, "interior"))  # right console
    inside.append(box(5.2, 32.6, SEAT_FRONT + 2.0, 7.2, 33.0, SEAT_BACK - 2.0, "interior_dark"))
    inside.append(box(-7.4, CAB_FLOOR + 0.2, SEAT_FRONT - 0.4, -4.4, 33.0, SEAT_BACK - 0.6, "interior"))  # left console
    # Right wall switch panel, drink holder at the right rear, storage box at the left rear
    inside.append(box(IN_X - 0.6, 29.4, 19.4, IN_X - 0.4, 33.0, 25.0, "interior_dark"))
    for i in range(6):
        inside.append(box(IN_X - 0.7, 31.6 - (i % 2) * 1.4, 20.0 + (i // 2) * 1.6, IN_X - 0.6,
                          32.2 - (i % 2) * 1.4, 20.8 + (i // 2) * 1.6, "button" if i == 0 else "frame"))
    inside.append(box(7.4, CAB_FLOOR + 0.2, 26.0, IN_X - 0.4, 32.0, CAB_REAR - 1.4, "interior"))
    inside += disc("y", 9.2, 31.8, 28.0, 0.9, 0.3, "black", STEPS_8)
    inside.append(box(8.4, 31.9, 29.6, IN_X - 0.9, 32.1, 30.6, "black"))  # phone pocket
    # A deep tray in the right console's top, a coiled cord lying in it
    inside.append(box(7.8, 31.0, 26.4, IN_X - 0.8, 32.05, 27.5, "interior_dark"))
    for k in range(5):
        inside.append(box(8.2 + k * 0.45, 32.05, 26.7, 8.45 + k * 0.45, 32.3, 27.2, "cord"))
    inside.append(box(-IN_X + 0.4, CAB_FLOOR + 0.2, 26.0, -7.0, 31.0, CAB_REAR - 1.4, "interior"))
    inside.append(box(-IN_X + 0.6, 31.0, 26.3, -7.2, 31.2, CAB_REAR - 1.7, "interior_dark"))
    # Floor, after the owner's photo: a low hump at the console's foot, a ribbed foot pedal on each
    # side of it, and the long decelerator pedal on the right, angled out.
    inside.append(box(-2.4, CAB_FLOOR + 0.2, CAB_FRONT + 2.4, 2.4, CAB_FLOOR + 1.0, CAB_FRONT + 5.0, "black"))
    inside.append(box(-2.0, CAB_FLOOR + 1.0, CAB_FRONT + 2.4, 2.0, CAB_FLOOR + 1.3, CAB_FRONT + 4.6, "black"))
    for sx in (-1, 1):
        px = sx * 3.6
        pivot = [px, CAB_FLOOR + 0.2, CAB_FRONT + 6.6]
        inside.append(box(px - 1.0, CAB_FLOOR + 0.2, CAB_FRONT + 5.8, px + 1.0, CAB_FLOOR + 0.9, CAB_FRONT + 7.4, "black", [-20, 0, 0], pivot))
        for k in range(3):
            inside.append(box(px - 0.8, CAB_FLOOR + 0.9, CAB_FRONT + 6.0 + k * 0.5, px + 0.8, CAB_FLOOR + 0.98, CAB_FRONT + 6.2 + k * 0.5,
                              "frame", [-20, 0, 0], pivot))
    dec_pivot = [5.6, CAB_FLOOR + 0.2, CAB_FRONT + 4.6]
    inside.append(box(5.0, CAB_FLOOR + 0.6, CAB_FRONT + 3.2, 6.2, CAB_FLOOR + 0.9, CAB_FRONT + 6.6, "black", [-15, -25, 0], dec_pivot))
    inside.append(box(5.2, CAB_FLOOR + 0.9, CAB_FRONT + 3.4, 6.0, CAB_FLOOR + 0.95, CAB_FRONT + 6.4, "frame", [-15, -25, 0], dec_pivot))
    inside.append(box(5.4, CAB_FLOOR + 0.2, CAB_FRONT + 5.8, 5.8, CAB_FLOOR + 0.8, CAB_FRONT + 6.2, "frame"))
    y = CONSOLE_BOTTOM
    row = 0
    while y < CONSOLE_TOP - 1e-6:
        y1 = min(y + 0.5, CONSOLE_TOP)
        zf, half = console_face((y + y1) / 2), console_half((y + y1) / 2)
        inside.append(box(-half, y, CAB_FRONT + 0.8, half, y1, zf, "black"))
        if CONSOLE_NOSE - 0.6 <= y < CONSOLE_NOSE:  # the band at the nose
            inside.append(box(-half - 0.05, y, zf - 0.6, half + 0.05, y1, zf + 0.05, "frame"))
        if y1 <= 28.6 and row % 2 == 0:  # perforations on the lower panel
            x = -half + 0.5 + (row // 2 % 2) * 0.4
            while x < half - 0.4:
                inside.append(box(x, y + 0.15, zf, x + 0.25, y + 0.4, zf + 0.05, "interior"))
                x += 0.8
        y, row = y1, row + 1

    inside.append(on_face(31.3, 33.9, 2.6, 0.5, "frame", 0.0))  # lower, larger display
    inside.append(on_face(*SCREEN_SPAN, 0.08, "screen", 0.5))
    for k in range(5):  # key row on the lower part
        kx = -1.6 + k * 0.8
        inside.append(bar((console_face(29.2), 29.2), (console_face(29.8), 29.8), kx, kx + 0.5, 0.15,
                          "button" if k == 2 else "interior", offset=-0.08))
    # Center window frame: rounded corners and a grab bar along its bottom edge, over the console
    for zx in (-1, 1):
        inside.append(box(zx * CENTER_GAP - (0.6 if zx > 0 else 0.0), WIN_TOP - 0.6, CAB_FRONT + 0.5,
                          zx * CENTER_GAP + (0.6 if zx < 0 else 0.0), WIN_TOP, CAB_FRONT + 1.0, "black"))
        inside.append(box(zx * CENTER_GAP - (0.6 if zx > 0 else 0.0), CONSOLE_TOP, CAB_FRONT + 0.5,
                          zx * CENTER_GAP + (0.6 if zx < 0 else 0.0), CONSOLE_TOP + 0.6, CAB_FRONT + 1.0, "black"))
    inside.append(box(-CENTER_GAP, CONSOLE_TOP + 0.3, CAB_FRONT + 1.6, CENTER_GAP, CONSOLE_TOP + 0.8, CAB_FRONT + 2.1, "frame"))
    inside += both([box(CENTER_GAP - 0.4, CONSOLE_TOP + 0.3, CAB_FRONT + 0.8, CENTER_GAP, CONSOLE_TOP + 0.8, CAB_FRONT + 2.1, "frame")])
    # Grab handles on the driver's side of the center posts
    inside += both([box(CENTER_GAP + 0.2, 33.6, CAB_FRONT + 1.9, CENTER_GAP + 0.6, 37.4, CAB_FRONT + 2.3, "black"),
                    box(CENTER_GAP + 0.2, 33.6, CAB_FRONT + 1.0, CENTER_GAP + 0.6, 34.0, CAB_FRONT + 2.3, "black"),
                    box(CENTER_GAP + 0.2, 37.0, CAB_FRONT + 1.0, CENTER_GAP + 0.6, 37.4, CAB_FRONT + 2.3, "black")])
    inside.append(box(-4.0, 41.0, CAB_FRONT + 1.2, -3.4, 41.6, CAB_FRONT + 1.8, "frame"))  # microphone
    inside.append(box(-3.85, 41.6, CAB_FRONT + 1.35, -3.55, HEADLINER, CAB_FRONT + 1.65, "frame"))
    # Grab loops on both front pillars beside the driver, each with a curved hook above it, and an
    # instruction plate on the right pillar
    LOOP_X, LOOP_Z = IN_X - 2.0, DOOR_FRONT + 2.8
    inside += both([box(LOOP_X - 0.2, 30.6, LOOP_Z, LOOP_X + 0.2, 36.6, LOOP_Z + 0.4, "black"),
                    box(LOOP_X - 0.2, 30.6, LOOP_Z, IN_X, 31.0, LOOP_Z + 0.4, "black"),
                    box(LOOP_X - 0.2, 36.2, LOOP_Z, IN_X, 36.6, LOOP_Z + 0.4, "black"),
                    box(IN_X - 0.6, 38.4, LOOP_Z, IN_X, 38.8, LOOP_Z + 1.0, "black"),
                    box(IN_X - 1.0, 38.4, LOOP_Z + 0.6, IN_X - 0.6, 40.2, LOOP_Z + 1.0, "black")])

    # Gray covers over the pillars between the doors and the rear side windows, after the owner's
    # photos from the seat. The left one carries four climate knobs in a black inset, a round vent, a
    # switch block, a red button and the key switch; the right one a round vent, a speaker grille, the
    # keypad, the parking brake and key switch, and a cup holder. Positions are along the cover (u,
    # measured from its front edge).

    def pillar_cover(side):
        # On the pillar between the door and the rear side window, flat on the side wall; the front
        # corner pillars stay plain black frames (the owner's request).
        a = (side * IN_X, DOOR_REAR - 0.6)
        b = (side * IN_X, B_PILLAR[1] + 1.6)
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        inward = side * -1  # offset sign that moves off the cover into the cab

        def at(u):
            return (a[0] + (b[0] - a[0]) * u / length, a[1] + (b[1] - a[1]) * u / length)

        def part(u0, u1, y0, y1, depth, color, lift=0.0):
            # u was laid out on a 2.55 px cover; stretch it to the cover's length
            u0, u1 = u0 * length / 2.55, u1 * length / 2.55
            (x0, z0), (x1, z1) = at(u0), at(u1)
            return corner_bar(x0, z0, x1, z1, y0, y1, depth, color, offset=inward * (lift + depth / 2))

        out = [part(0.0, 2.55, 30.0, HEADLINER - 0.8, 0.4, "liner"),
               part(0.3, 2.25, CAB_FLOOR + 2.0, 30.0, 0.4, "liner")]
        if side < 0:
            out.append(part(0.4, 1.7, 36.4, 42.2, 0.1, "black", 0.4))
            for k in range(4):
                out.append(part(0.75, 1.35, 36.9 + k * 1.35, 37.5 + k * 1.35, 0.35, "frame", 0.5))
            out.append(part(1.9, 2.4, 41.0, 41.6, 0.25, "black", 0.4))  # vent
            for k in range(4):
                out.append(part(0.6, 1.0, 32.6 + k * 0.7, 33.0 + k * 0.7, 0.15, "frame", 0.4))
                out.append(part(1.2, 1.6, 32.6 + k * 0.7, 33.0 + k * 0.7, 0.15, "button" if k == 3 else "frame", 0.4))
            out.append(part(0.7, 1.1, 31.4, 31.9, 0.2, "red", 0.4))
            out.append(part(1.3, 1.8, 30.6, 31.2, 0.3, "black", 0.4))  # key switch
        else:
            # Right: vent and speaker at the top, then the owner's close-up of the switch panel: a black
            # keypad of eight round buttons in two columns (lamps, idle, gear), a red parking brake
            # rocker beside a black one, and the round key switch with its orange segment.
            out.append(part(0.3, 0.8, 41.8, 42.4, 0.25, "black", 0.4))  # vent
            out.append(part(1.0, 2.3, 40.6, 42.4, 0.1, "black", 0.4))  # speaker grille
            out.append(part(0.6, 2.1, 34.6, 40.0, 0.12, "black", 0.4))  # keypad
            for row in range(4):
                for col in range(2):
                    u0, y0 = 0.75 + col * 0.72, 39.0 - row * 1.25
                    out.append(part(u0, u0 + 0.55, y0, y0 + 0.75, 0.12, "frame", 0.52))
                    if (row, col) not in ((1, 0), (1, 1), (2, 1)):  # the blank caps carry no icon
                        out.append(part(u0 + 0.18, u0 + 0.37, y0 + 0.25, y0 + 0.5, 0.03, "liner", 0.64))
            out.append(part(0.75, 1.25, 32.9, 34.0, 0.3, "red", 0.4))  # parking brake
            out.append(part(1.45, 1.95, 32.9, 34.0, 0.3, "black", 0.4))
            out.append(part(0.8, 1.9, 31.0, 32.5, 0.1, "black", 0.4))  # key switch ring
            out.append(part(0.8, 1.15, 31.9, 32.5, 0.05, "orange", 0.5))
            out.append(part(1.15, 1.55, 31.4, 32.0, 0.35, "frame", 0.5))
            out.append(part(1.28, 1.42, 31.5, 31.9, 0.1, "steel", 0.85))
            out.append(part(0.9, 2.1, 28.2, 30.0, 0.9, "liner", 0.4))  # cup holder
            out.append(part(1.1, 1.9, 29.8, 30.05, 0.6, "black", 0.5))
        return out

    inside += pillar_cover(1) + pillar_cover(-1)
    # Overhead console behind the mirror: a black radio panel with three knobs and a display
    inside.append(box(-3.2, HEADLINER - 1.3, CAB_FRONT + 2.2, 3.2, HEADLINER - 0.5, CAB_FRONT + 3.4, "black"))
    for kx in (-2.5, -1.7, -0.9):
        inside += disc("z", kx, HEADLINER - 0.9, CAB_FRONT + 3.4, 0.3, 0.15, "steel", STEPS_8)
    inside.append(box(-0.3, HEADLINER - 1.15, CAB_FRONT + 3.4, 2.8, HEADLINER - 0.65, CAB_FRONT + 3.45, "screen"))
    return AreaCubes(body=inside, seat_0=seat)
