import type { DriveStep } from "./context";

/**
 * 10. `seatLayout`: for a kind whose players choose their seat, the
 *    vehicle's riders are laid in this order, with a seat filler for each
 *    undefined entry, so each player sits in their seat (ADR 0120).
 * 11. `boardDeckRiders`: the deck-seat riders move into the vehicle
 *    (ADR 0063), before standing players are seated (ADR 0068).
 * 12. `depart`: take any deck-seat rider the vehicle refused off their deck
 *    seat, then seat them and the standing players, nearest first, and move
 *    those left without a seat to the exit (ADR 0068, 0095).
 * 13. `dock.seats` at `yaw`, after boarding and departure; with no `dock`,
 *    the deck seats are removed.
 */
export const seatRiders: DriveStep = ({ world, owed, snap, out, orders }) => {
  if (out.seatLayout) world.keepSeatLayout(snap.id, out.seatLayout);
  if (orders.boardDeckRiders) world.boardDeckRiders(snap.id);
  owed.settle(snap.id, "boardDeckRiders");
  if (orders.depart) world.seatStandingPlayers(snap.id, orders.depart);
  owed.settle(snap.id, "depart");
  world.keepDeckSeats(snap.id, out.dock?.seats ?? [], out.yaw);
};
