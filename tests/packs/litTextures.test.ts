import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readRgbaPng } from "../support/png";
import { startPythonWorker } from "../support/pythonWorker";
import { bone, swatchCell } from "./camper/helpers";
import { boatFaceTexels } from "./sportsboatFixtures";

const RP = "packs/yasu_ride_rp";
const read = (path: string) =>
  JSON.parse(readFileSync(`${RP}/${path}`, "utf8"));

function texels(name: string) {
  const { width, height, pixels } = readRgbaPng(
    `${RP}/textures/entity/yasu_ride/${name}.png`,
  );
  return {
    width,
    height,
    pixels: Array.from({ length: width * height }, (_, i) => [
      ...pixels.subarray(i * 4, i * 4 + 4),
    ]),
  };
}

const boatLamps = boatFaceTexels("lit", "headlights");
const scooterPython = startPythonWorker();
afterAll(() => scooterPython.close());
let scooterLitRects: [number, number, number, number][];
let scooterAtlas: { width: number; height: number; pixels: Buffer };
beforeAll(async () => {
  const result = JSON.parse(
    await scooterPython.run(`
import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
textures = load_tool('scooter_textures')
_, layout, pixels = load_tool('gen_scooter').build().lit
print(json.dumps(dict(width=layout.size[0],height=layout.size[1],pixels=pixels.hex(),
    rects=[[*layout.origin(r.name),r.width,r.height] for r in layout.regions if textures.is_lit_region(r.name)])))
`),
  );
  scooterLitRects = result.rects;
  scooterAtlas = {
    width: result.width,
    height: result.height,
    pixels: Buffer.from(result.pixels, "hex"),
  };
}, 180_000);
const scooterLit = (x: number, y: number) =>
  scooterLitRects.some(
    ([bx, by, w, h]) => x >= bx && x < bx + w && y >= by && y < by + h,
  );

const headlights = "query.property('yasu_ride:headlights')";
const ceiling = "query.property('yasu_ride:ceiling_lights')";
// Six 8 x 8 cells in packing order, with two transparent rows between cells.
const camperCells = [
  "chrome",
  "dome",
  "glow",
  "lens",
  "marker_amber",
  "marker_red",
];
function camperAtlas() {
  const base = readRgbaPng(`${RP}/textures/entity/yasu_ride/camper.png`);
  const width = 8;
  const height = 58;
  const pixels = Buffer.alloc(width * height * 4);
  for (const [index, name] of camperCells.entries()) {
    const [u, v, cell] = swatchCell(name);
    for (let y = 0; y < cell; y++) {
      const start = ((v + y) * base.width + u) * 4;
      base.pixels.copy(
        pixels,
        (index * 10 + y) * width * 4,
        start,
        start + cell * 4,
      );
    }
  }
  return { width, height, pixels };
}

// The slot indices below follow the generators' palette order.
const kinds = [
  {
    kind: "scooter",
    slots: [] as number[],
    regionRule: scooterLit,
    bones: { headlights, tail_lights: headlights },
    condition: headlights,
  },
  {
    kind: "sportsboat",
    slots: [] as number[],
    regionRule: (x: number, y: number) =>
      boatLamps.texels.has(y * boatLamps.width + x),
    bones: { headlights },
    condition: headlights,
  },
  {
    kind: "camper",
    slots: [] as number[],
    regionRule: (_x: number, y: number) => y >= 10 && y % 10 < 8,
    bones: { headlights, ceiling_lights: ceiling },
    condition: `${headlights} || ${ceiling}`,
  },
  {
    kind: "scooter",
    slots: [] as number[],
    regionRule: (x: number, y: number) =>
      scooterLitRects.some(
        ([u, v, w, h]) => x >= u && x < u + w && y >= v && y < v + h,
      ),
    bones: { headlights, tail_lights: headlights },
    condition: headlights,
  },
  {
    kind: "bulldozer",
    slots: [14, 16],
    cell: 1,
    bones: { headlights, beacon: headlights },
    condition: headlights,
  },
];

describe.each(kinds)(
  "$kind lit textures (ADR 0147)",
  ({ kind, slots, cell, regionRule, bones, condition }) => {
    function expectedColorTexel(pixel: number[], on: boolean) {
      if (on) return [...pixel.slice(0, 3), 0];
      if (kind === "scooter" && pixel[3] === 0)
        return [...pixel.slice(0, 3), 255];
      return pixel;
    }

    // Main maximum 15.209 s (three runs); 4 x 15.209 = 60.836 s locally. A loaded
    // CI runner took over 90 s with all scooter areas merged, so allow 300 s.
    it("generates a matching color atlas, maximum-emissive MER mask, and exact texture set", {
      timeout: 300_000,
    }, () => {
      const texture = (name: string) =>
        readRgbaPng(`${RP}/textures/entity/yasu_ride/${name}.png`);
      const lit = texture(`${kind}_lit`);
      const mer = texture(`${kind}_lit_mer`);
      expect(
        read(`textures/entity/yasu_ride/${kind}_lit.texture_set.json`)[
          "minecraft:texture_set"
        ],
      ).toEqual({
        color: `${kind}_lit`,
        metalness_emissive_roughness: `${kind}_lit_mer`,
      });
      if (kind === "sportsboat") {
        for (const image of [lit, mer])
          expect([image.width, image.height]).toEqual([
            boatLamps.width,
            boatLamps.height,
          ]);
        expect(boatLamps.texels.size).toBeGreaterThan(0);
        for (let i = 0; i < lit.width * lit.height; i++) {
          const on = boatLamps.texels.has(i);
          const offset = 4 * i;
          expect(mer.pixels.readUInt32BE(offset)).toBe(
            on ? 0x00ffffff : 0x0000ffff,
          );
          // Both headlamps are solid boxes in HELM_C["white"], without cutouts.
          if (on) expect(lit.pixels.readUInt32BE(offset)).toBe(0xd6d9dc00);
          else expect(lit.pixels[offset + 3]).toBe(255);
        }
        return;
      }
      const base =
        kind === "scooter"
          ? scooterAtlas
          : kind === "camper"
            ? camperAtlas()
            : texture(kind);
      for (const image of [lit, mer])
        expect([image.width, image.height]).toEqual([base.width, base.height]);
      const expectedColor = Buffer.from(base.pixels);
      const expectedMer = Buffer.alloc(base.pixels.length);
      for (let i = 0; i < base.width * base.height; i++) {
        const offset = i * 4;
        const pixel = Array.from(base.pixels.subarray(offset, offset + 4));
        const inRegion =
          regionRule?.(i % base.width, Math.floor(i / base.width)) ??
          (Math.floor(i / base.width) < (cell ?? 1) &&
            slots.includes(Math.floor((i % base.width) / (cell ?? 1))));
        // The clear corners of a round scooter lens must not glow as a square plate.
        const on = inRegion && !(kind === "scooter" && pixel[3] === 0);
        expectedColor.set(expectedColorTexel(pixel, on), offset);
        expectedMer.set([0, on ? 255 : 0, 255, 255], offset);
      }
      expect(Buffer.from(lit.pixels).equals(expectedColor), "color atlas").toBe(
        true,
      );
      expect(Buffer.from(mer.pixels).equals(expectedMer), "MER atlas").toBe(
        true,
      );
    });

    it("draws only the switched lamp bones in a separate emissive pass", () => {
      const client = read(`entity/yasu_ride/${kind}.ce.json`)[
        "minecraft:client_entity"
      ].description;
      const id = `controller.render.yasu_ride.${kind}`;
      const controllers = read(
        `render_controllers/yasu_ride/${kind}.rc.json`,
      ).render_controllers;
      expect(client.textures.lit).toBe(`textures/entity/yasu_ride/${kind}_lit`);
      expect(client.materials.lamp).toBe("entity");
      expect(client.materials.lamp_lit).toBe("entity_emissive");
      expect(client.render_controllers.indexOf(id)).toBeGreaterThanOrEqual(0);
      expect(client.render_controllers.indexOf(id)).toBeLessThan(
        client.render_controllers.length - 1,
      );
      expect(client.render_controllers.at(-1)).toEqual({
        [`${id}.lit`]: condition,
      });
      const litGeometry =
        kind === "scooter" || kind === "sportsboat" || kind === "camper";
      expect(controllers[`${id}.lit`]).toEqual({
        geometry: litGeometry ? "Geometry.lit" : "Geometry.default",
        materials: [{ "*": "Material.lamp_lit" }],
        textures: ["Texture.lit"],
        part_visibility: [
          { "*": false },
          ...Object.entries(bones).map(([bone, property]) => ({
            [bone]: property,
          })),
        ],
      });
      const geometry = read(
        `models/entity/yasu_ride/${kind}${litGeometry ? "_lit" : ""}.geo.json`,
      )["minecraft:geometry"][0];
      for (const [bone, property] of Object.entries(bones)) {
        expect(
          geometry.bones.some((entry: { name: string }) => entry.name === bone),
        ).toBe(true);
        expect(controllers[id].materials).toContainEqual({
          [bone]: "Material.lamp",
        });
        expect(
          controllers[id].part_visibility.filter(
            (entry: Record<string, unknown>) => bone in entry,
          ),
        ).toEqual([{ [bone]: `!${property}` }]);
      }
      expect(controllers[id].arrays?.materials).toBeUndefined();
    });
  },
);

it("requires the approved PBR engine version", () => {
  const rp = read("manifest.json");
  expect(rp.capabilities).toEqual(["pbr"]);
  expect(rp.header.min_engine_version).toEqual([1, 21, 120]);
});

it("binds an opaque non-emissive camper MER map to the base pass", () => {
  const base = texels("camper");
  const interior = texels("camper_mer");
  expect([interior.width, interior.height]).toEqual([base.width, base.height]);
  expect(
    interior.pixels.every((pixel) => pixel[1] === 0 && pixel[3] === 255),
  ).toBe(true);
  expect(
    read("textures/entity/yasu_ride/camper.texture_set.json")[
      "minecraft:texture_set"
    ],
  ).toEqual({
    color: "camper",
    metalness_emissive_roughness: "camper_mer",
  });
  const client = read("entity/yasu_ride/camper.ce.json")[
    "minecraft:client_entity"
  ].description;
  expect(client.textures.default).toBe("textures/entity/yasu_ride/camper");
  expect(client.materials.default).toBe("entity");
  expect(
    read("render_controllers/yasu_ride/camper.rc.json").render_controllers[
      "controller.render.yasu_ride.camper"
    ].textures,
  ).toEqual(["Texture.default"]);
});

it("draws every camper mirror face with chrome MER in the base pass", () => {
  const client = read("entity/yasu_ride/camper.ce.json")[
    "minecraft:client_entity"
  ].description;
  const baseId = "controller.render.yasu_ride.camper";
  const mirrorId = `${baseId}.mirror`;
  const controllers = read(
    "render_controllers/yasu_ride/camper.rc.json",
  ).render_controllers;
  expect(client.textures).not.toHaveProperty("mirror");
  const bindings = client.render_controllers.flatMap(
    (binding: string | Record<string, string>) =>
      typeof binding === "string" ? [binding] : Object.keys(binding),
  );
  expect(bindings).toContain(baseId);
  expect(bindings).not.toContain(mirrorId);
  expect(Object.keys(controllers)).not.toContain(mirrorId);
  expect(controllers[baseId].part_visibility).toContainEqual({ "*": true });
  expect(controllers[baseId].part_visibility).not.toContainEqual({
    mirror: false,
  });

  const mer = readRgbaPng(`${RP}/textures/entity/yasu_ride/camper_mer.png`);
  const faces = (bone("mirror").cubes ?? []).flatMap(({ uv }) =>
    Object.values(uv),
  );
  expect(faces.length).toBeGreaterThan(0);
  for (const {
    uv: [u, v],
    uv_size: [w, h],
  } of faces) {
    for (
      let y = Math.floor(Math.min(v, v + h));
      y < Math.ceil(Math.max(v, v + h));
      y++
    ) {
      for (
        let x = Math.floor(Math.min(u, u + w));
        x < Math.ceil(Math.max(u, u + w));
        x++
      ) {
        const offset = (y * mer.width + x) * 4;
        expect(
          [...mer.pixels.subarray(offset, offset + 4)],
          `${x},${y}`,
        ).toEqual([255, 0, 26, 255]);
      }
    }
  }
});

it("matches every full-bright SUV lamp and disc texel to the emissive MER mask", () => {
  const lit = texels("suv_lit"),
    mer = texels("suv_lit_mer");
  expect(
    read("textures/entity/yasu_ride/suv_lit.texture_set.json")[
      "minecraft:texture_set"
    ],
  ).toEqual({ color: "suv_lit", metalness_emissive_roughness: "suv_lit_mer" });
  expect([mer.width, mer.height]).toEqual([lit.width, lit.height]);
  let count = 0;
  for (const [i, [r, g, b, a]] of lit.pixels.entries()) {
    expect(mer.pixels[i]).toEqual([0, a === 0 ? 255 : 0, 255, 255]);
    if (a === 0) {
      expect([r, g, b]).not.toEqual([0, 0, 0]);
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
});
