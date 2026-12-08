import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readRgbaPng } from "../support/png";
import { startPythonWorker } from "../support/pythonWorker";
import { swatchCell } from "./camper/helpers";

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

const suvLampRegions: {
  rect: [number, number, number, number];
  lit: [number, number, number, number, number][];
}[] = JSON.parse(
  execFileSync(
    "python3",
    [
      "-I",
      "-c",
      `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
atlas = load_tool('suv_atlas')
texture = load_tool('suv_texture')
lit_rgb = texture.lit_pixel(load_tool('suv_palette').BODY_PAINTS[0])
result = []
for name in ('headlight', 'tail_lamp'):
    r = atlas.BLOCKS[name].region
    result.append({'rect': list(r[1:]), 'lit': [[x, y, *lit_rgb(x, y)] for y in range(r.y, r.y + r.h) for x in range(r.x, r.x + r.w) if texture.is_lit(x, y)]})
print(json.dumps(result))`,
    ],
    { encoding: "utf8" },
  ),
);
const suvLit = (x: number, y: number) =>
  (y < 4 && [7].includes(Math.floor(x / 4))) ||
  suvLampRegions.some(
    ({ rect: [bx, by, w, h], lit }) =>
      x >= bx &&
      x < bx + w &&
      y >= by &&
      y < by + h &&
      lit.some(([lx, ly]) => lx === x && ly === y),
  );

const suvLitRgb = (x: number, y: number) =>
  suvLampRegions
    .flatMap(({ lit }) => lit)
    .find(([lx, ly]) => lx === x && ly === y)
    ?.slice(2);

// The lit geometry packs only the bow lamps into its own atlas.
function sportsboatLampAtlas(): ReturnType<typeof readRgbaPng> {
  const result = JSON.parse(
    execFileSync(
      "python3",
      [
        "-I",
        "-c",
        `
import json, sys
sys.path.insert(0, 'tools')
from plate_kit import Kit
from sportsboat_hull import build
from sportsboat_model import DISPLAY
import sportsboat_export
kit = Kit()
build(kit)
lamps = [c for c in kit.cubes if c.group == "headlights"]
atlas = sportsboat_export.build(lamps, DISPLAY).lit
print(json.dumps(dict(width=atlas.layout.size[0], height=atlas.layout.size[1], pixels=atlas.pixels.hex())))
`,
      ],
      { encoding: "utf8" },
    ),
  );
  return {
    width: result.width,
    height: result.height,
    pixels: Buffer.from(result.pixels, "hex"),
  };
}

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
  it("lights exactly the painter's LED, reverse and complete third brake regions", () => {
    const expected: {
      rect: [number, number, number, number];
      lit: number[];
      third: number[];
    } = JSON.parse(
      execFileSync(
        "python3",
        [
          "-I",
          "-c",
          `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
atlas = load_tool('suv_atlas')
tail = load_tool('suv_paint_tail')
expected, third = [], []
for spec in tail.REGIONS:
    r = atlas.region('tail_lamp', spec.name)
    for v in range(r.h):
        for u in range(r.w):
            i = (r.y + v) * atlas.ATLAS.width + r.x + u
            if tail.lit(spec.name, u, v): expected.append(i)
            if spec.name == 'third_brake': third.append(i)
print(json.dumps({'rect': list(atlas.BLOCKS['tail_lamp'].region[1:]), 'lit': sorted(expected), 'third': third}))`,
        ],
        { encoding: "utf8" },
      ),
    );
    const color = texels("suv_lit");
    const mer = texels("suv_lit_mer");
    const [x, y, w, h] = expected.rect;
    const alphaLit: number[] = [];
    const emissiveLit: number[] = [];
    for (let v = y; v < y + h; v++) {
      for (let u = x; u < x + w; u++) {
        const i = v * color.width + u;
        if (color.pixels[i]?.[3] === 0) alphaLit.push(i);
        if (mer.pixels[i]?.[1] === 255) emissiveLit.push(i);
      }
    }
    expect(expected.lit.length).toBeGreaterThan(0);
    expect(expected.third).toHaveLength(12 * 3);
    expect(expected.lit).toEqual(expect.arrayContaining(expected.third));
    expect(alphaLit).toEqual(expected.lit);
    expect(emissiveLit).toEqual(expected.lit);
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
    slots: [7],
    regionRule: suvLit,
    bones: { headlights, tail_lights: headlights },
    condition: headlights,
  },
  {
    kind: "scooter",
    slots: [],
    regionRule: scooterLit,
    bones: { headlights, tail_lights: headlights },
    condition: headlights,
  },
  {
    kind: "sportsboat",
    slots: [] as number[],
    regionRule: () => true,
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
    slots: [],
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
    function expectedColorTexel(
      pixel: number[],
      on: boolean,
      x: number,
      y: number,
    ) {
      // The SUV lens takes its own lamp colours in the lit pass; see suvLitRgb.
      if (on)
        return [
          ...((kind === "suv" && suvLitRgb(x, y)) || pixel.slice(0, 3)),
          0,
        ];
      // Both generators pass opaque_unlit_cutouts, so a cutout hole stays out of the lit pass.
      if (["suv", "scooter", "sportsboat"].includes(kind) && pixel[3] === 0)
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
      const base =
        kind === "scooter"
          ? scooterAtlas
          : kind === "sportsboat"
            ? sportsboatLampAtlas()
            : texture(kind);
      const lit = texture(`${kind}_lit`);
      const mer = texture(`${kind}_lit_mer`);
      for (const image of [lit, mer])
        expect([image.width, image.height]).toEqual([base.width, base.height]);
      expect(
        read(`textures/entity/yasu_ride/${kind}_lit.texture_set.json`)[
          "minecraft:texture_set"
        ],
      ).toEqual({
        color: `${kind}_lit`,
        metalness_emissive_roughness: `${kind}_lit_mer`,
      });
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
        const on =
          inRegion &&
          !((kind === "scooter" || kind === "sportsboat") && pixel[3] === 0);
        expectedColor.set(
          expectedColorTexel(
            pixel,
            on,
            i % base.width,
            Math.floor(i / base.width),
          ),
          offset,
        );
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
      expect(controllers[`${id}.lit`]).toEqual({
        geometry:
          kind === "scooter" || kind === "sportsboat"
            ? "Geometry.lit"
            : "Geometry.default",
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
        `models/entity/yasu_ride/${kind}${kind === "scooter" || kind === "sportsboat" ? "_lit" : ""}.geo.json`,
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
  it("marks exactly the lens circle as full-bright and emissive inside the headlight block", () => {
    const [x0, y0, w, h]: [number, number, number, number] = JSON.parse(
      execFileSync(
        "python3",
        [
          "-I",
          "-c",
          `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
print(json.dumps(list(load_tool('suv_atlas').region('headlight', 'lens')[1:])))`,
        ],
        { encoding: "utf8" },
      ),
    );
    const lit = texels("suv_lit");
    const mer = texels("suv_lit_mer");
    const block = suvLampRegions[0];
    if (!block) throw new Error("Missing headlight block");
    const [bx, by, bw, bh] = block.rect;
    for (let y = by; y < by + bh; y++) {
      for (let x = bx; x < bx + bw; x++) {
        const inside =
          x >= x0 &&
          x < x0 + w &&
          y >= y0 &&
          y < y0 + h &&
          (x + 0.5 - x0 - w / 2) ** 2 + (y + 0.5 - y0 - h / 2) ** 2 <=
            (w / 2) ** 2;
        expect(lit.pixels[y * lit.width + x]?.[3]).toBe(inside ? 0 : 255);
        expect(mer.pixels[y * mer.width + x]?.[1]).toBe(inside ? 255 : 0);
      }
    }
  });

  it("draws the lens inside its chrome bezel in bright lamp colours only when lit", () => {
    const [x0, y0, w, h]: [number, number, number, number] = JSON.parse(
      execFileSync(
        "python3",
        [
          "-I",
          "-c",
          `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
print(json.dumps(list(load_tool('suv_atlas').region('headlight', 'lens')[1:])))`,
        ],
        { encoding: "utf8" },
      ),
    );
    const lit = texels("suv_lit");
    const base = texels("suv");
    // Rec. 601 luma; the unlit glass and trim sit far below this, the lamp colours above it.
    const luma = ([r = 0, g = 0, b = 0]: number[]) =>
      0.299 * r + 0.587 * g + 0.114 * b;
    let darkUnlit = 0;
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const radius = Math.hypot(x + 0.5 - x0 - w / 2, y + 0.5 - y0 - h / 2);
        if (radius > w / 2 - 4) continue;
        expect(
          luma(lit.pixels[y * lit.width + x] ?? []),
        ).toBeGreaterThanOrEqual(180);
        if (luma(base.pixels[y * base.width + x] ?? []) < 100) darkUnlit++;
      }
    }
    expect(darkUnlit).toBeGreaterThan(0);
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
