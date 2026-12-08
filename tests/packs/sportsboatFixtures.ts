import { readFileSync } from "node:fs";

export const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
export const RP = "packs/yasu_ride_rp";
export const animations = read(
  `${RP}/animations/yasu_ride/sportsboat.anim.json`,
).animations;
export const client = read(`${RP}/entity/yasu_ride/sportsboat.ce.json`)[
  "minecraft:client_entity"
].description;
