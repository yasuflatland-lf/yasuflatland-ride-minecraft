"""Seeded value noise for procedural textures."""

import math

HASH_X, HASH_Y, HASH_SEED, HASH_MIX = 374761393, 668265263, 144269, 1274126177
HASH_WORD_MASK, HASH_SAMPLE_MASK = 0xffffffff, 65535
HASH_SHIFTS = (13, 16)


def hash_noise(x: float, y: float, seed: int = 0, *, integer: bool = False) -> float | int:
    # Cloth uses the raw sample to keep thread shading entirely in integer arithmetic.
    n = (int(x) * HASH_X + int(y) * HASH_Y + seed * HASH_SEED) & HASH_WORD_MASK
    n = ((n ^ (n >> HASH_SHIFTS[0])) * HASH_MIX) & HASH_WORD_MASK
    sample = (n ^ (n >> HASH_SHIFTS[1])) & HASH_SAMPLE_MASK
    return sample if integer else sample / (HASH_SAMPLE_MASK / 2) - 1


def noise(x: float, y: float, seed: int = 0) -> float:
    a, b = math.floor(x), math.floor(y)
    u, v = x - a, y - b
    u, v = u*u*(3-2*u), v*v*(3-2*v)
    return ((1-u)*hash_noise(a,b,seed) + u*hash_noise(a+1,b,seed))*(1-v) + \
        ((1-u)*hash_noise(a,b+1,seed) + u*hash_noise(a+1,b+1,seed))*v
