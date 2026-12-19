import type { Ray } from "../../../domain/build/aim/aim";
import { type CellBox, sizeOf } from "../../../domain/build/box";

export function layerRay(base: CellBox, height: number): Ray {
  const size = sizeOf(base);
  return {
    origin: {
      x: base.min.x + size.x / 2 - 8,
      y: base.min.y + height - 0.5,
      z: base.min.z + size.z / 2,
    },
    direction: { x: 1, y: 0, z: 0 },
  };
}
