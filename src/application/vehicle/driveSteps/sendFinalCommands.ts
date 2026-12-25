import type { DriveStep } from "./context";

/**
 * 18. `finalCommands`: the vacated seats' commands, such as the door
 *     animation, then the taken seats' commands (ADR 0007, 0055).
 * 19. `exits`, after `finalCommands`: each player who left a seat with an exit this tick
 *     is moved there, unless the world's guard keeps the engine's dismount spot (ADR 0109, 0141).
 */
export const sendFinalCommands: DriveStep = ({ world, snap, out }) => {
  world.run(snap.id, out.finalCommands);
  for (const exit of out.exits)
    world.standRiderAt(snap.id, exit.playerId, exit.at);
};
