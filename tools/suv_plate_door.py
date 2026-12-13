"""One hinged door in the left-hand build frame, including both faces of the opening."""

from math import floor, hypot

import suv_plate_dims as D
import suv_plate_palette as P
from suv_plate_palette import PAINT as C


def on_glass_plane(points):
    return [(D.glass_x(y), y, z) for z, y in points]


def build_door(kit, corner):
    rear = corner.startswith("r")
    bone = "door_" + corner
    kit.group(bone)
    kit.assembly("doors_" + corner)
    a = D.DOOR_PIVOTS[bone][2]
    opening = D.DOOR_OUTLINES[bone]
    low = opening[0][1]
    b, top = opening[3 if rear else 2]
    handle = D.DOOR_HANDLES[rear]
    belt = D.DOOR_BELT
    prefix = "doors.rear." if rear else "doors.front."

    def plate(name, points, layer, paint, *, res=3, **opts):
        kit.flat(points, paint if callable(paint) else lambda p: paint,
                 pass_=layer, region=prefix + name, res=res, margin=0, **opts)

    def box(bounds, color):
        kit.region("doors.solid." + "_".join(map(str, color)))
        kit.box(*bounds, color)

    outline = (*opening[:3 if rear else 2], (b, belt), (a, belt))
    skin = [(D.DOOR_SKIN_X, y, z) for z, y in outline]
    card = [(D.DOOR_CARD_X, y, z) for z, y in outline]

    def skin_art(point):
        _, y, z = point
        if min(z - a, b - z, y - low) < 0.28:
            return C["seam"]
        if hypot((z - handle) / 1.85, (y - D.DOOR_HANDLE_Y) / 0.86) < 1:
            return C["roll"] if y < D.DOOR_HANDLE_Y else C["shadow"]
        if y > 26.25:
            return C["roll"]
        if y < low + 0.7:
            return C["lower"]
        return C["side"]

    def card_art(point):
        _, y, z = point
        if y > 26.2:
            return P.DOOR_CARD_HI
        if hypot(z - a - 3.3, y - 17.8) < 1.6:
            return P.DOOR_CARD_DARK if (floor(z * 4) + floor(y * 4)) % 2 == 0 else P.DOOR_CARD
        if a + 4 < z < b - 1 and 21.6 < y < 22.7:
            return P.DOOR_CARD_HI if y > 22.4 else P.DOOR_CARD_DARK
        if y < 16.4 and a + 6 < z < b - 1:
            return P.DOOR_CARD_HI if y > 16.1 else P.DOOR_CARD_DARK
        return P.DOOR_CARD

    plate("skin", skin, "paint", skin_art)
    plate("card", card[::-1], "fixed", card_art)
    for i in range(len(skin)):
        j = (i + 1) % len(skin)
        plate(f"edge.{i}", [skin[i], skin[j], card[j], card[i]], "paint",
              C["roll"] if i == len(skin) - 2 else C["shadow"], thick=0.08)

    outer = [(a, belt), opening[-1 if rear else -2], (b, top), (b, belt)]
    pane = D.DOOR_PANES[rear]
    seal = [(z + (-0.29 if i < 2 else 0.29), y + (-0.26 if i in (0, 3) else 0.26))
            for i, (z, y) in enumerate(pane)]
    # Separate bleed faces at the mitres without moving their shared vertices.
    for i in range(4):
        j = (i + 1) % 4
        plate(f"frame.{i}", on_glass_plane([outer[i], outer[j], seal[j], seal[i]]),
              "paint", C["side"], thick=0.16 if i % 2 else 0.14)
        plate(f"seal.{i}", on_glass_plane([seal[i], seal[j], pane[j], pane[i]]),
              "fixed", P.SEAL, thick=0.24 if i % 2 else 0.2)
    plate("glass", on_glass_plane(pane), "glass", P.GLASS, res=1, bleed=0.45, thick=0.04)
    if rear:
        plate("divider", on_glass_plane(D.DOOR_DIVIDER), "fixed", P.SEAL, thick=0.1)

    kit.pass_("paint")
    for y in D.DOOR_HINGES[rear]:
        box(D.door_hinge_bounds(a, y), C["side"])

        def leaf_art(point, y=y):
            _, h, z = point
            if abs(h - y) < 0.18 and min(abs(z - a - 1.13), abs(z - a - 2.51)) < 0.18:
                return C["crease"]
            return C["lower"] if h < y - 0.3 else C["roll"]

        leaf = [(-18.13, y + dy, a + dz) for dz, dy in D.DOOR_HINGE_LEAF]
        plate(f"leaf.{y}", leaf, "paint", leaf_art, thick=0.24)
    kit.pass_("fixed")
    box(D.door_handle_bounds(handle), P.HANDLE)
    if not rear:
        box(D.MIRROR_ARM, P.MIRROR)
        box(D.MIRROR_CASE, P.MIRROR)
        plate("mirror", [(x, y, D.MIRROR_FACE_Z) for x, y in D.MIRROR_FACE], "fixed", P.MIRROR_GLASS)
