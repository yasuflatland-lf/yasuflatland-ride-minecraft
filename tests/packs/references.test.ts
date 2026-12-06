// Every name one pack file uses must be defined by another, or the game drops
// it silently: a missing geometry or texture draws nothing, and a missing lang
// key shows the raw key. These checks walk every file so new content is
// covered without a new test.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { VEHICLE_KINDS } from "../../src/domain/vehicle/kind";
import { HEADLIGHT_SWITCH_TYPE } from "../../src/infrastructure/shared/identifiers";
import {
  DECK_SEAT_TYPE,
  ENTITY_TYPE,
  EQUIPMENT_SWITCH_TYPES,
  ITEM_TYPE,
  VEHICLE_FAMILY,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";
import {
  type Attachable,
  readAttachables,
  VANILLA_ATTACHABLE_TEXTURES,
} from "../support/attachables";
import { readLang } from "../support/lang";
import {
  type Json,
  jsonFileEntries,
  jsonFiles,
  packFiles,
} from "../support/packFiles";

import { expectUniqueTextureBindings } from "../support/textureBindings";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RP = join(REPO_ROOT, "packs/yasu_ride_rp");
const BP = join(REPO_ROOT, "packs/yasu_ride_bp");
// Textures the game ships, so the pack has no PNG for them.
const VANILLA_TEXTURES = new Set(["textures/particle/particles"]);
// Bedrock provides the standard armor and default entity controllers.
const VANILLA_ATTACHABLE_RENDER_CONTROLLERS = new Set([
  "controller.render.armor",
  "controller.render.default",
]);
// Wearables use Bedrock's armor, enchantment, and standard entity materials.
const VANILLA_ATTACHABLE_MATERIALS = new Set([
  "armor",
  "armor_enchanted",
  "entity",
  "entity_alphatest",
  "entity_alphatest_change_color",
  "entity_alphatest_change_color_glint",
  "entity_change_color",
]);
const locales: string[] = JSON.parse(
  readFileSync(join(RP, "texts/languages.json"), "utf8"),
);

function definedKeys(dir: string, key: string): Set<string> {
  return new Set(
    jsonFiles(join(RP, dir)).flatMap((file) =>
      Object.keys((file[key] as Json | undefined) ?? {}),
    ),
  );
}

/** A render controller or animate entry is a name or { name: condition }. */
function nameOf(entry: string | Json): string {
  return typeof entry === "string" ? entry : (Object.keys(entry)[0] ?? "");
}

function textureMissing(path: string): boolean {
  return (
    !VANILLA_TEXTURES.has(path) &&
    !existsSync(join(RP, `${path}.png`)) &&
    !existsSync(join(RP, `${path}.tga`))
  );
}

interface ClientEntity {
  identifier: string;
  geometry?: Record<string, string>;
  animations?: Record<string, string>;
  textures?: Record<string, string>;
  render_controllers?: (string | Json)[];
}

const clientEntityExceptions = new Map([
  [
    "yasu_ride/player.ce.json",
    {
      identifier: "minecraft:player",
      reason:
        "Bedrock supplies this override's assets and server entity (ADR 0238).",
    },
  ],
]);
const clientEntities: ClientEntity[] = jsonFileEntries(join(RP, "entity"))
  .filter(
    ({ path, json }) =>
      (json["minecraft:client_entity"] as { description: ClientEntity })
        .description.identifier !==
      clientEntityExceptions.get(path)?.identifier,
  )
  .map(
    ({ json }) =>
      (json["minecraft:client_entity"] as { description: ClientEntity })
        .description,
  );
const geometries = new Set(
  jsonFiles(join(RP, "models")).flatMap((f) =>
    (
      (f["minecraft:geometry"] as { description: { identifier: string } }[]) ??
      []
    ).map((g) => g.description.identifier),
  ),
);
const animations = new Set([
  ...definedKeys("animations", "animations"),
  ...definedKeys("animation_controllers", "animation_controllers"),
]);
const renderControllers = new Set([
  // Bedrock supplies this controller without a pack definition.
  "controller.render.default",
  ...definedKeys("render_controllers", "render_controllers"),
]);
const itemTextures = (
  JSON.parse(readFileSync(join(RP, "textures/item_texture.json"), "utf8")) as {
    texture_data: Record<string, { textures: string | string[] }>;
  }
).texture_data;
interface BpEntity {
  description: { identifier: string };
  components?: { "minecraft:type_family"?: { family?: string[] } };
}

const bpEntities: BpEntity[] = jsonFiles(join(BP, "entities")).map(
  (f) => f["minecraft:entity"] as BpEntity,
);
const bpEntityIds = bpEntities.map((e) => e.description.identifier);
const bpItems = jsonFiles(join(BP, "items")).map(
  (f) =>
    f["minecraft:item"] as {
      description: { identifier: string };
      components: {
        "minecraft:icon"?:
          | string
          | { texture: string }
          | { textures: { default: string; dyed?: string } };
      };
    },
);

function attachableTextureIndex(files: readonly string[]): Set<string> {
  return new Set([
    ...VANILLA_ATTACHABLE_TEXTURES,
    ...files
      .filter((path) => path.endsWith(".png") || path.endsWith(".tga"))
      .map((path) => `textures/${path.slice(0, -4)}`),
  ]);
}

const attachables = readAttachables(RP);
const attachableReferences = {
  geometries,
  animations,
  materials: VANILLA_ATTACHABLE_MATERIALS,
  renderControllers: new Set([
    ...renderControllers,
    ...VANILLA_ATTACHABLE_RENDER_CONTROLLERS,
  ]),
  items: new Set(bpItems.map(({ description }) => description.identifier)),
  textures: attachableTextureIndex(packFiles(join(RP, "textures"))),
};

function unknownReferences(
  kind: string,
  names: readonly string[],
  known: ReadonlySet<string>,
): string[] {
  return names
    .filter((name) => !known.has(name))
    .map((name) => `Unknown ${kind}: ${name}`);
}

function attachableProblems(attachable: Attachable): string[] {
  const known = attachableReferences;
  return [
    ...unknownReferences(
      "geometry",
      Object.values(attachable.geometry),
      known.geometries,
    ),
    ...unknownReferences(
      "material",
      Object.values(attachable.materials),
      known.materials,
    ),
    ...unknownReferences("item", Object.keys(attachable.items), known.items),
    ...unknownReferences(
      "texture",
      Object.values(attachable.textures),
      known.textures,
    ),
    ...unknownReferences(
      "render controller",
      attachable.renderControllers,
      known.renderControllers,
    ),
    ...unknownReferences(
      "animation",
      Object.values(attachable.animations).filter(
        (name) => !name.startsWith("animation.armor."),
      ),
      known.animations,
    ),
  ];
}

it("covers at least 25 client entities for texture bindings", () => {
  expect(clientEntities.length).toBeGreaterThanOrEqual(25);
});

it.each(clientEntities)(
  "$identifier binds textures with unique colour and MER content",
  ({ textures }) => {
    expect(Object.keys(textures ?? {})).not.toHaveLength(0);
    expectUniqueTextureBindings(textures ?? {});
  },
);

describe("Resource Pack and Behavior Pack references", () => {
  it("finds the content to check", () => {
    expect(attachables.length).toBeGreaterThan(0);
    expect(clientEntities.length).toBeGreaterThan(0);
    expect(bpEntityIds.length).toBeGreaterThan(0);
    expect(bpItems.length).toBeGreaterThan(0);
  });

  it("resolves a pack attachable texture supplied only as TGA", () => {
    const textures = attachableTextureIndex(["entity/shirt.tga"]);
    expect(
      unknownReferences("texture", ["textures/entity/shirt"], textures),
    ).toEqual([]);
  });

  it.each(attachables)(
    "$path resolves every attachable reference",
    (attachable) => {
      expect(attachableProblems(attachable)).toEqual([]);
    },
  );

  it.each([
    ["geometry", { geometry: { default: "missing" } }],
    ["material", { materials: { default: "missing" } }],
    ["item", { items: { missing: "1" } }],
    ["texture", { textures: { default: "missing" } }],
    ["render controller", { renderControllers: ["missing"] }],
    ["animation", { animations: { offset: "missing" } }],
  ] as const)("reports an unknown attachable %s", (kind, binding) => {
    const fixture: Attachable = {
      path: "attachables/sample/example.attachable.json",
      identifier: "sample:example",
      items: {},
      geometry: {},
      materials: {},
      textures: {},
      renderControllers: [],
      animations: {},
      ...binding,
    };
    expect(attachableProblems(fixture)).toEqual([`Unknown ${kind}: missing`]);
  });

  it("every client entity names geometry, animations, and render controllers the pack defines", () => {
    for (const entity of clientEntities) {
      for (const g of Object.values(entity.geometry ?? {}))
        expect(geometries, `${entity.identifier}: ${g}`).toContain(g);
      for (const a of Object.values(entity.animations ?? {}))
        expect(animations, `${entity.identifier}: ${a}`).toContain(a);
      for (const r of entity.render_controllers ?? [])
        expect(
          renderControllers,
          `${entity.identifier}: ${nameOf(r)}`,
        ).toContain(nameOf(r));
    }
  });

  it("every texture a client entity or particle names has an image", () => {
    const paths = [
      ...clientEntities.flatMap((e) => Object.values(e.textures ?? {})),
      ...jsonFiles(join(RP, "particles")).map(
        (f) =>
          (
            f.particle_effect as {
              description: { basic_render_parameters: { texture: string } };
            }
          ).description.basic_render_parameters.texture,
      ),
    ];
    expect(paths.filter(textureMissing)).toEqual([]);
  });

  it("every item atlas texture has a PNG for the inventory", () => {
    const paths = Object.values(itemTextures).flatMap(
      (entry) => entry.textures,
    );
    expect(
      paths.filter((path) => !existsSync(join(RP, `${path}.png`))),
    ).toEqual([]);
  });

  it("every item icon is a key in item_texture.json", () => {
    for (const item of bpItems) {
      const icon = item.components["minecraft:icon"];
      const keys =
        typeof icon === "string"
          ? [icon]
          : icon && "textures" in icon
            ? Object.values(icon.textures)
            : [icon?.texture];
      expect(keys.length, item.description.identifier).toBeGreaterThan(0);
      for (const key of keys) {
        expect(
          Object.keys(itemTextures),
          item.description.identifier,
        ).toContain(key);
      }
    }
  });

  it("every entity and item has a name in each locale", () => {
    const keys = [
      ...bpEntityIds.map((id) => `entity.${id}.name`),
      ...bpItems.map((i) => `item.${i.description.identifier}.name`),
    ];
    expect(bpEntityIds.length).toBeGreaterThanOrEqual(25);
    expect(bpItems.length).toBeGreaterThanOrEqual(53);
    expect(locales).toEqual(expect.arrayContaining(["en_US", "ja_JP"]));
    for (const locale of locales) {
      const defined = readLang(join(RP, `texts/${locale}.lang`));
      expect(
        keys.filter((key) => !defined.get(key)?.trim()),
        locale,
      ).toEqual([]);
    }
  });

  it("each Behavior Pack entity has a client entity with the same identifier", () => {
    expect(clientEntities.map((e) => e.identifier).sort()).toEqual(
      [...bpEntityIds].sort(),
    );
  });

  it("defines the identifiers the script uses", () => {
    expect(bpEntityIds).toEqual(
      expect.arrayContaining([...Object.values(ENTITY_TYPE), DECK_SEAT_TYPE]),
    );
    expect(bpItems.map((i) => i.description.identifier)).toEqual(
      expect.arrayContaining([
        ...Object.values(ITEM_TYPE),
        HEADLIGHT_SWITCH_TYPE,
        ...EQUIPMENT_SWITCH_TYPES,
      ]),
    );
  });

  // The adapter finds vehicles by this family and skips an entity without it
  // silently, so the vehicle would never be driven.
  it("every vehicle entity lists the vehicle family", () => {
    for (const kind of VEHICLE_KINDS) {
      const entity = bpEntities.find(
        (e) => e.description.identifier === ENTITY_TYPE[kind],
      );
      expect(
        entity?.components?.["minecraft:type_family"]?.family,
        kind,
      ).toEqual([VEHICLE_FAMILY, "inanimate"]);
    }
  });
});
