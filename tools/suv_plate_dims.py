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
