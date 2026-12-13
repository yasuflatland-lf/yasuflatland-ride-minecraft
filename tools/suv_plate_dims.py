"""Frozen-export dimensions of the SUV in the prototype frame: Bedrock px (16 px = 1 block, y = 0 on the ground,
front = -z, +x the car's right). The exporter mirrors x on export (see `suv_plate_export.FRAME`). Overall
outline and these anchors are binding; the photos only override the fender flares and fender tops."""

from plate_kit import js_round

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

# Beam and case outlines from 02_front and 09_rear_3q_right_b, at frozen ground clearance.
BEAM_HALF = (0.8, 0.72)
CASE_DROP = (0.42, 0.1)
CASE_OFFSET = 0.55
CASE_RADIUS = 2.72
CASE_HALF_DEPTH = 1.75
TRACK_BAR = ((-14, 0.6), (13, 2.8))
TRACK_BAR_OFFSET = 1.2
ROD_WIDTH = 0.6
TIE_ROD = ((-14.5, 7.91, -34.65), (14.5, 7.91, -34.65))

# 04_side_left and 12_cu_wheel_front_b locate the collar. The tyre hides the lower mount.
DAMPER_X = -TRACK + 2.9
MOUNT_OFFSET = 3.4
MOUNT_RISE = 0.7
MOUNT_SIZE = (1.32, 1.28)
DAMPER_HALF = 0.51
DAMPER_LEAN = 0.22
DAMPER_HEIGHTS = (0.55, 13.1)
# Spring envelope behind the beam in 02_front and 09_rear_3q_right_b.
SPRING_X = -TRACK + 6.2
SPRING_HALF = 1.45
SPRING_HEIGHTS = (0.6, 9)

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


def hundredths(value):
    return js_round(value * 100) / 100


# Camera 04 shell half-width, the largest wheel plate radius (including clear
# corners) and the prototype's half-pixel clearance in the folded pose.
FORM_SPAN = hundredths(21.04 + 10.85 + 0.51)
FOLD_OUT = hundredths(FORM_SPAN - TRACK)
DISC_RADIUS = 5
DISC_Y = 0
HOVER_Y = -0.38
TYRE_CENTRE_X = -18.6
TYRE_HALF_WIDTH = 3.3
SPOKE_OFFSET = 2.15
OUTBOARD = abs(TYRE_CENTRE_X) - TRACK
# The frozen outer shoulder reaches 5.13 beyond the pivot. Leave 0.36
# above the 0.12 thick light at ground level in the underside view.
SHOULDER_OFFSET = hundredths(OUTBOARD + TYRE_HALF_WIDTH + 0.13)
FOLDED_Y = hundredths(DISC_Y + 0.06 + 0.36 + SHOULDER_OFFSET)
FOLD_DROP = hundredths(TYRE_R - FOLDED_Y)
# In camera 09 the turned tyre centre plane is 0.42 inside a half-width
# aft of the bumper. Subtract the 1.7 pivot eccentricity to locate the axle.
# Set the blades 0.31 beyond the outer wheel face, inside the 4.35 opening.
BUMPER_Z = 45.62
SUB_Z = hundredths(BUMPER_Z + TYRE_HALF_WIDTH - 0.42 - OUTBOARD)
SUB_AFT = hundredths(SUB_Z - AXLE)
SUB_OUT = FOLD_OUT
PROP_OFFSET = hundredths(OUTBOARD + SPOKE_OFFSET + 0.31)
PROP_RADIUS = 4.25
BOSS_OFFSET = 0.22
BOSS_RADIUS = 1.23
# Mount dimensions from the underside and turned hub close-ups.
BEAM_RADIUS = 0.84
BEAM_ASPECT = 0.94
SPINDLE_RADIUS = 0.86
SPINDLE_DROP = 2.02
SHAFT_RADIUS = 0.83
SHAFT_Z = SUB_Z - 2.8

# Frozen apertures in cameras 04 and 09, inset behind the outer glass.
SEAL_INSET = 0.32
SIDE_SEALS = {
    "front": ((-14.62, 26.95), (4.2, 26.95), (4.2, 37.16), (-8.49, 37.16)),
    "rear": ((5.9, 26.95), (22.1, 26.95), (22.1, 37.4), (5.9, 37.16)),
    "quarter": ((24.2, 28.35), (40.55, 28.35), (40.55, 37.05), (24.2, 36.74)),
}
SCREEN_INSET = 0.34
SCREEN_SEAL = ((-15.82, 27.85), (15.82, 27.85), (14.68, 37.1), (-14.68, 37.1))
HATCH = ((-14.5, 27.65, 42.8), (14.5, 27.65, 42.8), (14.5, 37.85, 42.8), (-14.5, 37.85, 42.8))
