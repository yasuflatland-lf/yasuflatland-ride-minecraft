import { profileOf } from "../../../domain/vehicle/kinds/index";
import type { RiderProtection } from "../../../domain/vehicle/riderProtection";
import type { DriveStep } from "./context";

/**
 * 8. `riders` is collected. After every vehicle has ticked, the chase
 *    cameras are synced (ADR 0028, 0071), and water breathing is refreshed
 *    every `SPEC.waterBreathingInterval` ticks (ADR 0040). Rider protections
 *    refresh every tick (ADR 0150, 0268).
 */
export const tallyRiderEffects: DriveStep = ({ snap, vehicle, out, tally }) => {
  const { thirdPersonRiders, underwater, protections } = tally;
  const camera = vehicle.chaseCamera;
  if (out.riders.thirdPerson)
    for (const rider of snap.riders) thirdPersonRiders.set(rider.id, camera);
  if (out.riders.underwater)
    for (const rider of snap.riders) underwater.add(rider.id);
  const riderProtections = profileOf(snap.kind).riderProtections;
  if (riderProtections.length > 0) {
    for (const id of out.occupied) {
      const wanted = protections.get(id) ?? new Set<RiderProtection>();
      for (const protection of riderProtections) wanted.add(protection);
      protections.set(id, wanted);
    }
  }
};
