import { readFileSync } from "node:fs";
import type { Paint } from "../../src/domain/shared/paint";
import { PAINT_VARIANT } from "../../src/test-pack/scenarios/support/paintContract";
import { defined } from "./defined";

/** How a painted entity's client shows a paint. [6/15] adds a "tinted" member. */
export type PaintRender = {
  kind: "perPaint";
  /** Pack-relative texture path without extension. */
  textureOf(paint: Paint): string;
};

/** `entity` is the client entity file stem, such as "suv" or "tent". */
export function paintRenderOf(entity: string): PaintRender {
  const rp = "packs/yasu_ride_rp";
  const read = (path: string) =>
    JSON.parse(readFileSync(`${rp}/${path}`, "utf8"));
  const textures: Record<string, string> = read(
    `entity/yasu_ride/${entity}.ce.json`,
  )["minecraft:client_entity"].description.textures;
  const controllers: Record<
    string,
    { arrays?: { textures?: Record<string, string[]> } }
  > = read(`render_controllers/yasu_ride/${entity}.rc.json`).render_controllers;
  const slots = Object.values(controllers).find(
    (controller) => controller.arrays?.textures?.["Array.paints"] !== undefined,
  )?.arrays?.textures?.["Array.paints"];
  if (slots === undefined) throw new Error(`${entity} has no Array.paints`);
  return {
    kind: "perPaint",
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
