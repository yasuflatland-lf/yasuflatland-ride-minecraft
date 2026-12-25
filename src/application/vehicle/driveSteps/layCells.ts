import type { DriveStep } from "./context";

/**
 * 15. `dock.cells`; with no `dock`, the laid cells are cleared.
 * 16. Headlight cells along the vehicle's heading after this tick, or none
 *     when its headlights are off (ADR 0020).
 */
export const layCells: DriveStep = ({ world, snap, out }) => {
  world.layDock(snap.id, out.dock?.cells ?? []);
  world.shineHeadlights(snap.id, out.headlights);
};
