"""Frozen-export dimensions of the SUV in the prototype frame: Bedrock px (16 px = 1 block, y = 0 on the ground,
front = -z, +x the car's right). The exporter mirrors x on export (see `suv_plate_export.FRAME`). Overall
outline and these anchors are binding; the photos only override the fender flares and fender tops."""

TYRE_D = 18.34  # tyre outside diameter (315/70R17 = 34.4 in; 1 in = 0.5331 px)
TYRE_R = TYRE_D / 2
WHEELBASE = 63.1  # 118.4 in
BODY_WIDTH = 39.4  # 73.9 in, body without mirrors
ROOF_HEIGHT = 39.7  # hardtop height, 74.5 in

# Wheel centres (the wheel bones pivot here).
WHEEL_CENTRES = {
    "wheel_fl": (-16.9, 9.17, -31.55),
    "wheel_fr": (16.9, 9.17, -31.55),
    "wheel_rl": (-16.9, 9.17, 31.55),
    "wheel_rr": (16.9, 9.17, 31.55),
}
WHEEL_FL_CENTRE = WHEEL_CENTRES["wheel_fl"]
TRACK = 16.9  # wheel centre |x|
AXLE = 31.55  # wheel centre |z|

# Door hinge pivots (front hinge edge) and the other frozen bone pivots.
DOOR_PIVOTS = {
    "door_fl": (-18, 0, -15.5),
    "door_fr": (18, 0, -15.5),
    "door_rl": (-18, 0, 5.2),
    "door_rr": (18, 0, 5.2),
}
SEAT_PIVOTS = {
    "seat_0": (7.3, 20.6, -2.4),
    "seat_1": (-7.3, 20.6, -2.4),
    "seat_2": (9.8, 22, 17.8),
    "seat_3": (-9.8, 22, 17.8),
}
EXHAUST_PIVOT = (9.7, 8.6, 49.8)

# The door frame tucks under the roof rail. The clear aperture ends at its lower edge.
ROOF_RAIL_DROP = 0.87


def roof(z):
    return 38.4 + ((z + 10.8) * 1.1) / 53.5


# Intersection of the windscreen rake with the lower edge of the rail.
FRONT_TOP_Y = (roof(-15.5) - ROOF_RAIL_DROP - 26.8 * 0.6 * 1.1 / 53.5) / (1 - 0.6 * 1.1 / 53.5)
# Frozen side elevations (z, y).
FRONT_DOOR = ((-15.5, 14.05), (4.9, 14.05), (4.9, roof(4.9) - ROOF_RAIL_DROP),
              (-15.5 + 0.6 * (FRONT_TOP_Y - 26.8), FRONT_TOP_Y), (-15.5, 26.8))
REAR_DOOR = ((5.2, 14.19), (16.55, 14.19), (22.8, 23.65), (22.8, 38.1), (5.2, roof(5.2) - ROOF_RAIL_DROP))
DOOR_OUTLINES = {"door_fl": FRONT_DOOR, "door_fr": FRONT_DOOR, "door_rl": REAR_DOOR, "door_rr": REAR_DOOR}
# Photo 04 places the quarter skin just beyond the rear door's diagonal,
# leaving the same narrow reveal as the front jamb.
QUARTER_CUT = ((16.6, 14.05), (22.91, 23.65), (22.91, 26.8))
CABIN_FLOOR_Y = 14.94  # frozen floor centre plane
ROOF_LINING_DROP = 0.52  # frozen underside 0.58 below the crown including half a plate
SPARE_Y = 23.05  # frozen hub, photos 08 and 09
SPARE_Z = 49.25

# Frozen left lens centre and chrome ring radius, then rear socket bounds
# (absolute x, y, mounting plane z) from the tail panel in camera 09.
HEADLIGHT_OPENING = ((-10.05, 21.7, -42.95), 2.3)
TAIL_LIGHT_OPENING = ((10.95, 16.03), (20.84, 25.29), 43.2)

# Rail outer face (11 px from centre in the underside view) at each frozen axle.
# The submarine pair leaves the same rails at the back of the rear wells.
ARM_ROOTS = {name.replace("wheel", "arm"): (11 if x > 0 else -11, y, z)
             for name, (x, y, z) in WHEEL_CENTRES.items()}
SUB_ARM_ROOTS = {"sub_arm_rl": (-11, 12.4, 40.3), "sub_arm_rr": (11, 12.4, 40.3)}

# Cameras 04 and 13 show a longer flat crown and steeper bumper return than the frozen arch.
REAR_ARCH = (
    (19.35, 12.4), (23.65, 20.05), (24.65, 21.28), (25.9, 21.98), (27.5, 22.23),
    (33.7, 22.23), (35.45, 21.88), (36.72, 20.95), (38.1, 19.05), (40.3, 15.6),
)


def glass_x(y, z=None):
    return -17.07 + (y - 26.8) * 0.121


def quarter_x(y, z):
    return -18 + ((z - 16.6) * 0.64) / 25.86


def screen_z(y):
    return -17.5 + (y - 27.4) * 0.6


def hood_y(z):
    return 25 + (2 * (z + 43.39)) / 27.39

# Camera 02 resolves the frozen projector as five chords under the chrome bezel.
BEAM_ROWS = (-1.95, -1.5, -0.8, 0.8, 1.5, 1.95)
BEAM_WIDTHS = (1.25, 1.72, 1.95, 1.72, 1.25)
LAMP_OFFSET = 0.06  # half a plate separates the fixed masks from the lit faces
# Camera 02 puts the bar 0.85 below the projector. Camera 06 shows its amber return.
BAR_Y = 20.85
BAR_HALF_HEIGHT = 0.75
BAR_INNER = -14.75
BAR_AMBER = -19.2
MARKER_DEPTH = 1.35

# Camera 09 and frozen tail pod sections, from the socket out to the red lens.
TAIL_BACK = (-16.1, -10.9, 20.83, 25.3, TAIL_LIGHT_OPENING[2])
TAIL_RIM = (-16.67, -11.57, 20.83, 25.3, 44.59)
TAIL_LENS = (-16.43, -11.74, 20.97, 25.15, 45.29)
TAIL_CENTRE = ((TAIL_LENS[0] + TAIL_LENS[1]) / 2, (TAIL_LENS[2] + TAIL_LENS[3]) / 2)
# Camera 13 shows the rubber pad across the outer return.
TAIL_PAD = (
    (-16.71, 21.83, 44.59), (-16.48, 21.83, 45.26),
    (-16.48, 24.29, 45.26), (-16.71, 24.29, 44.59),
)
