import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readRgbaPng } from "../support/png";
import { startPythonWorker } from "../support/pythonWorker";
import { swatchCell } from "./camper/helpers";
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

type Uv = { uv: [number, number]; uv_size: [number, number] };
function suvLampRects(name: string) {
  const bones = read("models/entity/yasu_ride/suv_lit.geo.json")[
    "minecraft:geometry"
  ][0].bones as { name: string; cubes: { uv: Record<string, Uv> }[] }[];
  return (bones.find((bone) => bone.name === name)?.cubes ?? []).flatMap(
    (cube) =>
      Object.values(cube.uv).map(
        ({ uv: [u, v], uv_size: [du, dv] }) =>
          [
            Math.min(u, u + du),
            Math.min(v, v + dv),
            Math.abs(du),
            Math.abs(dv),
          ] as const,
      ),
  );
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

describe("SUV tail lamp lit texels", () => {
  it("lights both corner lamps and the centre brake light", () => {
    const atlas = texels("suv_lit");
    const rects = suvLampRects("tail_lights");
    expect(rects).toHaveLength(3);
    for (const [x, y, w, h] of rects) {
      const lit = Array.from({ length: h }, (_, v) =>
        atlas.pixels.slice(
          (y + v) * atlas.width + x,
          (y + v) * atlas.width + x + w,
        ),
      ).flat();
      // entity_emissive: alpha 0 is full-bright and opaque, so every lens texel must carry it.
      expect(lit.every((p) => p[3] === 0)).toBe(true);
      expect(lit.some((p) => (p[0] ?? 0) > (p[1] ?? 0))).toBe(true);
    }
  });
});

const headlights = "query.property('yasu_ride:headlights')";
const ceiling = "query.property('yasu_ride:ceiling_lights')";
const camperLitCells = [
  "lens",
  "dome",
  "marker_amber",
  "marker_red",
  "glow",
].map(swatchCell);

// The slot indices below follow the generators' palette order.
const kinds = [
  {
    kind: "suv",
    slots: [] as number[],
    bones: { headlights, tail_lights: headlights },
    condition: headlights,
  },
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
    regionRule: (x: number, y: number) =>
      camperLitCells.some(
        ([u, v, cell]) => x >= u && x < u + cell && y >= v && y < v + cell,
      ),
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
      if (kind === "suv") {
        expect([mer.width, mer.height]).toEqual([lit.width, lit.height]);
        for (const [x, y, w, h] of [
          ...suvLampRects("headlights"),
          ...suvLampRects("tail_lights"),
        ]) {
          for (let v = y; v < y + h; v++) {
            for (let u = x; u < x + w; u++) {
              const offset = (v * lit.width + u) * 4;
              expect(lit.pixels[offset + 3]).toBe(0);
              expect(mer.pixels.readUInt32BE(offset)).toBe(0x00ffffff);
            }
          }
        }
        return;
      }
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
      const base = kind === "scooter" ? scooterAtlas : texture(kind);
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
      expect(client.materials.lamp).toBe(
        kind === "suv" ? "entity_alphatest" : "entity",
      );
      expect(client.materials.lamp_lit).toBe("entity_emissive");
      expect(client.render_controllers.indexOf(id)).toBeGreaterThanOrEqual(0);
      expect(client.render_controllers.indexOf(id)).toBeLessThan(
        client.render_controllers.length - 1,
      );
      expect(client.render_controllers.at(-1)).toEqual({
        [`${id}.lit`]: condition,
      });
      const litGeometry = ["suv", "scooter", "sportsboat"].includes(kind);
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

describe("SUV round headlight glow", () => {
  type Cube = { origin: number[]; size: number[] };
  const geometry = (name: string) =>
    read(`models/entity/yasu_ride/${name}.geo.json`)["minecraft:geometry"][0]
      .bones as { name: string; cubes?: Cube[] }[];
  const lit = geometry("suv_lit");
  const base = geometry("suv");
  const cubesOf = (bones: typeof lit, name: string) =>
    bones.find((bone) => bone.name === name)?.cubes ?? [];
  const sideOf = (sign: number) => (cube: Cube) =>
    Math.sign(cube.origin[0] ?? 0) === sign;
  // The round lens interiors stay in the body pass, 4.28 px squares just behind the lit lens.
  const housings = cubesOf(base, "body").filter(
    ({ size: [w, h], origin: [, , z] }) =>
      w === 4.28 && h === 4.28 && Math.abs((z ?? 0) + 42.73) < 0.01,
  );
  const lens = cubesOf(lit, "headlights").filter(
    ({ size: [w, h], origin: [, , z] }) =>
      (z ?? 0) < -42.9 && (h ?? 0) < 1 && (w ?? 0) > 2,
  );

  it("keeps the lamp lenses in the switched headlights bone, not in the body", () => {
    expect(housings).toHaveLength(2);
    const rings = cubesOf(base, "headlights").filter(
      ({ size: [w, h] }) => w === h && (w ?? 0) > 4,
    );
    expect(rings).toHaveLength(2);
    expect(cubesOf(lit, "headlights")).toHaveLength(20);
    expect(lens).toHaveLength(16);
  });

  it("fills each round lens with solid full-bright strips instead of a ring around an unlit centre", () => {
    const atlas = texels("suv_lit");
    for (const sign of [1, -1]) {
      const strips = lens
        .filter(sideOf(sign))
        .sort((a, b) => (a.origin[1] ?? 0) - (b.origin[1] ?? 0));
      const housing = housings.find(sideOf(sign));
      expect(strips).toHaveLength(8);
      const radius = (housing?.size[0] ?? 0) / 2;
      const centreX = (housing?.origin[0] ?? 0) + radius;
      const centreY = (housing?.origin[1] ?? 0) + radius;
      let area = 0;
      strips.forEach((strip, i) => {
        const [x = 0, y = 0, z = 0] = strip.origin;
        const [w = 0, h = 0] = strip.size;
        // The strips tile the circle's height without gaps and stay centred on the lamp.
        if (i > 0) {
          const [, previousY = 0] = strips[i - 1]?.origin ?? [];
          const previousH = strips[i - 1]?.size[1] ?? 0;
          expect(y).toBeCloseTo(previousY + previousH, 4);
        }
        expect(x + w / 2).toBeCloseTo(centreX, 4);
        expect(w / 2).toBeLessThanOrEqual(radius + 1e-6);
        // Each strip sits in front of the unlit interior.
        expect(z).toBeLessThan(housing?.origin[2] ?? 0);
        area += w * h;
      });
      expect(strips[0]?.origin[1]).toBeCloseTo(centreY - radius, 4);
      // A ring of a few texels would cover about a third of the lamp.
      expect(area / (Math.PI * radius ** 2)).toBeGreaterThan(0.9);
      expect(area / (Math.PI * radius ** 2)).toBeLessThan(1.02);
    }
    for (const [x, y, w, h] of suvLampRects("headlights")) {
      for (let v = y; v < y + h; v++)
        for (let u = x; u < x + w; u++)
          expect(atlas.pixels[v * atlas.width + u]?.[3]).toBe(0);
    }
  });
});

it("binds an opaque non-emissive camper interior MER without changing the base pass", () => {
  const base = texels("camper");
  const interior = texels("camper_mer");
  for (const name of ["camper_mirror", "camper_mirror_mer"]) {
    const image = texels(name);
    expect([image.width, image.height]).toEqual([base.width, base.height]);
  }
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

// Main maximum 11.099 s (three runs); 4 x 11.099 = 44.396 s, rounded up to 60 s.
it("keeps the camper mirror MER confined to the relocated chrome tile and its own pass", {
  timeout: 60_000,
}, () => {
  const [x, y, w, h]: number[] = JSON.parse(
    execFileSync(
      "python3",
      [
        "-I",
        "-c",
        `
import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
k = load_tool('camper_kit')
x,y = k.LAYOUT.origin('base')
r = k.MIRROR_CHROME_REGION
print(json.dumps([x+r.x,y+r.y,r.w,r.h]))
`,
      ],
      { encoding: "utf8" },
    ),
  );
  expect([w, h]).toEqual([16, 32]);
  if (x === undefined || y === undefined)
    throw new Error("Missing mirror origin");
  const base = texels("camper");
  const color = texels("camper_mirror");
  const mer = texels("camper_mirror_mer");
  expect(color).toEqual(base);
  for (const [i, pixel] of mer.pixels.entries()) {
    const u = i % mer.width;
    const v = Math.floor(i / mer.width);
    const inside = x <= u && u < x + 16 && y <= v && v < y + 32;
    expect(pixel).toEqual(inside ? [255, 0, 26, 255] : [0, 0, 255, 255]);
  }
  const controllers = read(
    "render_controllers/yasu_ride/camper.rc.json",
  ).render_controllers;
  expect(
    controllers["controller.render.yasu_ride.camper"].part_visibility,
  ).toContainEqual({ mirror: false });
  expect(controllers["controller.render.yasu_ride.camper.mirror"]).toEqual({
    geometry: "Geometry.default",
    materials: [{ "*": "Material.default" }],
    textures: ["Texture.mirror"],
    part_visibility: [{ "*": false }, { mirror: true }],
  });
});
