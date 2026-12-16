"""Main frame, side covers, rear housing and propeller."""

import math

from tool_loader import load_tool

kit = load_tool("bulldozer_kit")
layout = load_tool("bulldozer_layout")
panels = load_tool("smooth_panels")
AreaCubes = kit.AreaCubes
STEPS_8 = kit.STEPS_8
bar = kit.bar
both = kit.both
box = kit.box
disc = kit.disc
BELT_LINE = layout.BELT_LINE
CAB_FRONT = layout.CAB_FRONT
CAB_HALF = layout.CAB_HALF
CAB_REAR = layout.CAB_REAR
CAB_SILL = layout.CAB_SILL
DECK = layout.DECK
DOOR_DIAGONAL = layout.DOOR_DIAGONAL
DOOR_REAR = layout.DOOR_REAR
SIDE_FRONT = layout.SIDE_FRONT
TRACK_IN = layout.TRACK_IN
TRACK_OUT = layout.TRACK_OUT
loop_top = layout.loop_top

ALLOCATION: int = 713

COVER = (0.0, 12.4, 34.8, 4.6)  # x, y, z of its face, radius
PROP_PIVOT = [0.0, COVER[1], COVER[2] + 1.6]
THRUSTER = [0.0, COVER[1], COVER[2] + 1.4]


SIDE_IN, SIDE_OUT = TRACK_IN, TRACK_OUT - 1.2
SIDE_REAR = 37.1
TAIL_RADIUS = 5.0
TAIL_START = SIDE_REAR - TAIL_RADIUS
TAIL_BASE = 18.5
BEVEL = 3.0
FACE_CLEARANCE = 0.04
TIER_HEIGHT = 1.0
INNER_SKIN_THICKNESS = 0.4
SILL_CHORD_TOLERANCE = 0.16
# At (13.2, 24.0) the deck corner is only 0.241533 px from the lower chord.
OUTER_SKIN_THICKNESS = 0.24


def track_cover_bottom(z):
    return max(loop_top(z) + 1.6, TAIL_BASE)


def side_lower_curve():
    pitch = 0.05
    stations = (SIDE_FRONT + i * pitch for i in range(round((TAIL_START - SIDE_FRONT) / pitch)))
    samples = [(z, track_cover_bottom(z)) for z in stations]
    # Uniform angles keep sampling dense where the tangent approaches vertical.
    for i in range(181):
        angle = math.radians(i / 2)
        samples.append((TAIL_START + TAIL_RADIUS * math.sin(angle),
                        TAIL_BASE + TAIL_RADIUS * (1 - math.cos(angle))))
    return panels.simplify(samples, 0.06)


def raised_curve(curve, rise):
    return [(z, y + rise) for z, y in curve]


def cover_plates(outline, thickness, x0, x1, color):
    plates = panels.outline_plates(outline, thickness, panels.Span(x0, x1), "zy", "y")
    return kit.painted(plates, color)


def dark_ribbon(line, x1):
    z0, y0 = line[0]
    z1, y1 = line[1]
    dz, dy = z1 - z0, y1 - y0
    # Round the setback outward to the cube grid so the slanted end stays behind SIDE_FRONT.
    setback = math.ceil(1000 * TIER_HEIGHT * dy / math.hypot(dz, dy)) / 1000
    front = (z0 + setback, y0 + setback * dy / dz)
    rear_z, rear_y = line[-1]
    # The nearly vertical chords run into the rear face at the next tier's height.
    path = [(rear_z, rear_y + TIER_HEIGHT), *reversed(line[1:]), front]
    plates = panels.edge_plates(path, TIER_HEIGHT, panels.Span(SIDE_IN, x1), "zy")
    # Only the part behind the cab shares a rear plane with the housing.
    width, height, depth = plates[0].size
    plates[0] = plates[0]._replace(size=(width, height, depth - FACE_CLEARANCE))
    return kit.painted(plates, "yellow_dark") + [
        box(CAB_HALF, rear_y, rear_z - FACE_CLEARANCE, x1, rear_y + height, rear_z, "yellow_dark"),
        box(SIDE_IN, y0, z0, x1, y0 + TIER_HEIGHT, front[0], "yellow_dark"),
    ]


def inner_skin(lower):
    # The sill cuts the skin into runs on either side of the sprocket arch.
    # Inset the inner face where the dark plates rise into the yellow skin.
    run = [(SIDE_FRONT, CAB_SILL)]
    cubes = []
    for (z0, y0), (z1, y1) in zip(lower, lower[1:]):
        if y0 < CAB_SILL:
            run.append((z0, y0))
        if (y0 < CAB_SILL) != (y1 < CAB_SILL):
            intersection = (z0 + (z1 - z0) * (CAB_SILL - y0) / (y1 - y0), CAB_SILL)
            if y0 < CAB_SILL:
                # Merge the short rear tip into its preceding chord so a 0.4 px plate fits.
                if math.dist(run[-1], intersection) < SILL_CHORD_TOLERANCE:
                    run.pop()
                inner = SIDE_IN + FACE_CLEARANCE
                skin = cover_plates(run + [intersection], INNER_SKIN_THICKNESS, inner, CAB_HALF, "yellow")
                # The acute corners trim the sloping plates short of the sill. Extend
                # the end strips into the band, which conceals their square bottoms.
                strips = [cube for cube in skin if not cube.get("rotation")]
                first, last = strips[0], strips[-1]
                start = round(run[0][0], 3)
                first["size"][2] = round(first["origin"][2] + first["size"][2] - start, 3)
                first["origin"][2] = start
                last["size"][2] = round(intersection[0] - last["origin"][2], 3)
                cubes += skin
            run = [intersection]
    return cubes


def outer_skin(lower):
    (z0, y0), (z1, y1) = DOOR_DIAGONAL
    diagonal_run = (z1 - z0) / (y1 - y0)
    deck_top = DECK - 0.5
    bevel_bottom = BELT_LINE - BEVEL
    bevel_join = z0 + (bevel_bottom + 0.5 - y0) * diagonal_run
    top = [(SIDE_REAR, bevel_bottom), (bevel_join, bevel_bottom), (z0, deck_top), (SIDE_FRONT, deck_top)]
    return cover_plates(lower + top, OUTER_SKIN_THICKNESS, CAB_HALF, SIDE_OUT, "yellow")


def side_covers():
    lower = side_lower_curve()
    skin_bottom = raised_curve(lower, 2 * TIER_HEIGHT)
    return (dark_ribbon(lower, SIDE_OUT - 2)
            + dark_ribbon(raised_curve(lower, TIER_HEIGHT), SIDE_OUT - 1)
            + inner_skin(skin_bottom) + outer_skin(skin_bottom))


def build() -> AreaCubes:
    body = []
    body.append(box(-7.2, 5.4, -14.0, 7.2, 15.0, 34.4, "yellow_dark"))  # 358 mm ground clearance
    # Behind the sprocket the frame narrows, so from the side the space under the rear housing reads as
    # deep shadow rather than a wall.
    REAR_FRAME_Z, REAR_FRAME_HALF = 28.0, 6.0
    body.append(box(-TRACK_IN, 5.4, 8.0, TRACK_IN, 15.0, REAR_FRAME_Z, "yellow_dark"))
    # Seen from behind, the frame between the final drives is dark and set in under the rear housing.
    body.append(box(-REAR_FRAME_HALF, 5.4, 34.4, REAR_FRAME_HALF, 18.4, 34.8, "under"))
    body.append(box(-TRACK_IN + 0.2, 15.0, 7.4, TRACK_IN - 0.2, 18.4, REAR_FRAME_Z, "yellow"))
    body.append(box(-REAR_FRAME_HALF, 15.0, REAR_FRAME_Z, REAR_FRAME_HALF, 18.4, 34.4, "yellow"))
    body.append(box(-TRACK_IN + 0.2, 18.4, 7.4, TRACK_IN - 0.2, CAB_SILL, REAR_FRAME_Z, "yellow"))
    body.append(box(-REAR_FRAME_HALF, 18.4, REAR_FRAME_Z, REAR_FRAME_HALF, CAB_SILL, 33.0, "yellow"))
    # Side bodies over the tracks. Their lower edge follows the track's slope up to the sprocket and
    # arches over it with a little clearance, and the body is cut back into a dark recess under that
    # edge. In front of the door they stop at the deck; behind the door they rise to the window line,
    # with a front edge that leans back from the door's lower rear corner.
    STEP_MESH_PITCH = 1.0
    STEP_MESH_BAR = 0.4
    STEP_MESH_FRAME = 0.5

    def step_mesh(x0, z0, x1, z1):
        ix0, ix1 = x0 + STEP_MESH_FRAME, x1 - STEP_MESH_FRAME
        iz0, iz1 = z0 + STEP_MESH_FRAME, z1 - STEP_MESH_FRAME
        # Each layer has its own height so the crossed bars share no visible coplanar faces.
        backing_top, lower_top, top = DECK + 0.05, DECK + 0.15, DECK + 0.25
        half = STEP_MESH_BAR / 2

        def bar_centers(lo, hi):
            # Center the run of bars so the first and last cells match.
            n = int((hi - lo - STEP_MESH_BAR) // STEP_MESH_PITCH) + 1
            start = lo + (hi - lo - (n - 1) * STEP_MESH_PITCH) / 2
            for i in range(n):
                yield start + i * STEP_MESH_PITCH

        return [
            box(x0, DECK, z0, x1, top, iz0, "yellow"),
            box(x0, DECK, iz1, x1, top, z1, "yellow"),
            box(x0, DECK, iz0, ix0, top, iz1, "yellow"),
            box(ix1, DECK, iz0, x1, top, iz1, "yellow"),
            box(ix0, DECK, iz0, ix1, backing_top, iz1, "hole"),
            *(box(x - half, backing_top, iz0, x + half, lower_top, iz1, "yellow") for x in bar_centers(ix0, ix1)),
            *(box(ix0, lower_top, z - half, ix1, top, z + half, "yellow") for z in bar_centers(iz0, iz1)),
        ]

    side = side_covers()
    z = SIDE_FRONT
    while z + 0.25 < REAR_FRAME_Z:
        zm = z + 0.25
        # Sink the recess under the lip, with its inner face offset from the yellow tiers.
        side.append(box(SIDE_IN - FACE_CLEARANCE, loop_top(zm) - 0.2, z + FACE_CLEARANCE,
                        SIDE_IN + 1.2, track_cover_bottom(zm) + 0.5, z + 0.5 + FACE_CLEARANCE, "under"))
        z += 0.5
    # The upper skin overlaps the tapered front closure, hiding its clipped upper edge.
    bevel_front = DOOR_DIAGONAL[0][0] + (BELT_LINE - BEVEL - DECK) / (BELT_LINE - DECK) * (DOOR_REAR - DOOR_DIAGONAL[0][0])
    bevel_run = SIDE_OUT - CAB_HALF - 1.0
    bevel_length = math.hypot(bevel_run, BEVEL)
    bevel_thickness = 0.4
    bevel_angle = math.degrees(math.atan2(BEVEL, bevel_run))
    # Offset the center inward so the outer face meets the original upper and lower edges.
    bevel_x = SIDE_OUT - bevel_run / 2 - bevel_thickness / 2 * BEVEL / bevel_length
    bevel_y = BELT_LINE - BEVEL / 2 - bevel_thickness / 2 * bevel_run / bevel_length
    side.append(box(bevel_x - bevel_length / 2, bevel_y - bevel_thickness / 2, bevel_front,
                    bevel_x + bevel_length / 2, bevel_y + bevel_thickness / 2, SIDE_REAR, "yellow",
                    [0, 0, -round(bevel_angle, 3)], [bevel_x, bevel_y, (bevel_front + SIDE_REAR) / 2]))
    side.append(box(CAB_HALF, BELT_LINE - bevel_thickness, DOOR_REAR,
                    CAB_HALF + 1.0, BELT_LINE, SIDE_REAR, "yellow"))
    # Coplanar strips clip the panel to the bevel without introducing steps on its face.
    # Their upper ends sit inside the upper skin; Bedrock cubes cannot form a trapezoid.
    front_panel_pitch = 0.1
    front_panel_thickness = 0.4
    front_panel_count = round((SIDE_OUT - CAB_HALF) / front_panel_pitch)
    for i in range(front_panel_count):
        x0 = CAB_HALF + i * front_panel_pitch
        x1 = CAB_HALF + (i + 1) * front_panel_pitch
        top = BELT_LINE - max(0.0, (x0 + x1) / 2 - CAB_HALF - 1.0) * BEVEL / bevel_run - 0.1
        top_z = DOOR_DIAGONAL[0][0] + (top - DECK) / (BELT_LINE - DECK) * (DOOR_REAR - DOOR_DIAGONAL[0][0])
        side.append(bar(DOOR_DIAGONAL[0], (top_z, top), x0, x1,
                        front_panel_thickness, "yellow", offset=-front_panel_thickness / 2))
    # Panel seams and bolt heads on the rear side panel; dark-backed steel mesh beside the cab front.
    side += [box(SIDE_OUT, 24.4, 23.6, SIDE_OUT + 0.1, BELT_LINE - BEVEL, 23.9, "yellow_dark"),
             box(SIDE_OUT, 27.0, 16.8, SIDE_OUT + 0.1, 27.3, 36.6, "yellow_dark"),
             box(SIDE_IN, DECK - 0.4, SIDE_FRONT - 0.6, SIDE_OUT + 0.3, DECK, CAB_FRONT, "yellow_dark")]
    for bz, by in ((18.0, 28.8), (22.6, 28.8), (25.0, 28.8), (35.6, 28.8), (25.0, 25.6), (35.6, 25.6), (30.0, 22.4)):
        side.append(box(SIDE_OUT, by - 0.25, bz - 0.25, SIDE_OUT + 0.15, by + 0.25, bz + 0.25, "bolt"))
    # A flat rear closure follows the bevel's top edge and covers the exposed stepped end.
    # Adjacent strips form one plane; their small height changes are hidden by the upper skin.
    rear_panel_pitch = 0.1
    rear_panel_count = round((SIDE_OUT - CAB_HALF) / rear_panel_pitch)
    for i in range(rear_panel_count):
        x0 = CAB_HALF + i * rear_panel_pitch
        x1 = CAB_HALF + (i + 1) * rear_panel_pitch
        top = BELT_LINE - max(0.0, (x0 + x1) / 2 - CAB_HALF - 1.0) * BEVEL / bevel_run - 0.1
        side.append(box(x0, DECK, SIDE_REAR, x1, top, SIDE_REAR + 0.4, "yellow"))
    side += step_mesh(CAB_HALF + 0.2, SIDE_FRONT, SIDE_OUT - 0.3, DOOR_DIAGONAL[0][0] - 0.2)
    side.append(box(CAB_HALF, BELT_LINE, 17.2, CAB_HALF + 0.8, BELT_LINE + 0.3, 36.4, "yellow_dark"))  # ledge
    body += both(side)
    # Rear housing under the back of the cab
    body.append(box(-CAB_HALF, CAB_SILL, CAB_REAR, CAB_HALF, BELT_LINE, 37.1, "yellow"))
    body.append(box(-CAB_HALF + 0.6, 26.0, 37.1, CAB_HALF - 0.6, 31.8, 37.4, "yellow_dark"))
    body += both([box(8.6, 28.2, 37.1, 11.0, 30.8, 37.7, "red"),
                  box(8.6, 26.8, 37.1, 11.0, 28.0, 37.6, "amber")])
    # A vertical grab rail at the right rear corner, and at the left a stepped handhold: a rail with
    # rungs that step out from the panel, for climbing to the cab from behind.
    body += [box(11.6, 24.6, 37.9, 12.2, 36.6, 38.5, "black"),
             box(11.6, 36.0, 36.2, 12.2, 36.6, 38.5, "black"),
             box(11.6, 25.0, 36.2, 12.2, 25.6, 38.5, "black")]
    for x in (-15.6, -12.2):
        body.append(box(x - 0.3, 22.4, 38.1, x + 0.3, 35.0, 38.6, "yellow_dark"))
        for ys in (23.2, 35.0):
            body.append(box(x - 0.3, ys - 0.5, 37.1, x + 0.3, ys, 38.6, "yellow_dark"))
    for i, ys in enumerate((24.6, 27.2, 29.8, 32.4)):
        body.append(box(-15.6, ys, 37.6 + 0.2 * i, -12.2, ys + 0.5, 38.6 + 0.2 * i, "yellow_dark"))
    # A pipe across the middle of the rear panel on three clamps
    body.append(box(-7.4, 30.2, 37.5, 7.4, 31.0, 38.3, "steel"))
    for x in (-6.4, 0.0, 6.4):
        body.append(box(x - 0.4, 29.8, 37.1, x + 0.4, 31.4, 38.5, "yellow_dark"))
    # Between the tracks at the back: the big round bolted cover of the steering and final drive case,
    # and under it a cross member carrying the drawbar.
    body += disc("z", 0.0, COVER[1], COVER[2], COVER[3], 0.6, "yellow_dark")
    body += disc("z", 0.0, COVER[1], COVER[2] + 0.6, COVER[3] * 0.62, 0.4, "yellow")
    body += disc("z", 0.0, COVER[1], COVER[2] + 1.0, COVER[3] * 0.25, 0.4, "yellow_dark", STEPS_8)
    for i in range(12):
        a = 2 * math.pi * i / 12
        bx, by = COVER[3] * 0.82 * math.cos(a), COVER[1] + COVER[3] * 0.82 * math.sin(a)
        body.append(box(bx - 0.25, by - 0.25, COVER[2] + 0.6, bx + 0.25, by + 0.25, COVER[2] + 0.85, "bolt"))
    body.append(box(-REAR_FRAME_HALF, 5.4, 34.4, REAR_FRAME_HALF, 7.6, 36.4, "yellow_dark"))
    body.append(box(-2.6, 5.0, 36.4, 2.6, 7.4, 38.0, "yellow_dark"))  # drawbar
    body.append(box(-1.2, 5.6, 38.0, 1.2, 6.8, 38.6, "frame"))
    # Under water a bronze four-blade propeller comes out of the cover and turns (the owner's
    # request); in flight blue particles stream from the cover's thruster locator instead.
    propeller = [*disc("z", 0.0, COVER[1], COVER[2] + 1.0, 1.2, 1.4, "bronze", STEPS_8)]
    for k in range(4):
        propeller.append(box(-0.5, COVER[1], COVER[2] + 1.4, 0.5, COVER[1] + 4.0, COVER[2] + 1.8, "bronze",
                             [0, 18, 45 + 90 * k], PROP_PIVOT))
    return AreaCubes(body=body, propeller=propeller)
