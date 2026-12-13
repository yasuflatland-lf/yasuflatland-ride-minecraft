"""Search for the best atlas layout at one width."""

import math
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import NamedTuple


sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

free_space = load_tool("atlas_pack_free_space")
attempt = free_space.attempt
ScoreMode = free_space.ScoreMode
Plan = Sequence[tuple[Sequence[int], ScoreMode]]


class Candidate(NamedTuple):
    """Field order defines the tie-breaks within and across widths."""

    area: int
    width: int
    height: int
    origins: tuple[tuple[int, int], ...]


def search_width(sizes, gutter: int, width: int, max_height: int | None, plan: Plan) -> Candidate | None:
    area = sum(math.prod(s) for s in sizes)
    low = max(max(h for _, h in sizes), math.ceil(area / width))
    high = sum(h for _, h in sizes)
    if max_height is not None:
        high = min(high, max_height)
    initial_high = high
    positive_extents = all(w > 0 and h > 0 for w, h in sizes)
    bottom_left_attempts = {}
    best = None
    while low <= high:
        height = (low + high) // 2
        for index, (order, mode) in enumerate(plan):
            if mode == ScoreMode.BOTTOM_LEFT and positive_extents:
                # Bottom-left orders positions by (y + h, x). Extra height only
                # adds positions that lose to every position that already fit.
                # A zero extent can fit at the edge only if free space remains.
                if index not in bottom_left_attempts:
                    found = attempt(sizes, width, initial_high, order, mode)
                    needed = max(r.y + r.h for r in found.values()) if found is not None else 0
                    bottom_left_attempts[index] = found, needed
                found, needed = bottom_left_attempts[index]
                if needed > height:
                    continue
            else:
                found = attempt(sizes, width, height, order, mode)
            if found is not None:
                break
        else:
            low = height + 1
            continue
        used_w = max(x + w for x, y, w, h in found.values()) - gutter
        used_h = max(y + h for x, y, w, h in found.values()) - gutter
        origins = tuple(found[i][:2] for i in range(len(sizes)))
        candidate = Candidate(used_w * used_h, used_w, used_h, origins)
        if best is None or candidate < best:
            best = candidate
        high = height - 1
    return best
