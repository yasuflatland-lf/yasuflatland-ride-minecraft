import { existsSync, readFileSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { jsonFileEntries, jsonFiles } from "../support/packFiles";
import { readRgbaPng } from "../support/png";

interface TexelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface RgbaImage {
  width: number;
  height: number;
  pixels: Buffer;
}

const oneTexel = { left: 0, top: 0, right: 1, bottom: 1 };

it("an opaque material rejects a transparent black texel", () => {
  const image = { width: 1, height: 1, pixels: Buffer.from([7, 7, 7, 0]) };
  expect(firstViolation("entity", image, oneTexel)).toEqual([0, 0]);
});

it("an opaque material accepts a coloured texel with partial alpha", () => {
  const image = {
    width: 1,
    height: 1,
    pixels: Buffer.from([120, 45, 22, 128]),
  };
  expect(firstViolation("entity", image, oneTexel)).toBeUndefined();
});

it("an alpha-tested material rejects alpha between 1 and 254", () => {
  const image = {
    width: 4,
    height: 1,
    pixels: Buffer.from([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 1, 0, 0, 0, 254]),
  };
  expect(firstViolation("entity_alphatest", image, oneTexel)).toBeUndefined();
  expect(
    firstViolation("entity_alphatest", image, {
      ...oneTexel,
      left: 1,
      right: 2,
    }),
  ).toBeUndefined();
  for (const x of [2, 3]) {
    expect(
      firstViolation("entity_alphatest_change_color", image, {
        ...oneTexel,
        left: x,
        right: x + 1,
      }),
    ).toEqual([x, 0]);
  }
});

function firstViolation(
  material: string,
  image: RgbaImage,
  rect: TexelRect,
): [number, number] | undefined {
  const opaque = material === "entity";
  if (!opaque && !material.startsWith("entity_alphatest")) return;
  for (let y = rect.top; y < rect.bottom; y++) {
    for (let x = rect.left; x < rect.right; x++) {
      const i = (y * image.width + x) * 4;
      const alpha = image.pixels.readUInt8(i + 3);
      if (opaque) {
        if (
          alpha === 0 &&
          image.pixels.readUInt8(i) < 8 &&
          image.pixels.readUInt8(i + 1) < 8 &&
          image.pixels.readUInt8(i + 2) < 8
        ) {
          return [x, y];
        }
      } else if (alpha > 0 && alpha < 255) {
        return [x, y];
      }
    }
  }
  return undefined;
}

type Bindings = Record<string, string>;
type Pair = [number, number];
type Face = { uv: Pair; uv_size?: Pair };
type Cube = { uv?: Pair | Record<string, Face> };
type Geometry = {
  description: {
    identifier: string;
    texture_width?: number;
    texture_height?: number;
  };
  bones?: { name: string; cubes?: Cube[] }[];
};
type Controller = {
  geometry?: string;
  textures?: string[];
  materials?: Bindings[];
  arrays?: Partial<
    Record<"geometries" | "textures" | "materials", Record<string, string[]>>
  >;
  part_visibility?: Record<string, string | boolean | number>[];
};
type Client = {
  geometry?: Bindings;
  textures?: Bindings;
  materials?: Bindings;
  render_controllers?: (string | Bindings)[];
};

const pack = "packs/yasu_ride_rp";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function lastMatch<T>(rules: Record<string, T>[], bone: string) {
  return rules
    .flatMap((rule) =>
      Object.entries(rule).filter(([pattern]) => matchesGlob(bone, pattern)),
    )
    .at(-1)?.[1];
}

function texelSpan(
  start: number,
  size: number,
  pixels: number,
  uvSize: number,
): Pair {
  const a = (start * pixels) / uvSize;
  const b = ((start + size) * pixels) / uvSize;
  // Ignore floating-point error at integral boundaries. A sub-texel UV still samples a texel.
  const low = Math.floor(Math.min(a, b) + 1e-6);
  const high = Math.ceil(Math.max(a, b) - 1e-6);
  return [Math.max(0, low), Math.min(pixels, Math.max(low + 1, high))];
}

function conditionalBranches(expression: string): string[] | undefined {
  let depth = 0;
  let question = -1;
  let nested = 0;
  let wrapped = expression.startsWith("(");
  // A property name can contain a colon. Only the matching Molang separator splits the branches.
  for (const { 0: token, index } of expression.matchAll(
    /'[^']*'|"[^"]*"|[()[\]?:]/g,
  )) {
    if (token === "(" || token === "[") depth++;
    if (token === ")" || token === "]") depth--;
    if (depth !== 0) continue;
    if (token === "?") {
      if (question === -1) question = index;
      else nested++;
    }
    if (token === ":" && question !== -1) {
      if (nested === 0) {
        return [
          expression.slice(question + 1, index),
          expression.slice(index + 1),
        ];
      }
      nested--;
    }
    if (token === ")" && wrapped) {
      if (index === expression.length - 1) return [expression.slice(1, -1)];
      wrapped = false;
    }
  }
}

function auditPack() {
  const geometries = new Map(
    jsonFiles(join(pack, "models"))
      .flatMap((file) => file["minecraft:geometry"] as Geometry[])
      .map((geometry) => [geometry.description.identifier, geometry]),
  );
  const controllers = new Map(
    jsonFiles(join(pack, "render_controllers")).flatMap((file) =>
      Object.entries(file.render_controllers as Record<string, Controller>),
    ),
  );
  // This render controller is built into the engine.
  controllers.set("controller.render.default", {
    geometry: "Geometry.default",
    textures: ["Texture.default"],
    materials: [{ "*": "Material.default" }],
  });
  const decoded = new Map<string, { image: RgbaImage } | { reason: string }>();
  const skipped = new Map<string, Set<string>>();
  const opaqueViolations: string[] = [];
  const alphaTestViolations: string[] = [];
  let opaqueFaces = 0;
  let alphaTestFaces = 0;

  function skip(scope: string, reason: string, item: string) {
    const key = `${scope} / ${reason}`;
    const items = skipped.get(key) ?? new Set();
    items.add(item);
    skipped.set(key, items);
  }

  function resolve(
    kind: "geometry" | "texture" | "material",
    expression: string | undefined,
    bindings: Bindings,
    controller: Controller,
    scope: string,
  ): string[] {
    const arrayKind = {
      geometry: "geometries",
      texture: "textures",
      material: "materials",
    } as const;
    const arrays = controller.arrays?.[arrayKind[kind]] ?? {};
    function expand(value: string, visited: string[]): string[] {
      const branches = conditionalBranches(value);
      if (branches) {
        return branches.flatMap((branch) => expand(branch.trim(), visited));
      }
      const [, array] = /^(array\.\w+)\[.+\]$/i.exec(value) ?? [];
      if (array) {
        const name = array.toLowerCase();
        const entries = Object.entries(arrays).find(
          ([key]) => key.toLowerCase() === name,
        )?.[1];
        if (!entries?.length || visited.includes(name)) {
          skip(scope, `unresolved ${kind} array`, value);
          return [];
        }
        // Include every possible array member without evaluating the Molang index.
        return entries.flatMap((entry) =>
          expand(entry.trim(), [...visited, name]),
        );
      }
      const [, reference] =
        new RegExp(`^${kind}\\.(\\w+)$`, "i").exec(value) ?? [];
      const bound = reference && bindings[reference.toLowerCase()];
      if (bound) return [bound];
      skip(scope, `unresolved ${kind} binding`, value || "(empty)");
      return [];
    }
    return [...new Set(expand(expression?.trim() ?? "", []))];
  }

  function texture(path: string, scope: string) {
    let result = decoded.get(path);
    if (!result) {
      const file = join(pack, `${path}.png`);
      if (!existsSync(file)) {
        result = {
          reason: existsSync(join(pack, `${path}.tga`))
            ? "non-PNG texture"
            : "missing texture",
        };
      } else {
        const header = readFileSync(file).subarray(0, 26);
        if (!header.subarray(0, 8).equals(pngSignature)) {
          result = { reason: "non-PNG texture" };
        } else if (header[24] !== 8 || header[25] !== 6) {
          result = { reason: "non-8-bit RGBA PNG" };
        } else {
          result = { image: readRgbaPng(file) };
        }
      }
      decoded.set(path, result);
    }
    if ("image" in result) return result.image;
    skip(scope, result.reason, path);
  }

  const clients = ["entity", "attachables"].flatMap((dir) =>
    jsonFileEntries(join(pack, dir)).map(({ path, json }) => ({
      path: `${dir}/${path}`,
      json,
    })),
  );
  for (const { path, json } of clients) {
    const entry = (json["minecraft:client_entity"] ??
      json["minecraft:attachable"]) as { description?: Client } | undefined;
    const client = entry?.description;
    if (!client) {
      skip(path, "missing client description", "(none)");
      continue;
    }
    const ids = (client.render_controllers ?? []).flatMap((entry) => {
      if (typeof entry === "string") return [entry];
      const names = Object.keys(entry);
      return names.length ? names : [""];
    });
    if (ids.length === 0) skip(path, "no render controllers", "(none)");
    for (const id of ids) {
      const scope = `${path} / ${id}`;
      const controller = controllers.get(id);
      if (!controller) {
        skip(path, "missing render controller", id || "(empty)");
        continue;
      }
      const models = resolve(
        "geometry",
        controller.geometry,
        client.geometry ?? {},
        controller,
        scope,
      );
      const [base, ...layers] = controller.textures ?? [];
      for (const [index, layer] of layers.entries()) {
        skip(
          scope,
          "texture slot after base colour",
          `[${index + 1}] ${layer}`,
        );
      }
      const images = resolve(
        "texture",
        base,
        client.textures ?? {},
        controller,
        scope,
      ).map((path) => ({ path, image: texture(path, scope) }));
      for (const model of models) {
        const geometry = geometries.get(model);
        if (!geometry) {
          skip(scope, "missing geometry", model);
          continue;
        }
        const view = `${scope} / ${model}`;
        const { texture_width: uvWidth, texture_height: uvHeight } =
          geometry.description;
        if (!uvWidth || !uvHeight) {
          skip(view, "missing UV dimensions", model);
          continue;
        }
        for (const { name, cubes } of geometry.bones ?? []) {
          const visibility = lastMatch(controller.part_visibility ?? [], name);
          if (
            visibility === false ||
            visibility === "false" ||
            visibility === 0 ||
            visibility === "0"
          ) {
            skip(view, "hidden bone", name);
            continue;
          }
          const binding = lastMatch(controller.materials ?? [], name);
          if (binding === undefined)
            skip(view, "no matching material pattern", name);
          const materials =
            binding !== undefined
              ? resolve(
                  "material",
                  binding,
                  client.materials ?? {},
                  controller,
                  `${view} / ${name}`,
                )
              : [];

          if (!cubes?.length) continue;
          const checkedMaterials = materials.filter((material) => {
            if (
              material === "entity" ||
              material.startsWith("entity_alphatest")
            ) {
              return true;
            }
            skip(view, `material outside alpha checks (${material})`, name);
            return false;
          });
          for (const [index, cube] of cubes.entries()) {
            if (!cube.uv || Array.isArray(cube.uv)) {
              skip(view, "box UV", `${name}[${index}]`);
              continue;
            }
            for (const material of checkedMaterials) {
              const opaque = material === "entity";
              for (const { path, image } of images) {
                if (!image) continue;
                for (const [side, face] of Object.entries(cube.uv)) {
                  const [u, v] = face.uv;
                  const [du, dv] = face.uv_size ?? [1, 1];
                  const [left, right] = texelSpan(u, du, image.width, uvWidth);
                  const [top, bottom] = texelSpan(
                    v,
                    dv,
                    image.height,
                    uvHeight,
                  );
                  const label = `${name}[${index}].${side} / ${path}`;
                  if (left >= right || top >= bottom) {
                    skip(view, "UV outside texture", label);
                    continue;
                  }
                  if (opaque) opaqueFaces++;
                  else alphaTestFaces++;
                  const texel = firstViolation(material, image, {
                    left,
                    right,
                    top,
                    bottom,
                  });
                  if (texel) {
                    const violations = opaque
                      ? opaqueViolations
                      : alphaTestViolations;
                    violations.push(
                      `${view} / ${label} / ${material} at (${texel.join(", ")})`,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  return {
    opaqueViolations,
    alphaTestViolations,
    opaqueFaces,
    alphaTestFaces,
    skipped: [...skipped]
      .map(([scope, items]) => `${scope}: ${[...items].sort().join(", ")}`)
      .sort(),
  };
}

let audit: ReturnType<typeof auditPack>;
beforeAll(() => {
  audit = auditPack();
});

it("faces on entity never sample transparent black", () => {
  expect(audit.opaqueViolations).toEqual([]);
});

it("faces on alpha-tested materials sample only alpha 0 or 255", () => {
  expect(audit.alphaTestViolations).toEqual([]);
});

it("checks faces of both material classes", () => {
  expect(audit.opaqueFaces).toBeGreaterThan(0);
  expect(audit.alphaTestFaces).toBeGreaterThan(0);
});

it("accounts for every unresolved or skipped item", () => {
  expect(audit.skipped.join("\n")).toMatchInlineSnapshot(`
    "attachables/yasu_ride/boots.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.boots / material outside alpha checks (armor): leftLeg, rightLeg
    attachables/yasu_ride/boots.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.boots / material outside alpha checks (armor_enchanted): leftLeg, rightLeg
    attachables/yasu_ride/boots.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/boots.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/boots.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/long_hair_wig.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.long_hair_wig / material outside alpha checks (armor): head
    attachables/yasu_ride/long_hair_wig.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.long_hair_wig / material outside alpha checks (armor_enchanted): head
    attachables/yasu_ride/long_hair_wig.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/long_hair_wig.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/long_hair_wig.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/ponytail_wig.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.ponytail_wig / material outside alpha checks (armor): head
    attachables/yasu_ride/ponytail_wig.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.ponytail_wig / material outside alpha checks (armor_enchanted): head
    attachables/yasu_ride/ponytail_wig.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/ponytail_wig.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/ponytail_wig.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/sandals.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.sandals / material outside alpha checks (armor): leftLeg, rightLeg
    attachables/yasu_ride/sandals.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.sandals / material outside alpha checks (armor_enchanted): leftLeg, rightLeg
    attachables/yasu_ride/sandals.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/sandals.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/sandals.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/shorts.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.shorts / material outside alpha checks (armor): body, leftLeg, rightLeg
    attachables/yasu_ride/shorts.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.shorts / material outside alpha checks (armor_enchanted): body, leftLeg, rightLeg
    attachables/yasu_ride/shorts.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/shorts.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/shorts.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/sneakers.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.sneakers / material outside alpha checks (armor): leftLeg, rightLeg
    attachables/yasu_ride/sneakers.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.sneakers / material outside alpha checks (armor_enchanted): leftLeg, rightLeg
    attachables/yasu_ride/sneakers.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/sneakers.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/sneakers.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/t_shirt.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.t_shirt / material outside alpha checks (armor): body, leftArm, rightArm
    attachables/yasu_ride/t_shirt.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.t_shirt / material outside alpha checks (armor_enchanted): body, leftArm, rightArm
    attachables/yasu_ride/t_shirt.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/t_shirt.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/t_shirt.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/trousers.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.trousers / material outside alpha checks (armor): body, leftLeg, rightLeg
    attachables/yasu_ride/trousers.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.trousers / material outside alpha checks (armor_enchanted): body, leftLeg, rightLeg
    attachables/yasu_ride/trousers.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/trousers.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/trousers.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    attachables/yasu_ride/twin_tail_wig.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.twin_tail_wig / material outside alpha checks (armor): head
    attachables/yasu_ride/twin_tail_wig.attachable.json / controller.render.yasu_ride.wardrobe / geometry.yasu_ride.twin_tail_wig / material outside alpha checks (armor_enchanted): head
    attachables/yasu_ride/twin_tail_wig.attachable.json / controller.render.yasu_ride.wardrobe / non-PNG texture: textures/entity/yasu_ride/wardrobe_dyed
    attachables/yasu_ride/twin_tail_wig.attachable.json / controller.render.yasu_ride.wardrobe / texture slot after base colour: [1] Texture.enchanted
    attachables/yasu_ride/twin_tail_wig.attachable.json / controller.render.yasu_ride.wardrobe / unresolved texture binding: variable.trim_path
    entity/yasu_ride/bulldozer.ce.json / controller.render.yasu_ride.bulldozer / geometry.yasu_ride.bulldozer / material outside alpha checks (entity_alphablend): door_glass, glass
    entity/yasu_ride/bulldozer.ce.json / controller.render.yasu_ride.bulldozer.lit / geometry.yasu_ride.bulldozer / hidden bone: blade, blade_rig, blade_wide, body, door_glass, door_l, glass, idler_front_l, idler_front_r, idler_rear_l, idler_rear_r, lift_cylinder_l, lift_cylinder_r, lift_rod_l, lift_rod_r, propeller, root, seat_0, sprocket_l, sprocket_r, track_l_0, track_l_1, track_l_2, track_r_0, track_r_1, track_r_2
    entity/yasu_ride/bulldozer.ce.json / controller.render.yasu_ride.bulldozer.lit / geometry.yasu_ride.bulldozer / material outside alpha checks (entity_emissive): beacon, headlights
    entity/yasu_ride/bulldozer.ce.json / controller.render.yasu_ride.bulldozer.monitor / geometry.yasu_ride.bulldozer_monitor / material outside alpha checks (entity_emissive): screen_blade_switch_down, screen_blade_switch_up, screen_road_paver_switch_off, screen_road_paver_switch_on, screen_wide_blade_switch_normal, screen_wide_blade_switch_wide
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper / geometry.yasu_ride.camper / hidden bone: glow_fl, glow_fr, glow_rl, glow_rr, mirror
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper / geometry.yasu_ride.camper / material outside alpha checks (entity_alphablend): door_glass, glass
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.drawer_items / geometry.yasu_ride.camper.drawer_items / hidden bone: body, drawer_bottom, drawer_top, root
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.drawer_items / geometry.yasu_ride.camper.drawer_items / material outside alpha checks (entity_alphablend): drawer_bottom_item_sugar_pot, drawer_top_item_sugar_pot
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.glow / geometry.yasu_ride.camper / hidden bone: body, bunk, cabinet_sink_door, cabinet_stove_door, ceiling_lights, door_entry, door_glass, drawer_bottom, drawer_top, fridge_bottom_door, fridge_top_door, glass, headlights, mirror, root, seat_0, seat_1, seat_2, seat_3, shower_door, steering, wheel_fl, wheel_fr, wheel_rl, wheel_rr
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.glow / geometry.yasu_ride.camper / material outside alpha checks (entity_emissive): glow_fl, glow_fr, glow_rl, glow_rr
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.lit / geometry.yasu_ride.camper / hidden bone: body, bunk, cabinet_sink_door, cabinet_stove_door, door_entry, door_glass, drawer_bottom, drawer_top, fridge_bottom_door, fridge_top_door, glass, glow_fl, glow_fr, glow_rl, glow_rr, mirror, root, seat_0, seat_1, seat_2, seat_3, shower_door, steering, wheel_fl, wheel_fr, wheel_rl, wheel_rr
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.lit / geometry.yasu_ride.camper / material outside alpha checks (entity_emissive): ceiling_lights, headlights
    entity/yasu_ride/camper.ce.json / controller.render.yasu_ride.camper.mirror / geometry.yasu_ride.camper / hidden bone: body, bunk, cabinet_sink_door, cabinet_stove_door, ceiling_lights, door_entry, door_glass, drawer_bottom, drawer_top, fridge_bottom_door, fridge_top_door, glass, glow_fl, glow_fr, glow_rl, glow_rr, headlights, root, seat_0, seat_1, seat_2, seat_3, shower_door, steering, wheel_fl, wheel_fr, wheel_rl, wheel_rr
    entity/yasu_ride/gas_lantern.ce.json / controller.render.yasu_ride.gas_lantern / geometry.yasu_ride.gas_lantern / material outside alpha checks (entity_alphablend): glass
    entity/yasu_ride/gas_lantern.ce.json / controller.render.yasu_ride.gas_lantern / geometry.yasu_ride.gas_lantern / material outside alpha checks (entity_emissive): flame
    entity/yasu_ride/player.ce.json / controller.render.yasu_ride.player.first_person_scooter / missing geometry: geometry.humanoid.custom
    entity/yasu_ride/player.ce.json / controller.render.yasu_ride.player.first_person_scooter / missing texture: textures/entity/steve
    entity/yasu_ride/player.ce.json / missing render controller: controller.render.player.first_person, controller.render.player.first_person_spectator, controller.render.player.map, controller.render.player.third_person, controller.render.player.third_person_spectator
    entity/yasu_ride/roof_tent.ce.json / controller.render.yasu_ride.roof_tent / geometry.yasu_ride.roof_tent / material outside alpha checks (entity_alphablend): body, fabric, flap, ladder, sleeping_bag
    entity/yasu_ride/roof_tent.ce.json / controller.render.yasu_ride.roof_tent / geometry.yasu_ride.roof_tent_suv / material outside alpha checks (entity_alphablend): body, fabric, flap, ladder, sleeping_bag
    entity/yasu_ride/scooter.ce.json / controller.render.yasu_ride.scooter / geometry.yasu_ride.scooter / hidden bone: glow_front, glow_rear
    entity/yasu_ride/scooter.ce.json / controller.render.yasu_ride.scooter.glow / geometry.yasu_ride.scooter_lit / hidden bone: body, headlights, root, seat_0, seat_1, stand, steer, tail_lights, wheel_front, wheel_front_fold, wheel_front_strut, wheel_rear, wheel_rear_fold, wheel_rear_stem, wheel_rear_strut
    entity/yasu_ride/scooter.ce.json / controller.render.yasu_ride.scooter.glow / geometry.yasu_ride.scooter_lit / material outside alpha checks (entity_emissive): glow_front, glow_rear
    entity/yasu_ride/scooter.ce.json / controller.render.yasu_ride.scooter.lit / geometry.yasu_ride.scooter_lit / hidden bone: body, glow_front, glow_rear, root, seat_0, seat_1, stand, steer, wheel_front, wheel_front_fold, wheel_front_strut, wheel_rear, wheel_rear_fold, wheel_rear_stem, wheel_rear_strut
    entity/yasu_ride/scooter.ce.json / controller.render.yasu_ride.scooter.lit / geometry.yasu_ride.scooter_lit / material outside alpha checks (entity_emissive): headlights, tail_lights
    entity/yasu_ride/scooter.ce.json / controller.render.yasu_ride.scooter.paint / geometry.yasu_ride.scooter_paint / hidden bone: glow_front, glow_rear
    entity/yasu_ride/sportsboat.ce.json / controller.render.yasu_ride.sportsboat / geometry.yasu_ride.sportsboat / material outside alpha checks (entity_alphablend): windshield
    entity/yasu_ride/sportsboat.ce.json / controller.render.yasu_ride.sportsboat.lit / geometry.yasu_ride.sportsboat_lit / hidden bone: body, root, windshield
    entity/yasu_ride/sportsboat.ce.json / controller.render.yasu_ride.sportsboat.lit / geometry.yasu_ride.sportsboat_lit / material outside alpha checks (entity_emissive): headlights
    entity/yasu_ride/sportsboat.ce.json / controller.render.yasu_ride.sportsboat.monitor / geometry.yasu_ride.sportsboat_monitor / hidden bone: root
    entity/yasu_ride/sportsboat.ce.json / controller.render.yasu_ride.sportsboat.monitor / geometry.yasu_ride.sportsboat_monitor / material outside alpha checks (entity_emissive): screen_icebreaker_switch_off, screen_icebreaker_switch_on
    entity/yasu_ride/suv.ce.json / controller.render.yasu_ride.suv / geometry.yasu_ride.suv / material outside alpha checks (entity_emissive_alpha): arm_fl, arm_fr, arm_rl, arm_rr, body, door_fl, door_fr, door_rl, door_rr, glow_fl, glow_fr, glow_rl, glow_rr, prop_rl, prop_rr, rear_glass, sub_arm_rl, sub_arm_rr, wheel_fl, wheel_fr, wheel_rl, wheel_rr, windows_sealed
    entity/yasu_ride/suv.ce.json / controller.render.yasu_ride.suv.lit / geometry.yasu_ride.suv / hidden bone: arm_fl, arm_fr, arm_rl, arm_rr, body, door_fl, door_fr, door_rl, door_rr, glow_fl, glow_fr, glow_rl, glow_rr, prop_rl, prop_rr, rear_glass, root, seat_0, seat_1, seat_2, seat_3, sub_arm_rl, sub_arm_rr, wheel_fl, wheel_fr, wheel_rl, wheel_rr, windows_sealed
    entity/yasu_ride/suv.ce.json / controller.render.yasu_ride.suv.lit / geometry.yasu_ride.suv / material outside alpha checks (entity_emissive): headlights, tail_lights
    entity/yasu_ride/tent.ce.json / controller.render.yasu_ride.tent / geometry.yasu_ride.tent / material outside alpha checks (entity_emissive): lantern_glass
    entity/yasu_ride/toilet.ce.json / controller.render.yasu_ride.toilet / geometry.yasu_ride.toilet / material outside alpha checks (entity_alphablend): water
    entity/yasu_ride/washstand.ce.json / controller.render.yasu_ride.washstand / geometry.yasu_ride.washstand / hidden bone: film, foam, foam_0, foam_1, foam_2, foam_3, foam_4, foam_5, foam_6, foam_7, foam_8, foam_9, splash, splash_0, splash_1, splash_2, splash_3, splash_4, splash_5, splash_6, splash_7, stream
    entity/yasu_ride/washstand.ce.json / controller.render.yasu_ride.washstand.water / geometry.yasu_ride.washstand / hidden bone: basin, deck, drain, drawer, floor, frame, overflow, root, tap, tap_lever, top
    entity/yasu_ride/washstand.ce.json / controller.render.yasu_ride.washstand.water / geometry.yasu_ride.washstand / material outside alpha checks (entity_alphablend): film, foam_0, foam_1, foam_2, foam_3, foam_4, foam_5, foam_6, foam_7, foam_8, foam_9, splash_0, splash_1, splash_2, splash_3, splash_4, splash_5, splash_6, splash_7, stream"
  `);
});
