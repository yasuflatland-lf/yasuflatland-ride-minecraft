import type { Ticks } from "../../../domain/shared/ticks";

export type RunLater = (delay: Ticks, run: () => void) => void;
