import type { DimensionId } from "./ids";
import type { Vec3 } from "./vec";

export interface ItemReturn {
  readonly item: string;
  readonly dimension: DimensionId;
  readonly at: Vec3;
}
