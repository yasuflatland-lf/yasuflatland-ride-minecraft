import type { DriveStep } from "./context";

/**
 * 3. `message` on the action bar of `driverId`, only when there is one.
 */
export const tellDriver: DriveStep = ({ world, out }) => {
  if (out.message && out.driverId) world.showMessage(out.driverId, out.message);
};
