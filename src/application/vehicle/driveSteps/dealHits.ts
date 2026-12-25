import type { DriveStep } from "./context";

/**
 * 17. `hits`, credited to `driverId`.
 */
export const dealHits: DriveStep = ({ world, out }) => {
  for (const hit of out.hits) world.damage(hit, out.driverId);
};
