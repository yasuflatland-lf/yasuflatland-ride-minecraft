import type { DriveStep } from "./context";

/**
 * 14. `standIn`: the vehicle's one stand-in entity is kept at this pose, or
 *     removed when there is none (ADR 0116).
 */
export const keepStandIn: DriveStep = ({ world, snap, out }) => {
  world.keepStandIn(snap.id, out.standIn);
};
