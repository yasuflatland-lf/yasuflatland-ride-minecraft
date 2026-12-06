import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { Bone } from "../support/geometry";
import { readRgbaPng } from "../support/png";
import { readGrayscaleTga } from "../support/tga";

import { expectFabricColor } from "../support/wardrobe";

const rp = "packs/yasu_ride_rp";
const atlasPath = "textures/entity/yasu_ride/wardrobe.png";

// Read the authored design independently of how the generator packs and shades it.
const designs: {
  id: string;
  palette: Record<string, number[]>;
  patterns: Record<string, string[]>;
  shades: Record<string, string>;
}[] = JSON.parse(
  execFileSync(
    "python3",
    [
      "-I",
      "-c",
      `
import json, sys
sys.path.insert(0, 'tools')
from gen_wardrobe import load_pieces, load_tool_in, palette
designs = []
for piece in load_pieces():
    art = load_tool_in('wardrobe_items', piece.id)
    patterns = {f'{bone}.{index}.{side}': rows for (bone, index, side), rows
                in getattr(art, 'FACE_PATTERNS', {}).items()}
    shades = {f'{bone["name"]}.{index}.{side}': shade
              for bone in art.bones({'light': 'l', 'base': 'b', 'dark': 'd'}.__getitem__)
              for index, cube in enumerate(bone.get('cubes', []))
              for side, shade in cube['uv'].items()}
    designs.append(dict(id=piece.id, patterns=patterns, shades=shades,
                        palette=palette(piece.color, getattr(art, 'SHADE_OVERRIDES', {}))))
print(json.dumps(designs))
`,
    ],
    { encoding: "utf8" },
  ),
);

function luminance(rgb: ArrayLike<number>) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const c = (rgb[i] ?? 0) / 255;
    return (
      sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}

it.each(designs)(
  "preserves the painted colors and cutouts while texturing every $id face",
  ({ id, palette, patterns, shades }) => {
    const atlas = readRgbaPng(`${rp}/${atlasPath}`);
    const doc = JSON.parse(
      readFileSync(`${rp}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
    );
    const bones: Bone[] = doc["minecraft:geometry"][0].bones;
    const { texture_width, texture_height } =
      doc["minecraft:geometry"][0].description;
    expect([texture_width, texture_height]).toEqual([
      atlas.width,
      atlas.height,
    ]);
    for (const bone of bones) {
      for (const [index, cube] of (bone.cubes ?? []).entries()) {
        if (!cube.uv || Array.isArray(cube.uv))
          throw new Error(`Missing UVs for ${id}`);
        for (const [
          side,
          {
            uv: [x, y],
            uv_size: [w, h],
          },
        ] of Object.entries(cube.uv)) {
          const face = `${bone.name}.${index}.${side}`;
          const pattern = patterns[face];
          if (pattern)
            expect([w, h], face).toEqual([pattern[0]?.length, pattern.length]);
          else {
            const [width, height, depth] = cube.size;
            const horizontal =
              side === "east" || side === "west" ? depth : width;
            const vertical = side === "up" || side === "down" ? depth : height;
            expect([w, h], face).toEqual([
              Math.min(4, Math.ceil(horizontal)),
              Math.min(8, Math.ceil(vertical)),
            ]);
            // Even a naturally 1x1 face needs its own gutter outside the swatch rows.
            const swatchRows = Math.ceil(
              (designs.length * 3) / (atlas.width / 4),
            );
            expect(y, face).toBeGreaterThan(swatchRows * 4);
          }
          const regions = new Map<
            string,
            { offsets: number[]; colors: Set<number> }
          >();
          for (let v = 0; v < h; v++) {
            for (let u = 0; u < w; u++) {
              const offset = ((y + v) * atlas.width + x + u) * 4;
              const key = pattern?.[v]?.[u] ?? shades[face];
              if (!key) throw new Error(`Missing face shade for ${face}`);
              expect(atlas.pixels[offset + 3], face).toBe(
                key === "." ? 0 : 255,
              );
              if (key === ".") continue;
              const reference = palette[key];
              if (!reference) throw new Error(`Unknown shade ${key}`);
              expectFabricColor(
                atlas.pixels.subarray(offset, offset + 4),
                reference,
                face,
              );
              const ratio =
                luminance(atlas.pixels.subarray(offset, offset + 3)) /
                luminance(reference);
              expect(Math.abs(ratio - 1), face).toBeLessThanOrEqual(0.12);
              const region = regions.get(key) ?? {
                offsets: [],
                colors: new Set<number>(),
              };
              region.offsets.push(offset);
              region.colors.add(atlas.pixels.readUIntBE(offset, 3));
              regions.set(key, region);
            }
          }
          for (const [key, { offsets, colors }] of regions) {
            const reference = palette[key];
            if (!reference) throw new Error(`Unknown shade ${key}`);
            for (const [channel, expected] of reference.slice(0, 3).entries()) {
              const sum = offsets.reduce(
                (total, offset) =>
                  total + atlas.pixels.readUInt8(offset + channel),
                0,
              );
              expect(
                Math.abs(sum / offsets.length - expected),
                face,
              ).toBeLessThanOrEqual(
                Math.max(1, expected * (offsets.length < 8 ? 0.05 : 0.035)),
              );
            }
            if (offsets.length < 8) continue;
            // A narrow wig face can sample only three strands, two of which
            // round to the same RGB in the dark hair palette.
            const minColors = id.endsWith("_wig") && w < 4 ? 2 : 3;
            expect(colors.size, face).toBeGreaterThanOrEqual(minColors);
            expect(colors.size, face).toBeLessThanOrEqual(4);
          }
        }
      }
    }
  },
);

it("renders identical fabric when Python chooses a different hash seed", () => {
  const temp = mkdtempSync(join(tmpdir(), "wardrobe-fabric-"));
  try {
    const textures = ["17", "29"].map((seed) => {
      const dir = join(temp, seed);
      execFileSync("python3", ["tools/gen_wardrobe.py", dir, join(dir, "bp")], {
        env: { ...process.env, PYTHONHASHSEED: seed },
      });
      return [atlasPath, atlasPath.replace(".png", "_dyed.tga")].map((path) =>
        readFileSync(join(dir, path)),
      );
    });
    expect(textures[0]).toEqual(textures[1]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

it("preserves the contrast between the bottom two rows of the sneaker upper in the dye mask", () => {
  const doc = JSON.parse(
    readFileSync(`${rp}/models/entity/yasu_ride/sneakers.geo.json`, "utf8"),
  );
  const bones: Bone[] = doc["minecraft:geometry"][0].bones;
  const { pixels, width } = readGrayscaleTga(
    `${rp}/textures/entity/yasu_ride/wardrobe_dyed.tga`,
  );
  for (const bone of bones.filter((b) => b.name.endsWith("Leg"))) {
    const sides = bone.cubes?.at(-1)?.uv;
    if (!sides || Array.isArray(sides)) throw new Error("Missing sneaker UVs");
    for (const side of ["east", "west"]) {
      const face = sides[side];
      if (!face) throw new Error(`Missing sneaker ${side}`);
      const [x, y] = face.uv;
      const at = (u: number, v: number) => 4 * ((y + v) * width + x + u);
      const bottom = face.uv_size[1] - 1;
      const stripe = at(2, bottom - 1);
      const edge = at(2, bottom);
      expect(pixels.readUInt8(stripe + 3)).toBe(255);
      expect(pixels.readUInt8(stripe)).toBeGreaterThan(
        pixels.readUInt8(edge) * 1.25,
      );
      if (face.uv_size[1] === 4) {
        expect(pixels.readUInt8(stripe)).toBeGreaterThan(
          pixels.readUInt8(at(0, bottom - 1)) * 1.25,
        );
      }
    }
  }
});

it("paints plain faces of fractional cubes with whole texels", () => {
  const sizes: [number, number, number][] = JSON.parse(
    execFileSync(
      "python3",
      [
        "-I",
        "-c",
        `
import json, sys
sys.path.insert(0, 'tools')
from gen_wardrobe import load_pieces, load_tool_in, palette
from wardrobe_fabric import fabric_atlas
pieces = load_pieces()
modules = {piece.id: load_tool_in('wardrobe_items', piece.id) for piece in pieces}
palettes = {piece.id: palette(piece.color, getattr(modules[piece.id], 'SHADE_OVERRIDES', {})) for piece in pieces}
real = modules['ponytail_wig'].bones
class Tied:
    SHADE_OVERRIDES = getattr(modules['ponytail_wig'], 'SHADE_OVERRIDES', {})
    @staticmethod
    def bones(face):
        bones = real(face)
        bones[-1]['cubes'][0]['size'] = [1.5, 2.25, 1.5]
        return bones
modules['ponytail_wig'] = Tied
bones, _ = fabric_atlas(pieces, modules, palettes)
sizes = [cube['uv'][side]['uv_size'] for bone in bones['ponytail_wig'] for cube in bone.get('cubes', []) for side in cube['uv'] if isinstance(cube['uv'][side], dict) and 'uv_size' in cube['uv'][side]]
print(json.dumps(sizes))
`,
      ],
      { encoding: "utf8" },
    ),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const size of sizes.flat()) expect(Number.isInteger(size)).toBe(true);
});

it("shrinks crowded plain faces before falling back to their own shade swatch", () => {
  const faces = JSON.parse(
    execFileSync(
      "python3",
      [
        "-I",
        "-c",
        `
import json, sys
from types import SimpleNamespace
sys.path.insert(0, 'tools')
import wardrobe_fabric
from gen_wardrobe import load_pieces, palette
from wardrobe_model import bone, cube
piece = next(p for p in load_pieces() if p.id == 'trousers')
art = SimpleNamespace(bones=lambda face: [bone('body', cube(face, [0, 0, 0], [4, 8, 4]))])
wardrobe_fabric.ATLAS_SIZE = 12
bones, _ = wardrobe_fabric.fabric_atlas([piece], {piece.id: art}, {piece.id: palette(piece.color, {})})
print(json.dumps(bones[piece.id][0]['cubes'][0]['uv']))
`,
      ],
      { encoding: "utf8" },
    ),
  );
  // Below the three swatches there is room for two bordered 4x4 regions.
  expect(faces.north.uv_size).toEqual([4, 4]);
  expect(faces.east.uv_size).toEqual([4, 4]);
  expect(faces.up).toEqual({ uv: [0, 0], uv_size: [1, 1] });
  expect(faces.down).toEqual({ uv: [8, 0], uv_size: [1, 1] });
});
