import { readFileSync } from "node:fs";
import type { Paint } from "../../src/domain/shared/paint";
import { PAINT_VARIANT } from "../../src/test-pack/scenarios/support/paintContract";
import { defined } from "./defined";

interface VariantTextures {
  /** Pack-relative texture path without extension. */
  textureOf(paint: Paint): string;
}

/** How a painted entity's client shows a paint. */
export type PaintRender =
  | (VariantTextures & { kind: "perPaint" })
  | (VariantTextures & {
      kind: "tintedVariants";
      materialOf(paint: Paint): string;
      colorIndexOf(paint: Paint): number;
    })
  | {
      kind: "tinted";
      texture: string;
      material: string;
      colorIndexOf(paint: Paint): number;
    };

function readColorIndices(entity: string): (paint: Paint) => number {
  const groups = JSON.parse(
    readFileSync(
      `packs/yasu_ride_bp/entities/yasu_ride/${entity}.se.json`,
      "utf8",
    ),
  )["minecraft:entity"].component_groups;
  return (paint) => groups[`yasu_ride:paint_${paint}`]["minecraft:color"].value;
}

/** `entity` is the client entity file stem, such as "suv" or "tent". */
export function paintRenderOf(entity: string): PaintRender {
  const rp = "packs/yasu_ride_rp";
  const read = (path: string) =>
    JSON.parse(readFileSync(`${rp}/${path}`, "utf8"));
  const {
    textures,
    materials,
  }: { textures: Record<string, string>; materials: Record<string, string> } =
    read(`entity/yasu_ride/${entity}.ce.json`)["minecraft:client_entity"]
      .description;
  const controllers: Record<
    string,
    {
      arrays?: {
        textures?: Record<string, string[]>;
        materials?: Record<string, string[]>;
      };
      materials: Record<string, string>[];
      textures: string[];
    }
  > = read(`render_controllers/yasu_ride/${entity}.rc.json`).render_controllers;
  const paintController = Object.values(controllers).find(
    (controller) => controller.arrays?.textures?.["Array.paints"] !== undefined,
  );
  const slots = paintController?.arrays?.textures?.["Array.paints"];
  if (!paintController || slots === undefined) {
    const controller =
      controllers[`controller.render.yasu_ride.${entity}.paint`];
    const wildcard = controller?.materials.find((entry) => "*" in entry)?.["*"];
    const material = wildcard && materials[wildcard.replace("Material.", "")];
    if (!controller || material !== "entity_alphatest_change_color")
      throw new Error(`${entity} has no paint binding`);
    const slot = defined(controller.textures[0], `${entity} paint slot`);
    return {
      kind: "tinted",
      material,
      texture: defined(textures[slot.replace("Texture.", "")], slot),
      colorIndexOf: readColorIndices(entity),
    };
  }
  const textureOf = (paint: Paint) => {
    const slot = defined(
      slots[PAINT_VARIANT[paint]],
      `${entity} ${paint} texture slot`,
    );
    return defined(
      textures[slot.replace("Texture.", "")],
      `${entity} ${slot} texture`,
    );
  };
  if (
    !paintController.materials.some(
      (entry) => entry["*"] === "Array.paint_materials[query.variant]",
    )
  )
    return { kind: "perPaint", textureOf };

  const materialSlots = defined(
    paintController.arrays?.materials?.["Array.paint_materials"],
    `${entity} paint materials`,
  );
  return {
    kind: "tintedVariants",
    textureOf,
    materialOf(paint) {
      const slot = defined(
        materialSlots[PAINT_VARIANT[paint]],
        `${entity} ${paint} material slot`,
      );
      return defined(
        materials[slot.replace("Material.", "")],
        `${entity} ${slot} material`,
      );
    },
    colorIndexOf: readColorIndices(entity),
  };
}
