"""Frozen-export dimensions of the SUV in the prototype frame: Bedrock px (16 px = 1 block, y = 0 on the ground,
front = -z, +x the car's right). The exporter mirrors x on export (see `suv_plate_export.FRAME`). Overall
outline and these anchors are binding; the photos only override the fender flares and fender tops."""

from plate_kit import js_round
from suv_plate_cockpit import DASH_FACE, DASH_FACE_Z

TYRE_D = 18.34  # tyre outside diameter (315/70R17 = 34.4 in; 1 in = 0.5331 px)
TYRE_R = TYRE_D / 2
BANK_PIVOT = (0, 12, 0)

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
# Front edge of the grown head under the sloping lining (camera 04).
# Floor (37.90 - 1 px reserve - (32.5 * 0.9375 - 0.4 * 16)) / 16
# to hundredths of a block. The hip sits 0.3 px into the upholstery.
SEAT_Y = 0.80 * 16
CUSHION_Y = SEAT_Y - 6.4 + 11.25 - 1.875 + 0.3
# Camera 02 centres the wheel and front buckets at |x| 7.3. The lowered
# half-bench between the tubs leaves 10.85 - 3.75 torso - 0.5 clearance.
BENCH_HALF = 10.85
SEAT_PIVOTS = {
    "seat_0": (7.3, SEAT_Y, -2.4),
    "seat_1": (-7.3, SEAT_Y, -2.4),
    "seat_2": (6.6, SEAT_Y, 17.8),
    "seat_3": (-6.6, SEAT_Y, 17.8),
}

# Camera 04 and rear quarter 17 place the shoulders above the 23.05 shelf
# and the headrests below the lining. Profiles use (z, y) in model pixels.
BACK_TOP = 28.5
WING_Y = 23.2
WING_X = -14.55
BENCH_BACK_X = -10.7
BUCKET_EDGES = (-12, -2.6)
HEADREST_PROFILE = ((-0.25, 29.25), (-0.12, 32.06), (0.32, 32.55),
                    (1.62, 32.55), (1.95, 32.1), (1.85, 29.25))
# Dash and column behind the windscreen rake in views 02 and 15.
DASH_PROFILE = ((-18, DASH_FACE.y0), (-18, DASH_FACE.y1),
                (DASH_FACE_Z, DASH_FACE.y1), (DASH_FACE_Z, DASH_FACE.y0))
CLUSTER_FACE_Z = -14.85
STEERING_CENTRE = (SEAT_PIVOTS["seat_0"][0], 25, -11.2)
STEERING_COLUMN = ((STEERING_CENTRE[0], 22.1, -15.65), (STEERING_CENTRE[0], 24.84, -11.55), 1.45, 1.2)
STEERING_RADII = (3.45, 3.2)
STEERING_SLOPE = 0.39
STEERING_RIM = 0.63
STEERING_SEGMENTS = 24
STEERING_DEPTH = 0.52
STEERING_HUB = 1.06
SPOKE_BOUNDS = (-3.35, -3.3, 3.35, 1.1)
TUNNEL_PROFILE = ((-16, 15), (-15, 19.2), (-8, 17.8), (2, 17.8), (2, 15))
LID_Z = (-3, 2)
LID_TOP = 19.35
SHIFTER = ((0.32, 18.2, -9.7), (0.32, 21.6, -9.2), 0.5, 0.5)
SHIFT_KNOB = ((-0.18, 21.25, -9.7), (0.82, 22.55, -8.7))
SHIFT_CAP_RADIUS = 0.55
TRANSFER = ((-1.42, 17.78, -7.35), (-1.42, 20, -7.35), 0.32, 0.32)
TRANSFER_KNOB = ((-1.71, 19.85, -7.64), (-1.13, 20.8, -7.06))
TRANSFER_CAP_RADIUS = 0.3995
DASH_EDGES = (DASH_FACE.x0, DASH_FACE.x1)
TUNNEL_EDGES = (-2.35, 2.35)
LID_EDGES = (-2.42, 2.42)
# Inset from the door openings in view 04, following the rear arch cut.
FRONT_CARD = ((-15.25, 14.4), (4.65, 14.4), (4.65, 26.6), (-15.25, 26.6))
REAR_CARD = ((5.45, 14.5), (16.4, 14.5), (22.5, 23.8), (22.5, 26.6), (5.45, 26.6))
CARD_PLANES = (-16.95, -17.94)
# Rear quarter diagonal and roll bar junctions in views 04 and 17.
CAGE_RAIL = ((-15.85, 27, -16.3), (-14.6, 36.8, -10.8), (-14.65, 36.96, 5.4), (-15.2, 37.27, 27.8))
KICK_PANEL = ((-16.6, 15, -20.4), (-16.6, 15, -15.2), (-16.6, 26.5, -15.2), (-16.6, 26.5, -20.4))
CAGE_POST = ((-15.8, 15, 5.25), 1.31, 1.31)
CAGE_BRACE = ((-15.55, 22.35, 23.6), 1.28, 1.28)
CAGE_DIAGONAL = ((-15.6, 25.35, 40.25), 1.15, 1.24)
FRONT_CROSSBAR = ((-14.65, 36.36, 4.62), (14.65, 37.56, 6.18))
REAR_CROSSBAR = ((-15.2, 36.78, 27.13), (15.2, 37.76, 28.47))
REAR_MIRROR_ARM = ((0, 37.9, -10.8), (0, 35.2, -10.4), 0.42, 0.42)
REAR_MIRROR_CASE = ((-2.38, 34.58, -10.65), (2.38, 35.78, -10.13))
REAR_MIRROR_FACE = ((-2.2, 34.78, -10.05), (2.2, 34.78, -10.05), (2.2, 35.58, -10.05), (-2.2, 35.58, -10.05))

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


# The submarine span comes from camera 04's shell half-width, the largest wheel
# plate radius (including clear corners) and the prototype's folded clearance.
SUB_SPAN = hundredths(21.04 + 10.85 + 0.51)  # hub |x| of the turned rear wheels under water
FOLD_OUT = 7.75
FLIGHT_SPAN = hundredths(TRACK + FOLD_OUT)
# Preserve the original first quarter of travel so the rear tyres clear the body.
FOLD_MID_TIME = 0.25
FOLD_MID_OUT = 3.875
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
SUB_OUT = hundredths(SUB_SPAN - TRACK)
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
    # The front seal uses only point 0 y, point 1 z and point 2 y. DOOR_PANES supplies the rake.
    "front": ((-14.62, 26.95), (4.2, 26.95), (4.2, 37.16), (-8.49, 37.16)),
    "rear": ((5.9, 26.95), (22.1, 26.95), (22.1, 37.4), (5.9, 37.16)),
    "quarter": ((24.2, 28.35), (40.55, 28.35), (40.55, 37.05), (24.2, 36.74)),
}
SCREEN_INSET = 0.34
SCREEN_APERTURE = ((-15.82, 27.85), (15.82, 27.85), (14.68, 37.1), (-14.68, 37.1))
SCREEN_SEAL = SCREEN_APERTURE
HATCH = ((-14.5, 27.65, 42.8), (14.5, 27.65, 42.8), (14.5, 37.85, 42.8), (-14.5, 37.85, 42.8))

# Camera 02, in model pixels. The grille spans 15.48 between the two lens openings.
GRILLE_Z = -43.48
GRILLE_HALF = 7.74
GRILLE_BOTTOM = 17
GRILLE_TOP = 24.04
GRILLE_MESH_Z = -42.65
GRILLE_BROW = (13.3, 24.45, GRILLE_Z)
GRILLE_CHIN = (11.8, 16.65, GRILLE_Z)
GRILLE_FOOT = (11.8, 16.3, -42.3)
GRILLE_EDGE = ((13.2, GRILLE_TOP), (13.35, 23.5), (13, 19), (12.45, 17.45), (12, GRILLE_BOTTOM))
GRILLE_RETURN = ((13.85, GRILLE_TOP), (14, 23.5), (13.65, 19), (13.1, 17.45), (12.65, GRILLE_BOTTOM))
GRILLE_BACK_Z = -41
CHEEK_SEAM = ((-11, 19, GRILLE_Z), (-9.9, 17.7, GRILLE_Z))
# Camera 06 shows the sleeve behind the chrome crest. Radii are facet apothems.
BEZEL = ((HEADLIGHT_OPENING[1] + 0.065, -42.8), (HEADLIGHT_OPENING[1] + 0.065, GRILLE_Z - 0.1),
         (2.4, GRILLE_Z - 0.26), (2.48, GRILLE_Z - 0.04))
LENS_MASK = (HEADLIGHT_OPENING[0][2] - 0.14, -12.75, -7.35, 19, 24.4)

# Cameras 05 and 11, half-width, height and depth along the bonnet.
SCOOP = ((6.4, hood_y(-41.4), -41.4), (6.4, 25.62, -39.6), (6.4, 26.65, -39.15),
         (6.8, 26.85, -33), (6.9, hood_y(-24), -24))
SCOOP_FLARE = 1.25
EXTRACTOR = tuple((x, hood_y(z) + 0.14, z) for x, z in ((-11, -32), (-9, -32), (-9, -27), (-11, -27)))

# Low camera 00 and front view 02. The wing tips follow the frozen span at 03 and 12.
BUMPER = ((7.9, 15.9, -43), (7.9, 15.9, -48), (8, 15.5, -48.8),
          (8, 12, -48.8), (8, 11.7, -47.65), (7.9, 11.7, -43))
SKID = ((11, 11.95, -47.7), (10.6, 10.9, -47.4), (8.8, 9.6, -46.2), (8, 9.2, -40))
WINCH_BASE = ((-5, 15.96, -46.8), (5, 17.1, -44.7))
WINCH_CASE = ((-1.9, 15.98, -47.35), (1.9, 17.86, -45))
WINCH_CONTROL = (-47.44, -1.8, 1.8, 16.1, 17.75)
FAIRLEAD_BASE = ((-4.25, 13.05, -49.38), (4.25, 14.95, -48.77))
FAIRLEAD = (-49.47, -4.25, 4.25, 13.05, 14.95)
WINCH_BAR = ((-1, 14, -49.6), (1.7, 14, -49.6), 0.25, 0.25)
WING = ((7.9, 16.3), (18.6, 16.3), (19.1, 15.7), (18.6, 13.7), (16.3, 12), (7.9, 12))
WING_BACK_Z = -43.2
FOG_POD = ((-7.8, 15.52, -49.6), (-13.7, 15.52, -48.84),
           (-13.7, 12.88, -48.84), (-7.8, 12.88, -49.6))
FOG_CENTRE = (-12.225, 14.365)
TOW_HOOK = ((-9.3, 16, -45.5), (-9.3, 17.18, -45.5), (-9.3, 17.18, -46.8), (-9.3, 16.73, -47.2))


def wing_front(x, y):
    return (-x, y, -48.6 + (x - 8) * 0.29)


# Camera 04 side elevation, in model pixels. The front pane follows the
# windscreen rake from the hinge. Camera 10 sets the mirror's outboard reach.
DOOR_BELT = FRONT_DOOR[-1][1]
DOOR_SKIN_X = -18.02  # pilot's 0.02 px offset from the cowl
DOOR_CARD_X = glass_x(DOOR_BELT)
DOOR_HANDLES = (2, 17.94)
DOOR_HANDLE_Y = 24.58
DOOR_HANDLE_HALF_LENGTH = 1.6
DOOR_HINGE_LEAF = ((0.38, -0.72), (2.95, -0.53), (2.95, 0.53), (0.38, 0.72))
DOOR_HINGES = ((17.48, 23.78), (17.77, 24.02))
DOOR_PANES = (
    ((FRONT_DOOR[0][0] + 1.312, 28.02), (FRONT_DOOR[0][0] + 6.64, 36.9), (3.39, 36.96), (3.57, 28.02)),
    ((7.42, 28.01), (7.05, 37.04), (20.73, 37.31), (21.45, 28.01)),
)
DOOR_DIVIDER = ((17.13, 28.19), (17.13, 37.24), (17.35, 37.24), (17.35, 28.19))
MIRROR_ARM = ((-19.2, 26.81, -14.9), (-16.96, 27.7, -13.6))
MIRROR_CASE = ((-21.78, 27.7, -14.8), (-18.26, 30.5, -12.72))
MIRROR_FACE_Z = -12.68
MIRROR_FACE = ((-21.6, 27.9), (-18.45, 27.9), (-18.45, 30.3), (-21.6, 30.3))


def door_hinge_bounds(a, y):
    return (-18.55, y - 0.9, a), (-18.05, y + 0.9, a + 0.48)


def door_handle_bounds(z):
    return (-18.42, 24.36, z - DOOR_HANDLE_HALF_LENGTH), (-18, 24.8, z + DOOR_HANDLE_HALF_LENGTH)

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
