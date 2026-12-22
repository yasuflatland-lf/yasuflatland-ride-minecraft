import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { CAMPER_SPEC } from "../../src/domain/vehicle/kinds/camper/spec";
import { turnedCorners } from "../support/geometry";
import { readRgbaPng } from "../support/png";
import {
  type Bone,
  bones,
  type Cube,
  geometry,
  swatchName,
  swatchUv,
} from "./camper/helpers";

const RP = "packs/yasu_ride_rp";
const read = (path: string) =>
  JSON.parse(readFileSync(`${RP}/${path}`, "utf8"));
const litGeometry = read("models/entity/yasu_ride/camper_lit.geo.json")[
  "minecraft:geometry"
][0];
const litBones: Bone[] = litGeometry.bones;
const lit = readRgbaPng(`${RP}/textures/entity/yasu_ride/camper_lit.png`);
const mer = readRgbaPng(`${RP}/textures/entity/yasu_ride/camper_lit_mer.png`);
const base = readRgbaPng(`${RP}/textures/entity/yasu_ride/camper.png`);
const bone = (name: string) => {
  const found = bones.find((b) => b.name === name);
  if (!found?.cubes) throw new Error(`Missing ${name}`);
  return { ...found, cubes: found.cubes };
};
const glows = ["fl", "fr", "rl", "rr"].map((w) => bone(`glow_${w}`));
const controllers = read(
  "render_controllers/yasu_ride/camper.rc.json",
).render_controllers;
const render = controllers["controller.render.yasu_ride.camper"];

it("centers round discs at the hover locators below folded camper wheels", async () => {
  for (const glow of glows) {
    const wheel = bone(glow.name.replace("glow_", "wheel_"));
    const radius = wheel.pivot[1];
    expect(glow.parent).toBe("body");
    const locator =
      bone("body").locators?.[glow.name.replace("glow_", "hover_")];
    expect(locator).toEqual([glow.pivot[0], -0.5, glow.pivot[2]]);
    expect(glow.cubes).toHaveLength(16);
    for (const cube of glow.cubes) {
      expect(cube.pivot).toEqual(glow.pivot);
      expect(cube.origin[1]).toBe(-0.5);
      expect(locator?.[1]).toBeLessThanOrEqual(cube.origin[1]);
      expect(cube.size[1]).toBe(0.5);
      expect(cube.size[0]).toBe(cube.size[2]);
      expect(cube.rotation?.[0]).toBe(0);
      expect(cube.rotation?.[2]).toBe(0);
      for (const point of turnedCorners(glow, cube)) {
        expect(Math.hypot(point[0], point[2]) / 16).toBeLessThan(
          CAMPER_SPEC.footprint,
        );
        expect(
          Math.hypot(point[0] - glow.pivot[0], point[2] - glow.pivot[2]),
        ).toBeCloseTo(radius, 2);
      }
    }
  }
  // Boundary valleys distinguish the round union from a square with the same corner radius.
  await fc.assert(
    fc.property(fc.double({ min: 0, max: 360, noNaN: true }), (degree) => {
      for (const glow of glows) {
        const radius = bone(glow.name.replace("glow_", "wheel_")).pivot[1];
        const reach = Math.max(
          ...glow.cubes.map((cube) => {
            const angle =
              ((degree - (cube.rotation?.[1] ?? 0)) * Math.PI) / 180;
            return Math.min(
              cube.size[0] / 2 / Math.abs(Math.cos(angle)),
              cube.size[2] / 2 / Math.abs(Math.sin(angle)),
            );
          }),
        );
        expect(reach).toBeGreaterThanOrEqual(radius * 0.95);
        expect(reach).toBeLessThanOrEqual(radius + 0.002);
      }
    }),
  );
});

it("draws only the flight discs in their own emissive overlay independently of the lamps", () => {
  const client = read("entity/yasu_ride/camper.ce.json")[
    "minecraft:client_entity"
  ].description;
  const condition = "!query.property('yasu_ride:gear_down')";
  expect(client.geometry.lit).toBe("geometry.yasu_ride.camper_lit");
  expect(controllers["controller.render.yasu_ride.camper.lit"].geometry).toBe(
    "Geometry.lit",
  );
  expect(client.materials.lamp_lit).toBe("entity_emissive");
  expect(client.textures.lit).toBe("textures/entity/yasu_ride/camper_lit");
  expect(client.render_controllers).toEqual([
    "controller.render.yasu_ride.camper.drawer_items",
    "controller.render.yasu_ride.camper",
    { "controller.render.yasu_ride.camper.glow": condition },
    {
      "controller.render.yasu_ride.camper.lit":
        "query.property('yasu_ride:headlights') || query.property('yasu_ride:ceiling_lights')",
    },
  ]);
  expect(controllers["controller.render.yasu_ride.camper.glow"]).toEqual({
    geometry: "Geometry.lit",
    materials: [{ "*": "Material.lamp_lit" }],
    textures: ["Texture.lit"],
    part_visibility: [{ "*": false }, { "glow_*": condition }],
  });
  expect(
    render.part_visibility.filter(
      (entry: Record<string, unknown>) => "glow_*" in entry,
    ),
  ).toEqual([{ "glow_*": false }]);
  expect(
    controllers["controller.render.yasu_ride.camper.lit"].part_visibility,
  ).toEqual([
    { "*": false },
    { headlights: "query.property('yasu_ride:headlights')" },
    { ceiling_lights: "query.property('yasu_ride:ceiling_lights')" },
  ]);
});

it("retains the base skeleton, bounds and only the lamp and disc cubes", () => {
  expect(litGeometry.description).toEqual({
    ...geometry.description,
    identifier: "geometry.yasu_ride.camper_lit",
    texture_width: lit.width,
    texture_height: lit.height,
  });
  for (const image of [lit, mer]) {
    expect([image.width, image.height]).toEqual([lit.width, lit.height]);
    expect(image.width).toBeLessThan(64);
    expect(image.height).toBeLessThan(64);
  }
  const skeleton = ({ cubes: _, ...rest }: Bone) => rest;
  const shape = ({ uv, ...cube }: Cube) => ({
    ...cube,
    faces: Object.keys(uv).sort(),
  });
  expect(litBones.map(skeleton)).toEqual(bones.map(skeleton));
  for (const { name, cubes } of litBones) {
    const selected =
      name === "headlights" ||
      name === "ceiling_lights" ||
      name.startsWith("glow_");
    expect((cubes ?? []).map(shape), name).toEqual(
      selected ? bone(name).cubes.map(shape) : [],
    );
  }
});

const faces = litBones.flatMap(({ name, cubes }) =>
  (cubes ?? []).flatMap((cube, i) =>
    Object.entries(cube.uv).map(([side, face]) => ({
      name,
      face,
      source: bone(name).cubes[i]?.uv[side],
    })),
  ),
);

function pixel(image: typeof lit, x: number, y: number) {
  return image.pixels.readUInt32BE((y * image.width + x) * 4);
}

it("preserves every face's swatch offset and full-size lit texels", async () => {
  const emissive = new Set([
    "lens",
    "dome",
    "marker_amber",
    "marker_red",
    "glow",
  ]);
  const check = ({ face, source }: (typeof faces)[number]) => {
    const slot = swatchName(source);
    if (!source || !slot) throw new Error("Missing source swatch");
    const [u, v] = face.uv;
    const [w, h] = face.uv_size;
    const [x, y] = source.uv;
    expect(face.uv_size).toEqual(source.uv_size);
    expect([u, v % 10]).toEqual([2, 2]);
    expect(u + w).toBeLessThanOrEqual(8);
    expect((v % 10) + h).toBeLessThanOrEqual(8);
    expect(v + h).toBeLessThanOrEqual(lit.height);
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const rgba = pixel(base, x + dx, y + dy);
        const expected = emissive.has(slot) ? rgba - (rgba & 255) : rgba;
        expect(pixel(lit, u + dx, v + dy)).toBe(expected);
      }
  };
  await fc.assert(fc.property(fc.constantFrom(...faces), check), {
    examples: faces.map((face) => [face]),
  });
});

it("keeps the paint glow swatch and UVs unchanged and makes its lit texel fully emissive", () => {
  const [x, y] = swatchUv("glow");
  expect(pixel(base, x, y)).toBe(0x50aaff28);
  for (const { name, face, source } of faces) {
    if (!name.startsWith("glow_")) continue;
    expect(source?.uv).toEqual([x, y]);
    expect(pixel(lit, ...face.uv)).toBe(0x50aaff00);
    expect(pixel(mer, ...face.uv)).toBe(0x00ffffff);
  }
});
