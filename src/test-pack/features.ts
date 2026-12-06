export const FEATURE_TAGS = [
  "build",
  "warp",
  "camp",
  "resort",
  "wardrobe",
  "vehicle",
  "vehicle:booster",
  "vehicle:radar",
  "vehicle:nav",
  "vehicle:suv",
  "vehicle:camper",
  "vehicle:sportsboat",
  "vehicle:bulldozer",
  "vehicle:scooter",
] as const;

export type FeatureTag = (typeof FEATURE_TAGS)[number];

export function isFeatureTag(text: string): text is FeatureTag {
  return FEATURE_TAGS.some((tag) => tag === text);
}

export function covers(changed: FeatureTag, scenarioTag: FeatureTag): boolean {
  return (
    changed === scenarioTag ||
    (changed === "vehicle" && scenarioTag.startsWith("vehicle:"))
  );
}
