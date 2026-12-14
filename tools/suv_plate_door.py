"""One hinged door in the left-hand build frame, including both faces of the opening."""

from math import floor, hypot

from plate_edges import edge_bar
from plate_kit import add, cross, dot, length, mul, norm, sub
import suv_plate_dims as D
import suv_plate_palette as P
from suv_plate_palette import PAINT as C


def on_glass_plane(points):
    return [(D.glass_x(y), y, z) for z, y in points]


# The glass alpha cutout recedes up to 0.20 px inside the pane.
SEAL_IN = -0.20
SEAL_OUT = 0.08
MARGIN = 0.02
FRONT_BELT_TRIM = 0.7


def corner_angle(pane, i):
    a = norm(sub(pane[i-1], pane[i]))
    b = norm(sub(pane[(i+1) % 4], pane[i]))
    return dot(a, b), length(cross(a, b))


def seal_extension(angle, low, high):
    cosine, sine = angle
    # The mitre projects by offset * cot(angle/2). At the square end of
    # the bar, the neighbouring side sees extension * sin - offset * cos.
    cot = (1 + cosine) / sine
    limit = (SEAL_OUT + MARGIN + min(low * cosine, high * cosine)) / sine
    if limit < min(high, SEAL_OUT - MARGIN) * cot:
        return None
    return min(high * cot, limit)


def seal(kit, region, a, b, outward, angles, thick):
    # At the acute hinge corner a full-width end would stick through the
    # adjacent seal. Split lengthwise so the inner strip can stop sooner.
    cuts = [SEAL_IN, SEAL_OUT]
    acute = max(angles)
    if seal_extension(acute, *cuts) is None:
        # Solve the two extension limits for the shared strip boundary.
        c, _ = acute
        cap = SEAL_OUT + MARGIN
        lower = ((SEAL_OUT - MARGIN) * (1 + c) - cap) / c
        upper = (cap + SEAL_IN * c) / (1 + c)
        if lower > upper:
            raise ValueError(f"{region} cannot close the mitre with two strips")
        cuts.insert(1, (lower + upper) / 2)
    for k, (low, high) in enumerate(zip(cuts, cuts[1:])):
        extensions = tuple(seal_extension(angle, low, high) for angle in angles)
        if None in extensions:
            raise ValueError(f"{region} cannot close the mitre within the seal band")
        offset = mul(outward, low)
        edge_bar(kit, add(b, offset), add(a, offset), outward, high - low,
                 lambda p: P.SEAL, extend=extensions, region=region + (".outer" if k else ""),
                 pass_="fixed", res=3, thick=thick)


def window(kit, prefix, outer, pane, rear):
    normal = norm(cross(sub(outer[1], outer[0]), sub(outer[3], outer[0])))
    corners = [corner_angle(pane, i) for i in range(4)]
    if any(sine <= 0 for _, sine in corners):
        raise ValueError(f"{prefix}degenerate pane corner")
    for i, a in enumerate(outer):
        j = (i + 1) % 4
        b = outer[j]
        inward = norm(cross(normal, sub(b, a)))
        outward = norm(cross(sub(pane[j], pane[i]), normal))
        # Project both ends onto the pane normal in the glass plane. The
        # offset varies linearly, so these bound the entire inner edge.
        near, far = sorted(dot(sub(p, pane[i]), outward) for p in (a, b))
        scale = -dot(inward, outward)
        mid = (SEAL_IN + SEAL_OUT) / 2
        taper = far - near
        double = taper > SEAL_OUT - SEAL_IN - 2 * MARGIN
        if scale <= 0 or near <= SEAL_OUT:
            raise ValueError(f"{prefix}frame.{i} cannot cover the pane edge")
        width = (near + (0 if double else taper / 2) - mid) / scale
        if not rear and i == 0:
            # Reach the trimmed belt end at the foot of the rake.
            belt = norm(sub(outer[3], a))
            width = max(width, FRONT_BELT_TRIM * dot(belt, inward))
        if not rear and i == 3:
            # Stop the belt inside the raked upright at the hinge.
            b = add(b, mul(norm(sub(a, b)), FRONT_BELT_TRIM))
        edge_bar(kit, a, b, inward, width, lambda p: C["side"], res=3,
                 region=prefix + f"frame.{i}", pass_="paint", thick=0.16 if i % 2 else 0.14)

        a, b = pane[i], pane[j]
        angles = corners[j], corners[i]  # Reversed pane edge keeps the frame winding.
        if double:
            # Follow the pane from the middle of the rubber to the widest
            # gap, overlapping the outline bar and both adjoining frames.
            end = mid + taper + MARGIN
            if end >= near:
                raise ValueError(f"{prefix}frame.{i}.inner would cross the outline")
            extend = tuple((max(mid * c, end * c) + MARGIN) / s for c, s in angles)
            offset = mul(outward, mid)
            edge_bar(kit, add(b, offset), add(a, offset), outward, end - mid, lambda p: C["side"],
                     extend=extend, region=prefix + f"frame.{i}.inner",
                     pass_="paint", res=3, thick=0.1)
        seal(kit, prefix + f"seal.{i}", a, b, outward, angles, 0.24 if i % 2 else 0.2)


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
    window(kit, prefix, on_glass_plane(outer), on_glass_plane(pane), rear)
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
