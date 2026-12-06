import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Triple } from "../support/geometry";
import { readRgbaPng } from "../support/png";

const rp = "packs/yasu_ride_rp";
const atlas = readRgbaPng(`${rp}/textures/entity/yasu_ride/wardrobe.png`);
type Face = { uv: [number, number]; uv_size: [number, number] };
type Cube = {
  origin: Triple;
  size: Triple;
  inflate?: number;
  uv: Record<string, Face>;
};

function feet(id: string) {
  const model = JSON.parse(
    readFileSync(`${rp}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
  )["minecraft:geometry"][0];
  const bones: { name: string; cubes?: Cube[] }[] = model.bones;
  expect(bones.slice(0, 2)).toEqual([
    { name: "waist", pivot: [0, 12, 0] },
    { name: "body", parent: "waist", pivot: [0, 24, 0] },
  ]);
  return ["rightLeg", "leftLeg"].map((name) =>
    (bones.find((bone) => bone.name === name)?.cubes ?? []).sort(
      (a, b) => a.origin[1] - b.origin[1] || a.origin[2] - b.origin[2],
    ),
  );
}

function extent(cube: Cube, axis: 0 | 1 | 2) {
  return cube.size[axis] + 2 * (cube.inflate ?? 0);
}

function outerX(cube: Cube): [number, number] {
  const grow = cube.inflate ?? 0;
  return [cube.origin[0] - grow, cube.origin[0] + cube.size[0] + grow];
}

function red(cube: Cube, side: string, row = 0) {
  const face = cube.uv[side];
  if (!face) throw new Error(`Missing ${side} face`);
  const [u, v] = face.uv;
  return atlas.pixels.readUInt8(4 * ((v + row) * atlas.width + u));
}

it("covers each boot cuff up to six pixels with a dark one-pixel sole", () => {
  for (const cubes of feet("boots")) {
    expect(cubes).toHaveLength(2);
    const [sole, shaft] = cubes as [Cube, Cube];
    expect(shaft.inflate).toBeGreaterThan(0.35);
    expect(shaft.origin[1] + shaft.size[1]).toBe(6);
    expect(extent(sole, 1)).toBeCloseTo(1);
    expect(red(sole, "north")).toBe(Math.round(red(shaft, "north") * 0.7));
  }
});

it("extends each sandal strap past the cuff and leaves the toes, gap, and heel open", () => {
  const trousers = feet("trousers");
  for (const [leg, cubes] of feet("sandals").entries()) {
    const cuff = trousers[leg]?.[0];
    if (!cuff) throw new Error("Missing trouser cuff");
    const [cuffMin, cuffMax] = outerX(cuff);
    expect(cubes).toHaveLength(3);
    const [sole, front, rear] = cubes as [Cube, Cube, Cube];
    const grow = sole.inflate ?? 0;
    const width = extent(sole, 0);
    expect(width).toBeGreaterThan(4.7);
    expect(extent(sole, 1)).toBeCloseTo(1);
    for (const strap of [front, rear]) {
      const [strapMin, strapMax] = outerX(strap);
      expect(strapMin).toBeLessThanOrEqual(cuffMin - 0.25);
      expect(strapMax).toBeGreaterThanOrEqual(cuffMax + 0.25);
      expect(extent(strap, 2)).toBeCloseTo(1);
    }
    expect(front.origin[2]).toBeGreaterThan(sole.origin[2] - grow);
    expect(front.origin[2] + front.size[2]).toBeLessThan(rear.origin[2]);
    expect(rear.origin[2] + rear.size[2]).toBeLessThan(
      sole.origin[2] + sole.size[2] + grow,
    );
  }
});

it("gives each three-pixel sneaker a light sole and a dark stripe on both sides", () => {
  for (const cubes of feet("sneakers")) {
    expect(cubes).toHaveLength(2);
    const [sole, upper] = cubes as [Cube, Cube];
    expect(upper.inflate).toBeGreaterThan(0.35);
    expect(upper.origin[1] + upper.size[1]).toBe(3);
    const base = red(upper, "north");
    expect(red(sole, "north")).toBe(Math.round(base * 0.8 + 255 * 0.2));
    for (const side of ["east", "west"]) {
      expect(red(upper, side)).toBe(base);
      expect(red(upper, side, 1)).toBe(Math.round(base * 0.7));
    }
  }
});
