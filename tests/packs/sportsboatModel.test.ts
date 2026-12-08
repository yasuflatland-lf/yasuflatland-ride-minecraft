import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { PIXELS_PER_BLOCK } from "../../src/domain/shared/units";
import { SPORTSBOAT_SPEC } from "../../src/domain/vehicle/kinds/sportsboat/spec";
import { PAINT_VARIANT } from "../../src/test-pack/scenarios/support/paintContract";
import { defined } from "../support/defined";
import { type Cube, type Triple, worldCorners } from "../support/geometry";
import { readRgbaPng } from "../support/png";
import { multipleAxes } from "./oneAxis";
import {
  animations,
  boatFaceTexels,
  client,
  RP,
  read,
} from "./sportsboatFixtures";

type Face = { uv: [number, number]; uv_size: [number, number] };
type BoatCube = Omit<Cube, "uv"> & { uv: Record<string, Face> };
type BoatBone = {
  name: string;
  parent?: string;
  pivot: Triple;
  cubes?: BoatCube[];
  locators?: Record<string, Triple>;
};
const controller = "controller.render.yasu_ride.sportsboat";
const controllers = read(
  `${RP}/render_controllers/yasu_ride/sportsboat.rc.json`,
).render_controllers;
const headlights = "query.property('yasu_ride:headlights')";
const directory = `${RP}/textures/entity/yasu_ride`;
const jetParticles = ["jet_bubbles", "jet_foam"].map((effect) => ({
  effect,
  particle: read(`${RP}/particles/yasu_ride/${effect}.particle.json`)
    .particle_effect,
}));
const passes = [
  { alias: "default", suffix: "", texture: "sportsboat_fixed" },
  { alias: "paint", suffix: "_paint", texture: "sportsboat" },
  { alias: "lit", suffix: "_lit", texture: "sportsboat_lit" },
].map((pass) => {
  const geometry = read(
    `${RP}/models/entity/yasu_ride/sportsboat${pass.suffix}.geo.json`,
  )["minecraft:geometry"][0];
  return {
    ...pass,
    description: geometry.description,
    bones: geometry.bones as BoatBone[],
  };
});

describe("sports boat model", () => {
  it("emits bubbles and foam from both jet locators while ridden faster than 2 blocks a second", () => {
    expect(client.scripts.animate).toContainEqual({
      wake: "query.has_rider && query.ground_speed > 2",
    });
    const effects = Object.values(
      animations["animation.yasu_ride.sportsboat.wake"].particle_effects,
    ).flat() as { effect: string; locator: string }[];
    for (const { effect, particle } of jetParticles) {
      expect(client.particle_effects[effect]).toBe(
        particle.description.identifier,
      );
      expect(
        effects.filter((e) => e.effect === effect).map((e) => e.locator),
      ).toEqual(["jet_left", "jet_right"]);
    }
  });

  it.each(passes)(
    "preserves the attitude hierarchy and aft jet locators in the $alias pass",
    ({ alias, suffix, texture, bones, description }) => {
      expect(client.geometry[alias]).toBe(description.identifier);
      expect(description.identifier).toBe(
        `geometry.yasu_ride.sportsboat${suffix}`,
      );
      expect(bones.map(({ name, parent }) => [name, parent])).toEqual([
        ["root", undefined],
        ["body", "root"],
        ["headlights", "body"],
        ["windshield", "body"],
      ]);
      expect(bones[0]?.pivot).toEqual([0, 7, 22]);
      const locators = defined(bones[1]?.locators, "body locators");
      expect(Object.keys(locators).sort()).toEqual(["jet_left", "jet_right"]);
      const sternZ = Math.max(
        ...bones.flatMap((bone) =>
          (bone.cubes ?? []).flatMap((cube) =>
            worldCorners(bones, bone, cube).map(([, , z]) => z),
          ),
        ),
      );
      const emitterRadius = Math.max(
        ...jetParticles.map(
          ({ particle }) =>
            particle.components["minecraft:emitter_shape_sphere"].radius,
        ),
      );
      const waterline = SPORTSBOAT_SPEC.deckDraft * PIXELS_PER_BLOCK;
      for (const [name, nozzleX] of [
        ["jet_left", 4.75],
        ["jet_right", -4.75],
      ] as const) {
        const [x, y, z] = defined(locators[name], name);
        expect(x).toBe(nozzleX);
        expect(y).toBe(waterline);
        expect(z).toBeGreaterThanOrEqual(
          sternZ + emitterRadius * PIXELS_PER_BLOCK,
        );
      }
      const image = readRgbaPng(`${directory}/${texture}.png`);
      expect([description.texture_width, description.texture_height]).toEqual([
        image.width,
        image.height,
      ]);
    },
  );

  it("binds fixed art, variant paint, and lit headlamps after the monitor", () => {
    expect(client.render_controllers).toEqual([
      { [`${controller}.monitor`]: "query.property('yasu_ride:monitor') > 0" },
      controller,
      `${controller}.paint`,
      { [`${controller}.lit`]: headlights },
    ]);
    expect(controllers[controller].geometry).toBe("Geometry.default");
    expect(controllers[controller].textures).toEqual(["Texture.fixed"]);
    expect(client.textures.fixed).toBe(
      "textures/entity/yasu_ride/sportsboat_fixed",
    );
    expect(controllers[`${controller}.paint`].geometry).toBe("Geometry.paint");
    expect(controllers[`${controller}.paint`].textures).toEqual([
      "Array.paints[query.variant]",
    ]);
    expect(controllers[`${controller}.lit`]).toEqual({
      geometry: "Geometry.lit",
      materials: [{ "*": "Material.lamp_lit" }],
      textures: ["Texture.lit"],
      part_visibility: [{ "*": false }, { headlights }],
    });
    const lit = passes.find((pass) => pass.alias === "lit");
    expect(
      lit?.bones.filter((b) => b.cubes?.length).map((b) => b.name),
    ).toEqual(["headlights"]);
    expect(lit?.bones.find((b) => b.name === "headlights")?.cubes).toHaveLength(
      2,
    );
  });

  it("maps every paint variant and ships black for the default hull", () => {
    const slots: string[] =
      controllers[`${controller}.paint`].arrays.textures["Array.paints"];
    expect(slots).toHaveLength(16);
    for (const paint of PAINTS) {
      const alias = paint === "khaki" ? "default" : paint;
      expect(slots[PAINT_VARIANT[paint]]).toBe(`Texture.${alias}`);
      const stem =
        paint === "khaki" || paint === "black"
          ? "sportsboat"
          : `sportsboat_${paint}`;
      expect(client.textures[alias]).toBe(`textures/entity/yasu_ride/${stem}`);
      expect(existsSync(`${directory}/${stem}.png`)).toBe(true);
      expect(
        read(`${directory}/${stem}.texture_set.json`)["minecraft:texture_set"],
      ).toEqual({
        color: stem,
        metalness_emissive_roughness: [0, 0, 16],
      });
    }
    const paint = boatFaceTexels("paint");
    const black = readRgbaPng(`${RP}/${client.textures.default}.png`);
    const red = readRgbaPng(`${RP}/${client.textures.red}.png`);
    for (const image of [black, red])
      expect([image.width, image.height]).toEqual([paint.width, paint.height]);
    const shades = new Set<string>();
    for (const i of paint.texels) {
      const offset = i * 4;
      if (black.pixels[offset + 3] === 0 && red.pixels[offset + 3] === 0)
        continue;
      shades.add(
        `${black.pixels.readUInt32BE(offset).toString(16)}/${red.pixels.readUInt32BE(offset).toString(16)}`,
      );
    }
    // Base, highlight and groove for the black and red hull paints.
    expect(shades).toEqual(
      new Set(["141416ff/80161aff", "303032ff/8f3235ff", "b0b0cff/460c0eff"]),
    );
  });

  it("faces the 4.8 by 2.7 px fixed display toward the driver's eye", () => {
    const { bones } = defined(
      passes.find((pass) => pass.alias === "default"),
      "fixed geometry",
    );
    const body = defined(
      bones.find((bone) => bone.name === "body"),
      "body",
    );
    const displays = body.cubes?.filter(
      ({ size: [width, height, depth] }) =>
        width === 4.8 && height === 2.7 && depth === 0.1,
    );
    expect(displays).toHaveLength(1);
    const display = defined(displays?.[0], "fixed helm display");
    expect(display.uv.north).toBeDefined();
    const corners = worldCorners(bones, body, display);
    const seat: Triple = read(
      "packs/yasu_ride_bp/entities/yasu_ride/sportsboat.se.json",
    )["minecraft:entity"].components["minecraft:rideable"].seats[0].position;
    const eye: Triple = [seat[0] * 16, (seat[1] + 1.62) * 16, seat[2] * 16];
    let dot = 0;
    for (const axis of [0, 1, 2] as const) {
      // Corners 4 and 0 differ only in depth, from south to the north screen face.
      const normal = corners[0][axis] - corners[4][axis];
      const center = (corners[0][axis] + corners[7][axis]) / 2;
      dot += normal * (eye[axis] - center);
    }
    expect(dot).toBeGreaterThan(0);
  });

  it("uses alpha blending only for windshield glass", () => {
    expect(client.materials).toEqual({
      default: "entity_alphatest",
      glass: "entity_alphablend",
      lamp: "entity",
      lamp_lit: "entity_emissive",
    });
    expect(controllers[controller].materials).toEqual([
      { "*": "Material.default" },
      { headlights: "Material.lamp" },
      { windshield: "Material.glass" },
    ]);
    expect(controllers[`${controller}.paint`].materials).toEqual([
      { "*": "Material.default" },
    ]);
    for (const pass of passes.filter((pass) => pass.alias !== "lit")) {
      const { width, pixels } = readRgbaPng(`${directory}/${pass.texture}.png`);
      const translucent = new Map<string, boolean>();
      let hasGlass = false;
      for (const bone of pass.bones) {
        for (const cube of bone.cubes ?? []) {
          for (const {
            uv: [u, v],
            uv_size: [w, h],
          } of Object.values(cube.uv)) {
            const key = [u, v, w, h].join(",");
            if (!translucent.has(key)) {
              let glass = false;
              for (let y = Math.min(v, v + h); y < Math.max(v, v + h); y++) {
                for (let x = Math.min(u, u + w); x < Math.max(u, u + w); x++) {
                  const alpha = pixels.readUInt8((y * width + x) * 4 + 3);
                  if (alpha > 0 && alpha < 255) glass = true;
                }
              }
              translucent.set(key, glass);
            }
            if (translucent.get(key)) {
              expect(bone.name).toBe("windshield");
              hasGlass = true;
            }
          }
        }
      }
      expect(hasGlass).toBe(pass.alias === "default");
    }
  });

  it("keeps the shipped passes within 1600 cubes and every compound rotation in its named assembly", () => {
    const assemblies: Record<string, Cube[]> = JSON.parse(
      execFileSync(
        "python3",
        [
          "-I",
          "-c",
          `
import json, sys
sys.path.insert(0, "tools")
from sportsboat_model import DISPLAY, build_cubes
from sportsboat_export import GROUPS, _convert, display_shape
from cube_tilt import axis_count
members = {name: [] for name in GROUPS}
for cube in build_cubes():
    shape, _ = _convert(cube)
    if axis_count(shape) > 1:
        members[cube.group].append(shape)
display = display_shape(DISPLAY)
if axis_count(display) > 1:
    members["helm"].append(display)
print(json.dumps(members))
`,
        ],
        { encoding: "utf8", maxBuffer: 1024 * 1024 },
      ),
    );
    expect(
      Object.fromEntries(
        Object.entries(assemblies).map(([name, cubes]) => [name, cubes.length]),
      ),
    ).toEqual({
      hull: 420,
      deck: 131,
      stern: 24,
      windshield: 80,
      tower: 10,
      canopy: 67,
      seats: 69,
      helm: 419,
      headlights: 2,
    });
    const shape = (c: Cube) =>
      JSON.stringify([c.origin, c.size, c.pivot, c.rotation]);
    const owners = new Map(
      Object.entries(assemblies).flatMap(([name, cubes]) =>
        cubes.map((cube) => [shape(cube), name] as const),
      ),
    );
    const shipped = passes.flatMap((pass) =>
      pass.bones.flatMap((b) => b.cubes ?? []),
    );
    expect(shipped.length).toBeLessThanOrEqual(1600);
    const counts: Record<string, number> = {};
    for (const cube of shipped.filter(multipleAxes)) {
      const owner = owners.get(shape(cube));
      if (!owner)
        throw new Error(
          `Unregistered compound sports boat cube ${shape(cube)}`,
        );
      counts[owner] = (counts[owner] ?? 0) + 1;
    }
    // Split paint plates appear in two passes; fully buried pieces disappear after culling.
    expect(counts).toEqual({
      hull: 456,
      deck: 131,
      stern: 24,
      windshield: 78,
      tower: 10,
      canopy: 67,
      seats: 69,
      helm: 411,
      headlights: 4,
    });
  });
});
