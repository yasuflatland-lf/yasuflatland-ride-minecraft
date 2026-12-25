import type { DriveStep } from "./context";

/**
 * 4. `dock.hold`; with no `dock`, the hold is released (ADR 0063, 0064).
 */
export const holdDock: DriveStep = ({ world, snap, out }) => {
  world.holdAt(snap.id, out.dock?.hold);
};
