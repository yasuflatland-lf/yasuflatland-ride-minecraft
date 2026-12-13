import { readFileSync } from "node:fs";
import type { Paint } from "../../src/domain/shared/paint";
import { PAINT_VARIANT } from "../../src/test-pack/scenarios/support/paintContract";
import { defined } from "./defined";

/** How a painted entity's client shows a paint. */
export type PaintRender =
  | {
      kind: "perPaint" | "tintedVariants";
      /** Pack-relative texture path without extension. */
      textureOf(paint: Paint): string;
    }
  | {
      kind: "tinted";
      texture: string;
      material: string;
      colorIndexOf(paint: Paint): number;
    };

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
      arrays?: { textures?: Record<string, string[]> };
      materials: Record<string, string>[];
      textures: string[];
    }
  > = read(`render_controllers/yasu_ride/${entity}.rc.json`).render_controllers;
  const paintController = Object.values(controllers).find(
    (controller) => controller.arrays?.textures?.["Array.paints"] !== undefined,
  );
  const slots = paintController?.arrays?.textures?.["Array.paints"];
  if (slots === undefined) {
    const controller =
      controllers[`controller.render.yasu_ride.${entity}.paint`];
    const wildcard = controller?.materials.find((entry) => "*" in entry)?.["*"];
    const material = wildcard && materials[wildcard.replace("Material.", "")];
    if (!controller || material !== "entity_alphatest_change_color")
      throw new Error(`${entity} has no paint binding`);
    const slot = defined(controller.textures[0], `${entity} paint slot`);
    const groups = JSON.parse(
      readFileSync(
        `packs/yasu_ride_bp/entities/yasu_ride/${entity}.se.json`,
        "utf8",
      ),
    )["minecraft:entity"].component_groups;
    return {
      kind: "tinted",
      material,
      texture: defined(textures[slot.replace("Texture.", "")], slot),
      colorIndexOf: (paint) =>
        groups[`yasu_ride:paint_${paint}`]["minecraft:color"].value,
    };
  }
  return {
    kind: paintController?.materials.some(
      (entry) => entry["*"] === "Array.paint_materials[query.variant]",
    )
      ? "tintedVariants"
      : "perPaint",
    textureOf(paint) {
      const slot = defined(
        slots[PAINT_VARIANT[paint]],
        `${entity} ${paint} slot`,
      );
      return defined(
        textures[slot.replace("Texture.", "")],
        `${entity} ${slot} texture`,
      );
    },
  };
}
