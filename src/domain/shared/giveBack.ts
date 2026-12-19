import type { DimensionId, PlayerId } from "./ids";
import type { Vec3 } from "./vec";

export type GiveBackPolicy = "hitter" | "atGear";

export interface ItemReturn {
  readonly item: string;
  readonly dimension: DimensionId;
  readonly at: Vec3;
  readonly receiver: PlayerId | undefined;
}

export function returnReceiver(
  policy: GiveBackPolicy,
  hitter: PlayerId | undefined,
): PlayerId | undefined {
  return policy === "hitter" ? hitter : undefined;
}
