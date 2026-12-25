import type { DriveStep } from "./context";

/**
 * 9. `impulse` and `yaw`, only when there is no `dock`: a docked vehicle is
 *    held instead of moved (ADR 0063).
 */
export const moveVehicle: DriveStep = ({ world, snap, out }) => {
  if (!out.dock) world.applyMotion(snap.id, out.impulse, out.yaw);
};
