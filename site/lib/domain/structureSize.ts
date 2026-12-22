import { LIMITS } from "./limits";

export type StructureSize = Readonly<{ x: number; y: number; z: number }>;

export function exceedsEngineLimit(size: StructureSize): boolean {
  return (
    size.x > LIMITS.engineMaxSize.x ||
    size.y > LIMITS.engineMaxSize.y ||
    size.z > LIMITS.engineMaxSize.z
  );
}
