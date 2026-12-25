"""Generate the dev-only cutout probe atlas without image dependencies."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import png_codec


WIDTH, HEIGHT = 256, 160
PLATE = (216, 176, 124)
DISC = (154, 166, 174)
WATER = (74, 170, 180)
FLOOR = (190, 158, 118)
OUTPUT = (
    Path(__file__).resolve().parents[1]
    / "packs/yasu_ride_test_rp/textures/entity/yasu_ride_test/cutout_probe.png"
)


def pixel(x, y):
    if y < 128:
        dx, dy = (x % 128) + 0.5 - 64, y + 0.5 - 64
        circle = dx * dx + dy * dy <= 60 * 60
        if x < 128:
            # The rounded hole leaves enough material to inspect both edges.
            qx, qy = max(abs(dx) - 20, 0), max(abs(dy) - 30, 0)
            hole = qx * qx + qy * qy <= 8 * 8
            return (*PLATE, 255 if circle and not hole else 0)
        return (*DISC, 255 if circle else 0)
    if x < 64:
        return (*WATER, 140)
    if x < 128:
        return (*FLOOR, 255)
    return (*PLATE, 0)


def main():
    # Constant region RGB extends through alpha zero to avoid filtering halos.
    rgba = bytes(channel for y in range(HEIGHT) for x in range(WIDTH) for channel in pixel(x, y))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(png_codec.encode_png(WIDTH, HEIGHT, rgba, compress_level=9))


if __name__ == "__main__":
    main()
