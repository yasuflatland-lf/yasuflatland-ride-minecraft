import type { DriveStep } from "./context";

/**
 * 1. `stepCommands`: the drive's commands, then the cab monitor's screen (ADR 0139),
 *    in order, before anything else that could throw,
 *    because drives send them only on change (ADR 0055); if they fail, the vehicle
 *    resyncs and sends every value again next tick (ADR 0127).
 * 2. `riderPoses`: own riders' pose changes and refreshes, within the stepCommands
 *    failure boundary so a failed send resyncs their poses too (ADR 0250).
 */
export const sendStepCommands: DriveStep = ({ world, snap, out }) => {
  // Latches advance while building commands; a failed tick or send must retry every value (ADR 0127).
  world.run(snap.id, out.stepCommands);
  for (const command of out.riderPoses) {
    if (command.type === "play") world.play(command.playerId, command.pose);
    else world.clear(command.playerId);
  }
};
