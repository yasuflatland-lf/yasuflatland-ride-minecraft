import { CLEARABLE_DECORATIONS } from "./decorations";

export interface StandSample {
  readonly typeId: string;
  readonly isAir: boolean;
  readonly isLiquid: boolean;
  readonly solidTop: boolean;
  readonly snowHeight?: number;
}

export interface StandPolicy {
  readonly body: "air" | "airOrLight" | "nonSolid" | "cover";
  readonly floor: "none" | "block" | "solidTop" | "ground";
  readonly rejectDecorationFloor: boolean;
  readonly hazards: ReadonlySet<string>;
  readonly alsoOpen?: (typeId: string) => boolean;
}

export const STAND_HAZARDS: ReadonlySet<string> = new Set([
  "minecraft:lava",
  "minecraft:flowing_lava",
  "minecraft:fire",
  "minecraft:soul_fire",
  "minecraft:cactus",
  "minecraft:magma",
]);

export const SEAT_STAND_POLICY: StandPolicy = {
  body: "air",
  floor: "block",
  rejectDecorationFloor: true,
  hazards: STAND_HAZARDS,
};

// A snow layer of height state 3 (four layers) reaches half a block, the most the
// engine steps a player up out of (ADR 0141).
export const COVER_SNOW_MAX_HEIGHT = 3;

export function isLightBlockId(typeId: string): boolean {
  return typeId.startsWith("minecraft:light_block");
}

export function isCover(sample: StandSample): boolean {
  const { typeId, snowHeight } = sample;
  // It hurts and slows whoever stands in it.
  if (typeId === "minecraft:sweet_berry_bush") return false;
  if (sample.isAir || isLightBlockId(typeId)) return true;
  if (typeId === "minecraft:snow_layer")
    return snowHeight !== undefined && snowHeight <= COVER_SNOW_MAX_HEIGHT;
  return CLEARABLE_DECORATIONS.has(typeId) || typeId.endsWith("_carpet");
}

export function bodyOpen(
  sample: StandSample | undefined,
  policy: StandPolicy,
): boolean {
  if (!sample || policy.hazards.has(sample.typeId)) return false;
  if (policy.alsoOpen?.(sample.typeId)) return true;
  switch (policy.body) {
    case "air":
      return sample.isAir;
    case "airOrLight":
      return sample.isAir || isLightBlockId(sample.typeId);
    case "nonSolid":
      return sample.isAir || (!sample.isLiquid && !sample.solidTop);
    case "cover":
      return isCover(sample);
  }
}

export function floorHolds(
  sample: StandSample | undefined,
  policy: StandPolicy,
): boolean {
  if (!sample) return policy.floor === "none";
  if (policy.hazards.has(sample.typeId)) return false;
  if (policy.rejectDecorationFloor && CLEARABLE_DECORATIONS.has(sample.typeId))
    return false;
  if (policy.floor === "none") return true;
  if (sample.isLiquid) return false;
  if (policy.floor === "ground") return !isCover(sample);
  return !sample.isAir && (policy.floor === "block" || sample.solidTop);
}

export function isStandable(
  feet: StandSample | undefined,
  head: StandSample | undefined,
  floor: StandSample | undefined,
  policy: StandPolicy,
): boolean {
  return (
    bodyOpen(feet, policy) &&
    bodyOpen(head, policy) &&
    floorHolds(floor, policy)
  );
}
