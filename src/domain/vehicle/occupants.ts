import type { PlayerId } from "../shared/ids";

export function occupantsOf(
  riders: readonly { readonly id: PlayerId }[],
  deckSeatRiders: readonly (PlayerId | undefined)[],
): ReadonlySet<PlayerId> {
  const occupants = new Set(riders.map((rider) => rider.id));
  for (const rider of deckSeatRiders) {
    if (rider !== undefined) occupants.add(rider);
  }
  return occupants;
}
