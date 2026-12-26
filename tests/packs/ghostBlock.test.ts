import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { GHOST_LOOKS } from "../../src/domain/build/ghost/look";
import { GHOST_SHAPES } from "../../src/domain/build/ghost/shape";
import { readRgbaPng } from "../support/png";

const rp = "packs/yasu_ride_rp";
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const server = read(
  "packs/yasu_ride_bp/entities/yasu_build/ghost_block.se.json",
)["minecraft:entity"];
const client = read(`${rp}/entity/yasu_build/ghost_block.ce.json`)[
  "minecraft:client_entity"
].description;
const controller = "controller.render.yasu_build.ghost_block";
const render = read(`${rp}/render_controllers/yasu_build/ghost_block.rc.json`)
  .render_controllers[controller];
const snake = (name: string) =>
  name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

it("syncs the two index ranges and hides the zero-size target by default", () => {
  expect(server.description.identifier).toBe("yasu_build:ghost_block");
  expect(client.identifier).toBe(server.description.identifier);
  expect(server.components["minecraft:collision_box"]).toEqual({
    width: 0,
    height: 0,
  });
  expect(server.description.properties).toEqual({
    "yasu_build:look": {
      type: "int",
      range: [0, GHOST_LOOKS.length - 1],
      default: 0,
      client_sync: true,
    },
    "yasu_build:shape": {
      type: "int",
      range: [0, GHOST_SHAPES.length - 1],
      default: 0,
      client_sync: true,
    },
    "yasu_build:visible": { type: "bool", default: false, client_sync: true },
  });
  expect(client.materials.default).toBe("entity_alphablend");
  expect(client.scripts.scale).toBe("0.995");
  expect(client.render_controllers).toEqual([
    { [controller]: "query.property('yasu_build:visible')" },
  ]);
});

it("selects an original 16 by 16 texture for every look in index order", () => {
  expect(render.textures).toEqual([
    "Array.looks[query.property('yasu_build:look')]",
  ]);
  expect(render.arrays.textures["Array.looks"]).toEqual(
    GHOST_LOOKS.map((l) => `Texture.${snake(l)}`),
  );
  for (const look of GHOST_LOOKS) {
    const path = client.textures[snake(look)];
    expect(path).toBe(`textures/entity/yasu_build/ghost_${snake(look)}`);
    const { width, height, pixels } = readRgbaPng(`${rp}/${path}.png`);
    expect([width, height]).toEqual([16, 16]);
    if (look === "glass" || look.startsWith("door")) continue;
    const color = [...pixels.subarray(68, 71)];
    expect(pixels[71]).toBe(145);
    expect([...pixels.subarray(0, 4)]).toEqual([
      ...color.map((c) => Math.round(c * 0.6)),
      170,
    ]);
  }
});

it("selects the five shapes with the expected bounds", () => {
  const models = read(`${rp}/models/entity/yasu_build/ghost_block.geo.json`)[
    "minecraft:geometry"
  ];
  expect(render.geometry).toBe(
    "Array.shapes[query.property('yasu_build:shape')]",
  );
  expect(render.arrays.geometries["Array.shapes"]).toEqual(
    GHOST_SHAPES.map((s) => `Geometry.${snake(s)}`),
  );
  expect(
    GHOST_SHAPES.map((shape, i) => {
      expect(models[i].description.identifier).toBe(
        client.geometry[snake(shape)],
      );
      const cube = models[i].bones[0].cubes[0];
      return [cube.origin, cube.size];
    }),
  ).toEqual([
    [
      [-8, 0, -8],
      [16, 16, 16],
    ],
    [
      [-8, 0, -8],
      [16, 8, 16],
    ],
    [
      [-8, 8, -8],
      [16, 8, 16],
    ],
    [
      [-8, 0, -8],
      [16, 16, 3],
    ],
    [
      [-8, 0, -1],
      [16, 16, 2],
    ],
  ]);
});
