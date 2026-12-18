import type { CellBox } from "../box";
import type { Taps } from "../flow/taps";

export interface SelectionChange {
  readonly before: CellBox;
  readonly beforeTaps: Taps;
  readonly after: CellBox;
}
