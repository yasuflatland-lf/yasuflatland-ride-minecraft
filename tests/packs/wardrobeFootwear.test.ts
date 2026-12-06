import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Triple } from "../support/geometry";
import { readRgbaPng } from "../support/png";

import { expectFabricColor } from "../support/wardrobe";

const rp = "packs/yasu_ride_rp";
const atlas = readRgbaPng(`${rp}/textures/entity/yasu_ride/wardrobe.png`);
type Face = { uv: [number, number]; uv_size: [number, number] };
type Cube = {
  origin: Triple;
  size: Triple;
  inflate?: number;
  uv: Record<string, Face>;
};

type Bone = { name: string; cubes?: Cube[] };

function readBones(id: string): Bone[] {
  const model = JSON.parse(
    readFileSync(`${rp}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
  )["minecraft:geometry"][0];
  return model.bones;
}

function legCubes(bones: Bone[], name: string) {
  return (bones.find((bone) => bone.name === name)?.cubes ?? []).sort(
    (a, b) => a.origin[1] - b.origin[1] || a.origin[2] - b.origin[2],
  );
}

function* feet(id: string) {
  const bones = readBones(id);
  const trousers = readBones("trousers");
  expect(bones.slice(0, 2)).toEqual([
    { name: "waist", pivot: [0, 12, 0] },
    { name: "body", parent: "waist", pivot: [0, 24, 0] },
  ]);
  for (const name of ["rightLeg", "leftLeg"]) {
    const [cuff] = legCubes(trousers, name);
    if (!cuff) throw new Error(`Missing trouser cuff on ${name}`);
    yield { cubes: legCubes(bones, name), cuff };
  }
}

function extent(cube: Cube, axis: 0 | 1 | 2) {
  return cube.size[axis] + 2 * (cube.inflate ?? 0);
}

function bounds(cube: Cube, axis: 0 | 2): [number, number] {
  const grow = cube.inflate ?? 0;
  return [cube.origin[axis] - grow, cube.origin[axis] + cube.size[axis] + grow];
}

function expectUpperOutsideCuff(upper: Cube, cuff: Cube) {
  for (const axis of [0, 2] as const) {
    const [min, max] = bounds(upper, axis);
    const [cuffMin, cuffMax] = bounds(cuff, axis);
    expect(min).toBeLessThan(cuffMin);
    expect(max).toBeGreaterThan(cuffMax);
  }
}

function texel(face: Face, column = 0, row = 0) {
  const [u, v] = face.uv;
  const offset = 4 * ((v + row) * atlas.width + u + column);
  return atlas.pixels.subarray(offset, offset + 4);
}

function firstTexel(cube: Cube, side: string) {
  const face = cube.uv[side];
  if (!face) throw new Error(`Missing ${side} face`);
  return texel(face);
}

it("covers each boot cuff up to six pixels with a dark one-pixel sole", () => {
  for (const { cubes, cuff } of feet("boots")) {
    expect(cubes).toHaveLength(2);
    const [sole, shaft] = cubes as [Cube, Cube];
    expectUpperOutsideCuff(shaft, cuff);
    expect(shaft.origin[1] + shaft.size[1]).toBe(6);
    expect(extent(sole, 1)).toBeCloseTo(1);
    expectFabricColor(firstTexel(shaft, "north"), [90, 58, 34], "boot shaft");
    expectFabricColor(firstTexel(sole, "north"), [63, 41, 24], "boot sole");
  }
});

it("extends each sandal strap past the cuff and leaves the toes, gap, and heel open", () => {
  for (const { cubes, cuff } of feet("sandals")) {
    const [cuffMin, cuffMax] = bounds(cuff, 0);
    expect(cubes).toHaveLength(3);
    const [sole, front, rear] = cubes as [Cube, Cube, Cube];
    const grow = sole.inflate ?? 0;
    const width = extent(sole, 0);
    expect(width).toBeGreaterThan(4.7);
    expect(extent(sole, 1)).toBeCloseTo(1);
    for (const strap of [front, rear]) {
      const [strapMin, strapMax] = bounds(strap, 0);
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
  for (const { cubes, cuff } of feet("sneakers")) {
    expect(cubes).toHaveLength(2);
    const [sole, upper] = cubes as [Cube, Cube];
    expectUpperOutsideCuff(upper, cuff);
    expect(upper.origin[1] + upper.size[1]).toBe(3);
    expectFabricColor(
      firstTexel(upper, "north"),
      [232, 232, 232],
      "sneaker upper",
    );
    expectFabricColor(
      firstTexel(sole, "north"),
      [237, 237, 237],
      "sneaker sole",
    );
    for (const side of ["east", "west"]) {
      const face = upper.uv[side];
      if (!face) throw new Error(`Missing ${side} face`);
      expect(face.uv_size).toEqual([4, 2]);
      for (let column = 0; column < 4; column++) {
        expectFabricColor(texel(face, column, 0), [232, 232, 232], side);
        expectFabricColor(texel(face, column, 1), [162, 162, 162], side);
      }
    }
  }
});
