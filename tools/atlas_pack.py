"""Deterministic MaxRects packing in texels, without rotation."""

import hashlib
import json
import math
import os
import random
import sys
from collections.abc import Sequence
from contextlib import suppress
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path
from tempfile import NamedTemporaryFile


sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool_loader import load_tool

width_search = load_tool("atlas_pack_width")
free_space = width_search.free_space
Size = free_space.Size
Rect = free_space.Rect
ScoreMode = free_space.ScoreMode
FreeSpace = free_space.FreeSpace
attempt = free_space.attempt
Candidate = width_search.Candidate
Plan = width_search.Plan


ROOT = Path(__file__).resolve().parents[1]
PACK_CACHE_DIR = ROOT / ".cache/atlas-pack"
SEARCH_SOURCES: tuple[Path, ...] = tuple(sorted(Path(__file__).resolve().parent.glob("atlas_pack*.py")))


@dataclass(frozen=True)
class PackRequest:
    sizes: tuple[Size, ...]
    gutter: int
    max_side: int | None


@dataclass(frozen=True)
class PackResult:
    size: tuple[int, int]
    origins: tuple[tuple[int, int], ...]


# The spike searched these widths and orders; dimensions remain unconstrained.
PACK_WIDTHS = (416, 448, 480, 512, 576, 640, 704, 768, 896, 1024)
PACK_SEED = 27729
PACK_RANDOM_ORDERS = 40
FULL_SEARCH_MAX_REGIONS = 256
SINGLE_PLAN_ABOVE_REGIONS = 512
PACK_ORDER_WEIGHT_RANGE = (0.65, 1.4)


def cache_key(request: PackRequest) -> str:
    inputs = {
        "sizes": request.sizes,
        "gutter": request.gutter,
        "max_side": request.max_side,
        "PACK_WIDTHS": PACK_WIDTHS,
        "PACK_SEED": PACK_SEED,
        "PACK_RANDOM_ORDERS": PACK_RANDOM_ORDERS,
        "PACK_ORDER_WEIGHT_RANGE": PACK_ORDER_WEIGHT_RANGE,
        "SINGLE_PLAN_ABOVE_REGIONS": SINGLE_PLAN_ABOVE_REGIONS,
    }
    digest = hashlib.sha256(json.dumps(inputs, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    for path in SEARCH_SOURCES:
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()


def _is_int_pair(value) -> bool:
    return isinstance(value, list) and len(value) == 2 and all(type(n) is int for n in value)


def _read_cached(path: Path, request: PackRequest) -> PackResult | None:
    try:
        entry = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return None

    if not isinstance(entry, dict):
        return None
    size, origins = entry.get("size"), entry.get("origins")
    if not _is_int_pair(size) or not isinstance(origins, list) or len(origins) != len(request.sizes):
        return None
    w, h = size
    if min(w, h) <= 0 or (request.max_side is not None and max(w, h) > request.max_side):
        return None

    bounds = Rect(0, 0, w + request.gutter, h + request.gutter)
    placed = []
    for origin, dimensions in zip(origins, request.sizes):
        if not _is_int_pair(origin):
            return None
        rect = Rect(*origin, *dimensions)
        if not bounds.contains(rect):
            return None
        placed.append(rect)
    if any(a.overlaps(b) for a, b in combinations(placed, 2)):
        return None
    return PackResult((w, h), tuple((rect.x, rect.y) for rect in placed))


def _write_cached(path: Path, result: PackResult) -> None:
    temp_path = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temp:
            temp_path = Path(temp.name)
            json.dump({"size": result.size, "origins": result.origins}, temp, separators=(",", ":"))
        os.replace(temp_path, path)
    except OSError:
        if temp_path is not None:
            with suppress(OSError):
                temp_path.unlink(missing_ok=True)


def search(request: PackRequest) -> PackResult:
    if os.environ.get("YASU_ATLAS_PACK_CACHE") == "0":
        return _search_uncached(request)
    try:
        key = cache_key(request)
    except OSError:
        return _search_uncached(request)

    path = PACK_CACHE_DIR / f"{key}.json"
    result = _read_cached(path, request)
    if result is None:
        result = _search_uncached(request)
        _write_cached(path, result)
    return result


@dataclass(frozen=True)
class SearchEffort:
    random_orders: int

    @classmethod
    def for_request(cls, region_count: int) -> "SearchEffort":
        return cls(PACK_RANDOM_ORDERS if region_count <= FULL_SEARCH_MAX_REGIONS else 0)


def search_orders(sizes: Sequence[Size]) -> list[list[int]]:
    orders = []
    for key in (lambda s: math.prod(s), max, lambda s: s[1], lambda s: s[0], sum):
        orders.append(sorted(range(len(sizes)), key=lambda i: key(sizes[i]), reverse=True))
    rng = random.Random(PACK_SEED)
    for _ in range(SearchEffort.for_request(len(sizes)).random_orders):
        scores = [math.prod(s) * rng.uniform(*PACK_ORDER_WEIGHT_RANGE) for s in sizes]
        orders.append(sorted(range(len(sizes)), key=lambda i: scores[i], reverse=True))
    return orders


def default_plan(orders) -> Plan:
    return [(order, mode) for order in orders
            for mode in (ScoreMode.BEST_SHORT_SIDE, ScoreMode.BOTTOM_LEFT)]


def single_plan(sizes: Sequence[Size]) -> width_search.Plan:
    order = sorted(range(len(sizes)), key=lambda i: sizes[i][1], reverse=True)
    return [(order, ScoreMode.BOTTOM_LEFT)]


def _best_over_widths(request: PackRequest, plan: Plan) -> Candidate | None:
    sizes, gutter, max_side = request.sizes, request.gutter, request.max_side
    area = sum(math.prod(s) for s in sizes)
    min_width = max(w for w, _ in sizes)
    widths = sorted({min_width, max(min_width, math.ceil(math.sqrt(area))),
                     *(w for w in PACK_WIDTHS if w >= min_width)})
    limit = None
    if max_side is not None:
        # Minimum area alone can pick a tall narrow atlas that exceeds a texture limit.
        # Packing includes a trailing gutter that is omitted from the final atlas.
        limit = max_side + gutter
        widths = sorted({*widths, *range(min_width, limit + 1, 64), limit})
        widths = [w for w in widths if w <= limit]
    candidates = (width_search.search_width(sizes, gutter, width, limit, plan) for width in widths)
    return min((candidate for candidate in candidates if candidate is not None), default=None)


def _search_uncached(request: PackRequest) -> PackResult:
    best = None
    if len(request.sizes) > SINGLE_PLAN_ABOVE_REGIONS:
        best = _best_over_widths(request, single_plan(request.sizes))
    if best is None:
        best = _best_over_widths(request, default_plan(search_orders(request.sizes)))
    if best is None:
        max_side = request.max_side
        raise ValueError(f"Regions do not fit within a {max_side} by {max_side} atlas")
    return PackResult((best.width, best.height), best.origins)
