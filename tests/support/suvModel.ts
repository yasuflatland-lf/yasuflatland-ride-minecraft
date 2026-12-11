import { readFileSync } from "node:fs";
import type { Bone } from "./geometry";

const MODELS = "packs/yasu_ride_rp/models/entity/yasu_ride";

const readBones = (file: string): Bone[] =>
  JSON.parse(readFileSync(`${MODELS}/${file}`, "utf8"))["minecraft:geometry"][0]
    .bones;

// The SUV body is split across the fixed pass and the dyed paint pass, and 334
// of its cubes exist only in the paint pass, so a whole-body measurement has to
// read both. The lit pass is left out, as in the measurements made before the
// split.
export const loadSuvBones = (): Bone[] => {
  const paint = new Map(
    readBones("suv_paint.geo.json").map((b) => [b.name, b]),
  );
  return readBones("suv.geo.json").map((bone) => ({
    ...bone,
    cubes: [...(bone.cubes ?? []), ...(paint.get(bone.name)?.cubes ?? [])],
  }));
};
