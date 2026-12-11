"""Stage 1 SUV geometry, before the part 8 atlas.

The extra cube keys retain snapshot groups and mark cutout cubes whose alpha
must survive every pass. Zero-area UV placeholders share (0, 0) for plain
opaque colours and identify the snapshot cube and face slot for other regions.
"""
import argparse
import sys
from collections import defaultdict
from collections.abc import Mapping
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cube_reduce
import suv_snapshot
from cube_tilt import cube_matrix
from face_cull import CullPolicy, cull_buried_faces, union_covered_faces
from texture_io import Outputs

WHEELS = ("wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr")
DOORS = ("door_fl", "door_fr", "door_rl", "door_rr")
BONES = ("root", "body", *WHEELS, *DOORS, "headlights", "seat_0", "seat_1", "seat_2", "seat_3", "exhaust")
# Spike faces px nx py ny pz nz. Mirroring x puts the spike +x face on the game minimum x
# side, which Bedrock calls east (ADR 0259).
SIDES = ("east", "west", "up", "down", "south", "north")
PLAIN_BODY = ["root", "body"]
FLOOR_PLATE_MAX_Y = 11  # The three skid panel undersides sit at y = 10.
ROOF_MIN_Y = 36.5  # Includes the slightly pitched hardtop, rails and ribs.
PLATE_THICKNESS = 0.5  # Skid panels are 0.45 px thick.
MIN_FLOOR_SPAN = 2  # Narrow rods and strips run alongside the broad skid plates.
DOWNWARD_COSINE = 0.9  # Allow the roof pitch.
LINER_MATERIAL = (0x232629, 0.88)  # The export has no part names for the liners.
POLICY = CullPolicy(("headlights",), lambda bone, cube: not cube["cutout"],
                    protected_cube=lambda bone, cube: cube["cutout"])
FIXTURE = Path(__file__).resolve().parents[1] / "tests/tools/fixtures/suv-reduce-report.json"


class Reduced(NamedTuple):
    geometry: dict
    report: cube_reduce.ReduceReport
    index_map: list[list[int]]


def _downward_plate(cube, side):
    return (side == "down" and cube["groups"] == PLAIN_BODY and not cube["cutout"]
            and min(cube["size"]) <= PLATE_THICKNESS
            and cube_matrix(cube.get("rotation", (0, 0, 0)))[1][1] > DOWNWARD_COSINE)


def _ground_plate(cube, side):
    if not _downward_plate(cube, side):
        return False
    width, height, depth = cube["size"]
    # Snapshot rotations pivot at the centre, so only the local y offset contributes.
    cosine = cube_matrix(cube.get("rotation", (0, 0, 0)))[1][1]
    bottom = cube["origin"][1] + height * (1 - cosine) / 2
    return min(width, depth) >= MIN_FLOOR_SPAN and bottom <= FLOOR_PLATE_MAX_Y


def _roof(cube, side):
    return (_downward_plate(cube, side)
            and cube["origin"][1] + cube["size"][1] / 2 >= ROOF_MIN_Y)


HIDDEN_FACE_RULES: Mapping[str, cube_reduce.FaceRule] = {
    "ground_plate_underside": _ground_plate,
    "roof_underside": _roof,
    "wheel_interior": lambda cube, side: (not cube["cutout"] and cube["groups"][-1] in WHEELS
                                         and side in cube.get("_covered", ())),
    "wheel_well_liner": lambda cube, side: (not cube["cutout"] and cube["groups"] == PLAIN_BODY
                                           and side in cube.get("_covered", ())),
}


def _liner(cube):
    return all(tuple(f["material"][:2]) == LINER_MATERIAL and f["material"][-1] is None
               for f in cube["uv"].values())


def _mark_coverage(bone, cubes):
    if bone != "body" and bone not in WHEELS:
        return
    opaque = [i for i, cube in enumerate(cubes) if not cube["cutout"]
              and min(cube["size"]) > 0 and (bone in WHEELS or cube["groups"] == PLAIN_BODY)]
    targets = opaque if bone in WHEELS else [i for i in opaque if _liner(cubes[i])]
    for i, sides in union_covered_faces(cubes, targets, opaque, POLICY.epsilon):
        if sides:
            cubes[i]["_covered"] = sides


def geometry(snapshot):
    bones = {}
    for name in BONES:
        bone = {"name": name, "pivot": list(suv_snapshot.to_game_point(snapshot.pivots[name]))}
        if name != "root":
            bone["parent"] = "root" if name == "body" or name in WHEELS else "body"
        bones[name] = bone
    for source in snapshot.cubes:
        cube = suv_snapshot.to_game_cube(source)
        uv = {}
        cutout = False
        for slot, face in enumerate(source.faces):
            if face is None:
                continue
            alpha = face.transparent or face.alpha_test > 0 or face.opacity < 1
            cutout |= alpha
            uv[SIDES[slot]] = {"uv": [source.index, slot] if alpha or face.map else [0, 0],
                               "uv_size": [0, 0], "material": list(face[1:-1])}
        cube.update(groups=list(source.groups), cutout=cutout, uv=uv, _snapshot=source.index)
        bones[source.bone].setdefault("cubes", []).append(cube)
    for name, bone in bones.items():
        _mark_coverage(name, bone.get("cubes", []))
    return {"description": {"identifier": "geometry.yasu_ride.suv"}, "bones": list(bones.values())}


def _counts(cubes):
    return len(cubes), sum(len(cube["uv"]) for cube in cubes)


def _change(before, after):
    return dict(cubes_before=before[0], cubes_after=after[0], faces_before=before[1], faces_after=after[1])


def _cull_with_sources(single):
    witnesses = defaultdict(set)
    cull = cull_buried_faces(single, POLICY, on_buried=lambda _, i, side, j: witnesses[i].add(j))
    survivors = cull.geometry["bones"][0].get("cubes", [])
    sources = [[cube.pop("_snapshot")] for cube in survivors]
    for cube in survivors:
        cube.pop("_covered", None)
    # A fully buried snapshot part belongs to the surviving cube that hid
    # all its faces. The cull records the actual witness before deleting it.
    for (name, i), destination in cull.index_map.items():
        if destination is None:
            owners = witnesses[i]
            if len(owners) != 1 or (destination := cull.index_map[name, next(iter(owners))]) is None:
                raise ValueError(f"{name} cube {i} has no single surviving occluder")
            sources[destination].append(single["bones"][0]["cubes"][i]["_snapshot"])
    return cull.geometry, sources


def reduce_with_statistics(snapshot):
    model = geometry(snapshot)
    statistics = {}
    index_map = []
    for pos, bone in enumerate(model["bones"]):
        cubes = bone.get("cubes", [])
        before = current = _counts(cubes)
        single = {"description": model["description"], "bones": [bone]}
        by_rule = {}
        for name, rule in HIDDEN_FACE_RULES.items():
            single, report = cube_reduce.drop_hidden_faces(single, {name: rule})
            after = (report.cubes_after, report.faces_after)
            by_rule[name] = _change(current, after)
            current = after
        if current[0] != before[0]:
            raise ValueError(f"{bone['name']} lost a whole cube without a provenance witness")
        culled, sources = _cull_with_sources(single)
        after = _counts(culled["bones"][0].get("cubes", []))
        by_rule["buried"] = _change(current, after)
        merged, report, groups = cube_reduce.merge_coplanar_cubes(culled, POLICY)
        current = (report.cubes_after, report.faces_after)
        by_rule["merge"] = _change(after, current)
        index_map.extend(sorted(j for i in group for j in sources[i]) for group in groups)
        model["bones"][pos] = merged["bones"][0]
        statistics[bone["name"]] = dict(**_change(before, current), by_rule=by_rule)
    metrics = ("cubes_before", "cubes_after", "faces_before", "faces_after")
    total = {k: sum(b[k] for b in statistics.values()) for k in metrics}
    drops = {}
    for rule in (*HIDDEN_FACE_RULES, "buried", "merge"):
        counts = [bone["by_rule"][rule] for bone in statistics.values()]
        unit = "cubes" if rule == "merge" else "faces"
        drops[rule] = sum(row[unit + "_before"] - row[unit + "_after"] for row in counts)
    report = cube_reduce.ReduceReport(**total, by_rule=drops)
    return Reduced(model, report, index_map), {"total": report._asdict(), "bones": statistics}


def reduce(snapshot: suv_snapshot.Snapshot) -> Reduced:
    return reduce_with_statistics(snapshot)[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    outputs = Outputs(parser.parse_args().check)
    _, statistics = reduce_with_statistics(suv_snapshot.load())
    outputs.fixture_json(FIXTURE, statistics)
    outputs.finish("Stale SUV reduction report")


if __name__ == "__main__":
    main()
