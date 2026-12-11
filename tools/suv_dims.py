"""SUV dimensions in final model pixels (16 pixels per block)."""

TYRE_DIAMETER = 18.34
AXLE_Z = 31.55
HALF_TRACK = 16.9
WHEELBASE = 2 * AXLE_Z
TRACK = 2 * HALF_TRACK
WHEEL_CENTER_Y = 9.17
HARDTOP_TOP_Y = 38.4
# The inset crown panel starts below the nominal hardtop datum.
HARDTOP_CROWN_FRONT_Y = 38.18390031479818
# The crown panel is pitched up toward the tail. These locate its upper plane
# in host model z (front is -z): y = FRONT_Y + tan(TILT) * (z - FRONT_Z).
HARDTOP_CROWN_TILT_DEG = 1.177855
HARDTOP_CROWN_FRONT_HOST_Z = -9.153391690989405
HARDTOP_HALF_WIDTH = 14.23
# Tent coordinates retain +z toward the front (ADR 0217).
HARDTOP_FRONT_Z = 10.8
HARDTOP_REAR_Z = -42.7
SHELL_HALF_WIDTH = 22.941992
WHEEL_INNER_X = 15.3
GLOW_DROP = 0.725
SPARE_LIFT = 0.55
ROOF_TENT_HOST_HEIGHT = 39.5

FOLD_CLEARANCE = 0.725
ARM_THICK = 2.03
GLOW_RADIUS = 7.25
