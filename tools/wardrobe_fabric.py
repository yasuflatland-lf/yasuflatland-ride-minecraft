"""Paint the shared wardrobe atlas and assign its model face UVs."""

from collections import defaultdict
from math import ceil
from zlib import crc32

from tool_loader import load_tool

atlas_pack = load_tool("atlas_pack")
swatch_atlas = load_tool("swatch_atlas")

ATLAS_SIZE = 128
SWATCH_CELL = 4
SHADE_KEYS = {"light": "l", "base": "b", "dark": "d"}


def fabric_tone(piece, x, y, seed, on_hem):
    # Offset the repeated strokes by piece, including the phase along each strand.
    u, v = x + (seed & 7), y + ((seed >> 8) & 7)
    if on_hem:
        return 0
    if piece.slot.name == "head":
        return (u + (0, 1, 0, 2)[(v // 3) % 4]) % 4
    if piece.id == "trousers":
        return (u - v // 2) % 4
    if piece.slot.name == "feet":
        # Short leather grain with isolated pits between the larger patches.
        grain = ("1122", "1322", "2211", "2231")
        return int(grain[v % 4][u % 4])
    return 1 + (v + u // 3) % 3


def fabric_atlas(pieces, modules, palettes):
    swatches = [f"{p.id}.{shade}" for p in pieces for shade in SHADE_KEYS]
    atlas = swatch_atlas.Atlas(swatches, cell=SWATCH_CELL, inset=1, columns=ATLAS_SIZE // SWATCH_CELL,
                               width=ATLAS_SIZE, height=ATLAS_SIZE)
    details = atlas.block("details", 0, atlas.swatch_rows, atlas.width,
                          atlas.height - atlas.swatch_rows)
    space = atlas_pack.FreeSpace(atlas.width, atlas.height)
    space.place(atlas_pack.Rect(0, 0, atlas.width, atlas.swatch_rows))
    pixels = [[atlas.fill] * atlas.width for _ in range(atlas.height)]
    tones = {
        p.id: {key: [tuple(min(255, round(c * factor)) for c in color[:3]) + (255,)
                     for factor in (0.954, 0.983, 1.017, 1.046)]
               for key, color in palettes[p.id].items() if key != "."}
        for p in pieces
    }
    seeds = {p.id: crc32(p.id.encode("ascii")) for p in pieces}

    def paint(rect, piece, rows, hem, gutter):
        width, height = len(rows[0]), len(rows)
        for dy in range(rect.h):
            v = min(max(dy - gutter, 0), height - 1)
            for dx in range(rect.w):
                u = min(max(dx - gutter, 0), width - 1)
                key = rows[v][u]
                if key == ".":
                    # Filtered cutout borders must retain the garment's RGB.
                    color = (*palettes[piece.id]["b"][:3], 0)
                else:
                    index = fabric_tone(piece, u, v, seeds[piece.id], hem and v == height - 1)
                    color = tones[piece.id][key][index]
                pixels[rect.y + dy][rect.x + dx] = color

    swatch_cells = {}
    for i, (piece, key) in enumerate((p, k) for p in pieces for k in SHADE_KEYS.values()):
        rect = atlas_pack.Rect(*atlas.grid.origin(i), atlas.grid.cell, atlas.grid.cell)
        swatch_cells[(piece.id, key)] = rect
        paint(rect, piece, [key * rect.w] * rect.h, False, 0)

    bones_by_piece = {}
    plain_faces = defaultdict(list)
    by_id = {piece.id: piece for piece in pieces}
    for piece in pieces:
        module = modules[piece.id]
        bones = bones_by_piece[piece.id] = module.bones(lambda shade: SHADE_KEYS[shade])
        by_bone = {bone["name"]: bone for bone in bones}
        patterns = getattr(module, "FACE_PATTERNS", {})
        has_hem = piece.id in ("t_shirt", "shorts") or piece.slot.name == "feet"
        painted_faces = {}
        for (bone, index, side), rows in patterns.items():
            w, h = len(rows[0]), len(rows)
            hem = has_hem and side not in ("up", "down")
            design = (tuple(rows), hem)
            if design not in painted_faces:
                region = details.allocate(f"{piece.id}.{bone}.{index}.{side}", w + 2, h + 2)
                rect = atlas_pack.Rect(*region[1:])
                space.place(rect)
                paint(rect, piece, rows, hem, 1)
                painted_faces[design] = region
            region = painted_faces[design]
            by_bone[bone]["cubes"][index]["uv"][side] = atlas.face(region, (1, 1), (w, h))
        for bone in bones:
            for cube in bone.get("cubes", ()):
                width, height, depth = cube["size"]
                for side, shade in cube["uv"].items():
                    if not isinstance(shade, str):
                        continue
                    cap = side in ("up", "down")
                    w = depth if side in ("east", "west") else width
                    h = depth if cap else height
                    # Keep the original fabric scale on large faces and round fractional cubes up.
                    key = (piece.id, shade, min(ceil(w), 4), min(ceil(h), 8), has_hem and not cap)
                    plain_faces[key].append((cube["uv"], side))

    # Pack around the original swatches and cutouts, with one replicated border texel.
    for key in sorted(plain_faces, key=lambda k: (-k[3], -k[2], k)):
        piece_id, shade, w, h, hem = key
        rect = space.best_fit(atlas_pack.Size(w + 2, h + 2), atlas_pack.ScoreMode.BEST_SHORT_SIDE)
        # A crowded atlas shrinks the face's region (the texels stretch) instead of failing.
        while rect is None and (w > 1 or h > 1):
            w, h = (w // 2, h) if w >= h else (w, h // 2)
            w, h = max(w, 1), max(h, 1)
            rect = space.best_fit(atlas_pack.Size(w + 2, h + 2), atlas_pack.ScoreMode.BEST_SHORT_SIDE)
        if rect is None:
            # No room even for one texel: reuse the piece's flat swatch cell for these faces.
            cell = swatch_cells[(piece_id, shade)]
            for uv, side in plain_faces[key]:
                uv[side] = {"uv": [cell.x, cell.y], "uv_size": [1, 1]}
            continue
        space.place(rect)
        paint(rect, by_id[piece_id], [shade * w] * h, hem, 1)
        for uv, side in plain_faces[key]:
            uv[side] = {"uv": [rect.x + 1, rect.y + 1], "uv_size": [w, h]}
    return bones_by_piece, pixels
