import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { Bone } from "../support/geometry";
import { readRgbaPng } from "../support/png";
import { readGrayscaleTga } from "../support/tga";

const rp = "packs/yasu_ride_rp";
const atlasPath = "textures/entity/yasu_ride/wardrobe.png";

// Read the authored design independently of how the generator packs and shades it.
const designs: {
  id: string;
  palette: Record<string, number[]>;
  patterns: Record<string, string[]>;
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
    designs.append(dict(id=piece.id, patterns=patterns,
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
  ({ id, palette, patterns }) => {
    const atlas = readRgbaPng(`${rp}/${atlasPath}`);
    const doc = JSON.parse(
      readFileSync(`${rp}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
    );
    const bones: Bone[] = doc["minecraft:geometry"][0].bones;
    const shades: Record<string, string> = {
      north: "b",
      south: "b",
      east: "d",
      west: "d",
      up: "l",
      down: "d",
    };
    expect([atlas.width, atlas.height]).toEqual([64, 64]);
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
          const regions = new Map<
            string,
            { offsets: number[]; colors: Set<number> }
          >();
          for (let v = 0; v < h; v++) {
            for (let u = 0; u < w; u++) {
              const offset = ((y + v) * atlas.width + x + u) * 4;
              const key = pattern?.[v]?.[u] ?? shades[side];
              if (!key) throw new Error(`Missing face shade for ${face}`);
              expect(atlas.pixels[offset + 3], face).toBe(
                key === "." ? 0 : 255,
              );
              if (key === ".") continue;
              const reference = palette[key];
              if (!reference) throw new Error(`Unknown shade ${key}`);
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
            expect(colors.size, face).toBeGreaterThanOrEqual(3);
            expect(colors.size, face).toBeLessThanOrEqual(4);
          }
          expect(w * h, face).toBeGreaterThan(4);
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

it("keeps the sneaker's light side stripe above its dark sole in the dye mask", () => {
  const doc = JSON.parse(
    readFileSync(`${rp}/models/entity/yasu_ride/sneakers.geo.json`, "utf8"),
  );
  const bones: Bone[] = doc["minecraft:geometry"][0].bones;
  const { pixels, width } = readGrayscaleTga(
    `${rp}/textures/entity/yasu_ride/wardrobe_dyed.tga`,
  );
  for (const bone of bones.filter((b) => b.name.endsWith("Leg"))) {
    const sides = bone.cubes?.[0]?.uv;
    if (!sides || Array.isArray(sides)) throw new Error("Missing sneaker UVs");
    for (const side of ["east", "west"]) {
      const face = sides[side];
      if (!face) throw new Error(`Missing sneaker ${side}`);
      const [x, y] = face.uv;
      const at = (u: number, v: number) => 4 * ((y + v) * width + x + u);
      const stripe = at(2, 2);
      const leather = at(0, 2);
      const sole = at(2, 3);
      expect(pixels.readUInt8(stripe + 3)).toBe(255);
      expect(pixels.readUInt8(stripe)).toBeGreaterThan(
        pixels.readUInt8(leather) * 1.25,
      );
      expect(pixels.readUInt8(sole)).toBeLessThan(pixels.readUInt8(stripe));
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

it("shrinks plain face regions instead of failing when the atlas is crowded", () => {
  const sizes: number[][] = JSON.parse(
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
real = modules['trousers'].bones
class Crowded:
    SHADE_OVERRIDES = getattr(modules['trousers'], 'SHADE_OVERRIDES', {})
    @staticmethod
    def bones(face):
        bones = real(face)
        bones[-1]['cubes'] = [
            {'origin': [0, 0, 0], 'size': [4 + i % 3, 8, 4 + i % 5], 'uv': {s: face('base') for s in ('north', 'south', 'east', 'west', 'up', 'down')}}
            for i in range(40)
        ]
        return bones
modules['trousers'] = Crowded
bones, _ = fabric_atlas(pieces, modules, palettes)
sizes = [cube['uv'][side]['uv_size'] for bone in bones['trousers'] for cube in bone.get('cubes', []) for side in cube['uv']]
print(json.dumps(sizes))
`,
      ],
      { encoding: "utf8" },
    ),
  );
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.some(([w, h]) => (w ?? 0) < 4 || (h ?? 0) < 8)).toBe(true);
  for (const size of sizes.flat()) expect(size).toBeGreaterThanOrEqual(1);
});
