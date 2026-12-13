"""Scooter area assembly, measured profiles and Bedrock frame conversion."""

import copy
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

FRAME_EPSILON = 1e-9


class AreaCubes(dict):
    def __init__(self):
        super().__init__()
        self.assemblies = {}

    def merge(self, other):
        for bone, cubes in other.items():
            self.setdefault(bone, []).extend(cubes)
        for name, cubes in other.assemblies.items():
            self.assemblies.setdefault(name, []).extend(cubes)

    def add(self, bone, cube, assembly=None):
        self.setdefault(bone, []).append(cube)
        if assembly is not None:
            self.assemblies.setdefault(assembly, []).append(cube)


def _sub(a, b):
    return [x - y for x, y in zip(a, b)]


def _centroid(points):
    return [sum(p[i] for p in points) / len(points) for i in range(3)]


def box(lo, hi, uv_faces):
    return {"origin": list(lo), "size": _sub(hi, lo), "uv": copy.deepcopy(uv_faces)}


def _mirror_rotation(rotation):
    rx, ry, rz = rotation
    return [rx, -ry, -rz]


def mirror_to_game(bones):
    for bone in bones:
        bone["pivot"] = [-bone["pivot"][0], *bone["pivot"][1:]]
        if "rotation" in bone:
            bone["rotation"] = _mirror_rotation(bone["rotation"])
        for name, locator in bone.get("locators", {}).items():
            if isinstance(locator, dict):
                offset = locator["offset"]
                locator["offset"] = [-offset[0], *offset[1:]]
                if "rotation" in locator:
                    locator["rotation"] = _mirror_rotation(locator["rotation"])
            else:
                bone["locators"][name] = [-locator[0], *locator[1:]]
        for cube in bone.get("cubes", []):
            cube["origin"] = [-(cube["origin"][0]+cube["size"][0]), *cube["origin"][1:]]
            faces = cube["uv"]
            if "east" in faces and "west" in faces:
                faces["east"], faces["west"] = faces["west"], faces["east"]
            elif "east" in faces:
                faces["west"] = faces.pop("east")
            elif "west" in faces:
                faces["east"] = faces.pop("west")
            # On the device a side face runs U in the other direction than the generators assume (the plate text,
            # the seat masks and the hub link read mirrored). A negative U width flips each side face back.
            for name in ("north", "south", "east", "west"):
                if name not in faces:
                    continue
                face = faces[name]
                (u, v), (du, dv) = face["uv"], face["uv_size"]
                face["uv"] = [u + du, v]
                face["uv_size"] = [-du, dv]
            if "pivot" in cube:
                cube["pivot"] = [-cube["pivot"][0], *cube["pivot"][1:]]
            if "rotation" in cube:
                cube["rotation"] = _mirror_rotation(cube["rotation"])


def clamp(t):
    return max(0, min(1, t))


def smooth(points, x, column=1):
    i = 0
    while i < len(points)-2 and x > points[i+1][0]:
        i += 1
    a, b = points[i:i+2]
    prev, following = points[max(0,i-1)], points[min(len(points)-1,i+2)]
    t = clamp((x-a[0])/(b[0]-a[0]))
    ma = (b[column]-prev[column])/(b[0]-prev[0])
    mb = (following[column]-a[column])/(following[0]-a[0])
    return ((2*t**3-3*t*t+1)*a[column] + (t**3-2*t*t+t)*(b[0]-a[0])*ma
            + (-2*t**3+3*t*t)*b[column] + (t**3-t*t)*(b[0]-a[0])*mb)


def spline(points, steps, closed=False):
    result = []
    for i in range(len(points) if closed else len(points)-1):
        a,b = points[i],points[(i+1)%len(points)]
        c = points[(i-1)%len(points)] if closed else points[max(0,i-1)]
        d = points[(i+2)%len(points)] if closed else points[min(len(points)-1,i+2)]
        for k in range(steps):
            t = k/steps
            result.append(tuple((2*v+(-c[j]+b[j])*t+(2*c[j]-5*v+4*b[j]-d[j])*t*t
                          +(-c[j]+3*v-3*b[j]+d[j])*t**3)/2 for j,v in enumerate(a)))
    if not closed:
        result.append(points[-1])
    return result



def shield_z(x,y):
    D = load_tool("scooter_dims")
    rows = sorted((D.i2m(xi,yi)[1],D.i2m(xi,yi)[0]) for yi,xi in D.SHIELD_EDGE)
    u = clamp((y-D.SHIELD_RELIEF_Y)/D.SHIELD_RELIEF_HEIGHT)
    relief = D.SHIELD_RELIEF_MIN+(1-D.SHIELD_RELIEF_MIN)*u*u*(3-2*u)
    return (smooth(rows,y)-relief*(D.SHIELD_DEPTH_MIN+D.SHIELD_DEPTH_GAIN
            *math.exp(-((y-D.SHIELD_RELIEF_CROWN_Y)/D.SHIELD_RELIEF_HEIGHT)**2))
            *(1-(x/D.SHIELD_HALF_WIDTH)**2))
