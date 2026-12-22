export const LIMITS = {
  packNameMaxLength: 32,
  structureNameMaxLength: 64,
  maxStructures: 100,
  maxFileBytes: 33_554_432,
  maxTotalBytes: 134_217_728,
  engineMaxSize: { x: 64, y: 384, z: 64 },
  announceMessageMaxLength: 1800,
} as const;

export const RESERVED_PACK_NAMES = [
  "minecraft",
  "mystructure",
  "yasu_build",
  "yasu_ride",
  "yasu_ride_test",
] as const;
