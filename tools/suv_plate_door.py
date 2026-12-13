"""Front-left door on the door_fl bone (pivot at the front hinge edge): painted skin and window frame, black
belt and window seals, two painted hinges, the pull handle, the mirror, and the door card facing the cabin."""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import suv_plate_palette as P
from suv_plate_shape import COPLANAR_STEP

SKIN_X = -18.0
Z0 = -15.5  # front (hinge) edge
Z1 = 4.9  # rear edge
BOTTOM = 14.05
BELT = 26.8
TOP = 37.86  # window frame top under the roof
RES = 3  # close-range density (doors)
# Window frame plane leans in 0.121 px per px of height (frozen tumblehome).
FRAME_X0 = -17.07
WS_RUN = 0.6  # the front frame edge follows the windshield lean (frozen 31 degrees)


def frame_x(y):
    return FRAME_X0 + (y - BELT) * 0.121


def front_edge(y):
    return Z0 + (y - BELT) * WS_RUN


def door_card_paint(p):
    y = p[1]
    z = p[2]
    if y > BELT - 0.6:
        return P.DOOR_CARD_HI
    if math.hypot(z + 12.2, y - 17.8) < 1.6:
        return P.DOOR_CARD_DARK if (math.floor(z * 4) + math.floor(y * 4)) % 2 == 0 else P.DOOR_CARD
    if 21.6 < y < 22.0 and -11 < z < 3.5:
        return P.DOOR_CARD_DARK
    if y < 16.4 and -9.5 < z < 3.8:
        return P.DOOR_CARD_HI if y > 16.1 else P.DOOR_CARD_DARK
    return P.DOOR_CARD


def build_door(kit):
    kit.group("door_fl")
    kit.area("door_fl")

    # Skin: rounded lower rear corner, a darker roll along the bottom.
    kit.pass_("paint")
    skin = [
        (Z0, BOTTOM),
        (Z1 - 0.9, BOTTOM),
        (Z1 - 0.45, BOTTOM + 0.12),
        (Z1 - 0.12, BOTTOM + 0.45),
        (Z1, BOTTOM + 0.9),
        (Z1, BELT),
        (Z0, BELT),
    ]
    # The skin plate stands 0.02 px proud of the body side plane: its front bleed margin overlaps the fender's
    # rear panel at the shut line, and the coplanar-faces rule (ADR 0255) needs at least 0.01 px between them.
    kit.flat([(SKIN_X - COPLANAR_STEP, y, z) for z, y in skin],
             lambda p: P.PAINT["lower"] if p[1] < BOTTOM + 0.35 else P.PAINT["side"],
             res=RES, region="door.skin")

    # Window frame as three strips (slanted front pillar, top, rear), each textured along its own length so
    # no long edge stair-steps; the black seal is three matching strips just inboard.
    w = 0.75  # frame width
    seal = 0.24
    yb = BELT + 0.15

    def at(z, y, inset=0):
        return (frame_x(y) + inset, y, z)

    strips = (
        ("front", [
            (Z0 + 0.05, yb),
            (Z0 + 0.05 + w * 1.17, yb),
            (front_edge(TOP - w) + w * 1.17, TOP - w),
            (front_edge(TOP), TOP),
        ]),
        ("top", [
            (front_edge(TOP), TOP),
            (front_edge(TOP - w) + w * 1.17, TOP - w),
            (Z1 - w, TOP - w),
            (Z1, TOP),
        ]),
        ("rear", [
            (Z1 - w, TOP - w),
            (Z1 - w, yb),
            (Z1, yb),
            (Z1, TOP),
        ]),
    )
    for name, zy in strips:
        kit.pass_("paint")
        # The top strip sits 0.02 px outboard of the pillar strips it overlaps at the corners (ADR 0255).
        inset = -COPLANAR_STEP if name == "top" else 0
        kit.flat([at(z, y, inset) for z, y in zy], lambda p: P.PAINT["side"], res=RES,
                 region=f"door.frame.{name}")
    # Seal strips: the inner edge of each frame strip moved into the opening by `seal`, just inboard.
    kit.pass_("fixed")
    zf0 = Z0 + 0.05 + w * 1.17
    zf1 = front_edge(TOP - w) + w * 1.17
    seals = (
        [
            (zf0 - 0.1, yb),
            (zf0 + seal * 1.17, yb),
            (zf1 + seal * 1.17 - seal * WS_RUN, TOP - w - seal),
            (zf1 - 0.1, TOP - w + 0.1),
        ],
        [
            (zf1 - 0.1, TOP - w + 0.1),
            (zf1 + seal * 1.17 - seal * WS_RUN, TOP - w - seal),
            (Z1 - w - seal, TOP - w - seal),
            (Z1 - w + 0.1, TOP - w + 0.1),
        ],
        [
            (Z1 - w + 0.1, TOP - w + 0.1),
            (Z1 - w - seal, TOP - w - seal),
            (Z1 - w - seal, yb),
            (Z1 - w + 0.1, yb),
        ],
    )
    for i, zy in enumerate(seals):
        inset = 0.06 + COPLANAR_STEP if i == 1 else 0.06
        kit.flat([at(z, y, inset) for z, y in zy], lambda p: P.SEAL, res=RES, region=f"door.seal.{i}")
    # Window glass: one translucent plate filling the opening, its edges hidden under the seals, a little
    # inboard of them. Flat colour, so 1 texel per px is enough.
    kit.pass_("glass")
    kit.flat(
        [at(z, y, 0.15) for z, y in (
            (zf0 - 0.05, yb),
            (Z1 - w + 0.05, yb),
            (Z1 - w + 0.05, TOP - w + 0.05),
            (zf1 - 0.05, TOP - w + 0.05),
        )],
        lambda p: P.GLASS, res=1, region="door.glass",
    )
    kit.pass_("fixed")

    # Belt weatherstrip from the skin top to the frame foot.
    kit.flat(
        [
            (SKIN_X, BELT, Z0 + 0.05),
            (SKIN_X, BELT, Z1),
            (frame_x(BELT + 0.15), BELT + 0.15, Z1),
            (frame_x(BELT + 0.15), BELT + 0.15, Z0 + 0.05),
        ],
        lambda p: P.SEAL, res=2.5, region="door.belt",
    )

    # Hinges: painted leaves on the front edge with a knuckle each.
    kit.pass_("paint")
    for y in (17.48, 23.78):
        kit.box((SKIN_X - 0.3, y - 0.72, Z0 + 0.15), (SKIN_X, y + 0.72, Z0 + 2.75), P.PAINT["roll"])
        kit.box((SKIN_X - 0.55, y - 0.9, Z0 - 0.3), (SKIN_X - 0.05, y + 0.9, Z0 + 0.3), P.PAINT["side"])
    # Pull handle.
    kit.pass_("fixed")
    kit.box((SKIN_X - 0.42, 24.36, 0.4), (SKIN_X, 24.8, 3.6), P.HANDLE)

    # Mirror on the frame's front corner: arm, housing, glass facing rearward.
    kit.box((-19.2, 27.0, -14.9), (-17.2, 27.7, -13.6), P.MIRROR)
    kit.box((-21.78, 27.7, -14.8), (-18.26, 30.5, -12.72), P.MIRROR)
    kit.flat(
        [
            (-21.6, 27.9, -12.68),
            (-18.45, 27.9, -12.68),
            (-18.45, 30.3, -12.68),
            (-21.6, 30.3, -12.68),
        ],
        lambda p: P.MIRROR_GLASS, res=2.5, region="door.mirror_glass",
    )

    # Door card on the cabin side: armrest band, pull cup, speaker grille and map pocket drawn in.
    kit.flat(
        [
            (-17.2, BOTTOM + 0.3, Z1 - 0.2),
            (-17.2, BOTTOM + 0.3, Z0 + 0.2),
            (-17.2, BELT - 0.1, Z0 + 0.2),
            (-17.2, BELT - 0.1, Z1 - 0.2),
        ],
        door_card_paint, res=2.5, region="door.card",
    )
    kit.box((-16.5, 21.95, -10.2), (-17.2, 22.75, 3.4), P.DOOR_CARD_DARK)
