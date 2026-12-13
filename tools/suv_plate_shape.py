"""Shared shape helpers for the SUV plate parts.

Only plain arithmetic, math.sqrt and math.hypot are used, never sin, cos or atan2. The prototype's kit.js
implements Python's hypot exactly, so the numbers stay bit for bit reproducible against the prototype the
pilot was approved from.
"""

import math

S2 = math.sqrt(2)
S3 = math.sqrt(3)
S6 = math.sqrt(6)
# cos of 0, 15, ..., 90 degrees.
COS15 = (1, (S6 + S2) / 4, S3 / 2, S2 / 2, 0.5, (S6 - S2) / 4, 0)

PI = math.pi
HALF_PI = PI / 2


def dir24(k):
    """[cos, sin] of k * 15 degrees."""
    m = k % 24
    q = m // 6
    r = m % 6
    c = COS15[r]
    s = COS15[6 - r]
    if q == 0:
        return (c, s)
    if q == 1:
        return (-s, c)
    if q == 2:
        return (-c, -s)
    return (s, -c)


def atan2a(y, x):
    """atan2 from a minimax polynomial (error under 1e-5 rad): plain arithmetic, unlike math.atan2."""
    ax = abs(x)
    ay = abs(y)
    if ax == 0 and ay == 0:
        return 0
    swap = ay > ax
    t = ax / ay if swap else ay / ax
    t2 = t * t
    a = t * (0.999866 + t2 * (-0.3302995 + t2 * (0.180141 + t2 * (-0.085133 + t2 * 0.0208351))))
    if swap:
        a = HALF_PI - a
    if x < 0:
        a = PI - a
    if y < 0:
        a = -a
    return a


def mix(a, b, t):
    return a + (b - a) * t


def monotone_curve(points, step):
    """Monotone cubic through side-elevation points [z, y] (z increasing).

    The first and last spans stay straight; every span is cut into pieces of about `step` px. Returns the
    dense polyline.
    """
    n = len(points)
    slopes = [(points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]) for i in range(n - 1)]
    tangents = []
    for i in range(n):
        if i == 0:
            tangents.append(slopes[0])
        elif i == n - 1:
            tangents.append(slopes[n - 2])
        else:
            before = slopes[i - 1]
            after = slopes[i]
            tangents.append((2 * before * after) / (before + after) if before * after > 0 else 0)
    tangents[1] = tangents[1] if slopes[0] * tangents[1] > 0 else 0
    out = [points[0]]
    for i in range(n - 1):
        z0, y0 = points[i]
        z1, y1 = points[i + 1]
        run = z1 - z0
        straight = i == 0 or i == n - 2
        pieces = 1 if straight else max(1, math.ceil(math.hypot(run, y1 - y0) / step))
        for j in range(1, pieces + 1):
            t = j / pieces
            if straight:
                out.append((z0 + run * t, y0 + (y1 - y0) * t))
                continue
            h00 = 2 * t * t * t - 3 * t * t + 1
            h10 = t * t * t - 2 * t * t + t
            h01 = -2 * t * t * t + 3 * t * t
            h11 = t * t * t - t * t
            out.append((z0 + run * t, h00 * y0 + h10 * run * tangents[i] + h01 * y1 + h11 * run * tangents[i + 1]))
    return out


def curve_normals(curve):
    """Unit normals at the vertices of a side-elevation polyline [z, y] that runs front to rear over an opening
    below it: each normal points away from the opening (up at the crown, forward on the front leg)."""
    seg = []
    for i in range(len(curve) - 1):
        dz = curve[i + 1][0] - curve[i][0]
        dy = curve[i + 1][1] - curve[i][1]
        length = math.hypot(dz, dy)
        seg.append((-dy / length, dz / length))
    normals = []
    for i in range(len(curve)):
        a = seg[max(0, i - 1)]
        b = seg[min(i, len(seg) - 1)]
        z = a[0] + b[0]
        y = a[1] + b[1]
        length = math.hypot(z, y)
        normals.append((z / length, y / length))
    return normals


def curve_y(curve, z):
    """y of a polyline [z, y] at z (clamped to its ends); the polyline must be monotone in z."""
    if z <= curve[0][0]:
        return curve[0][1]
    for i in range(len(curve) - 1):
        z0, y0 = curve[i]
        z1, y1 = curve[i + 1]
        if z <= z1:
            return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0)
    return curve[-1][1]


def nearest_index(curve, z):
    """Index of the polyline vertex closest to z."""
    best = 0
    for i in range(1, len(curve)):
        if abs(curve[i][0] - z) < abs(curve[best][0] - z):
            best = i
    return best


def plane_error(pts):
    """Largest distance of a polygon's points from its Newell plane."""
    n = (0, 0, 0)
    c = [0, 0, 0]
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        n = (n[0] + p[1] * q[2] - p[2] * q[1],
             n[1] + p[2] * q[0] - p[0] * q[2],
             n[2] + p[0] * q[1] - p[1] * q[0])
        c[0] += p[0] / len(pts)
        c[1] += p[1] / len(pts)
        c[2] += p[2] / len(pts)
    length = math.hypot(n[0], n[1], n[2])
    worst = 0
    for p in pts:
        e = abs(((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2]) / length)
        if e > worst:
            worst = e
    return worst


# Cheap integer hash in [0, 1) for texture noise.
HASH_M = 1000003


def hash2(i, j):
    a = ((i * 7919 + j * 104729) % HASH_M + HASH_M) % HASH_M
    b = (a * a + 12345) % HASH_M
    c = (b * 31337 + a) % HASH_M
    return (c % 1000) / 1000


# Offset between plates that would otherwise share a plane where their bleed margins overlap: the
# coplanar-faces rule (ADR 0255) needs at least 0.01 px.
COPLANAR_STEP = 0.02
