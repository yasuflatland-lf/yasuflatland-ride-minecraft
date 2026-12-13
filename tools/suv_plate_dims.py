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
