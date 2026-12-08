import { readFileSync } from "node:fs";

export const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
export const RP = "packs/yasu_ride_rp";
export const animations = read(
  `${RP}/animations/yasu_ride/sportsboat.anim.json`,
).animations;
export const client = read(`${RP}/entity/yasu_ride/sportsboat.ce.json`)[
  "minecraft:client_entity"
].description;

export type UvFace = { uv: [number, number]; uv_size: [number, number] };

export function boatFaceTexels(
  pass: "default" | "paint" | "lit",
  boneName?: string,
) {
  const suffix = pass === "default" ? "" : `_${pass}`;
  const geometry = read(
    `${RP}/models/entity/yasu_ride/sportsboat${suffix}.geo.json`,
  )["minecraft:geometry"][0];
  const { texture_width: width, texture_height: height } = geometry.description;
  const texels = new Set<number>();
  for (const bone of geometry.bones) {
    if (boneName && bone.name !== boneName) continue;
    for (const cube of bone.cubes ?? []) {
      for (const {
        uv: [u, v],
        uv_size: [w, h],
      } of Object.values<UvFace>(cube.uv)) {
        for (let y = Math.min(v, v + h); y < Math.max(v, v + h); y++)
          for (let x = Math.min(u, u + w); x < Math.max(u, u + w); x++)
            texels.add(y * width + x);
      }
    }
  }
  return { width, height, texels };
}
