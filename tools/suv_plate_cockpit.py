"""Each cockpit module may use only its own zone constants.

Raised parts sit in front of the dash face (z > DASH_FACE_Z).
"""

from typing import NamedTuple


class Zone(NamedTuple):
    x0: float
    x1: float
    y0: float
    y1: float


SCREEN = Zone(-6.4, 3.0, 24.6, 28.3)
SLOT_VENT = Zone(-6.4, 3.0, 23.4, 24.6)
CLIMATE = Zone(-6.4, 3.0, 21.5, 23.4)
SWITCHES = Zone(-6.4, 3.0, 19.6, 21.5)
CLUSTER = Zone(3.4, 11.2, 23.2, 27.0)
START_BUTTON = Zone(3.4, 5.4, 21.0, 23.0)
DASH_FACE = Zone(-16.45, 16.45, 19.6, 26.6)
DASH_FACE_Z = -15.55
