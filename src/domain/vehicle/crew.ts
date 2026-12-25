import type { PlayerId } from "../shared/ids";
import type { Vec2 } from "../shared/vec";
import type { VehicleProfile } from "./profile";
import {
  type AboardSeats,
  aboardSeatOf,
  ChosenSeats,
  type SeatAim,
  type SeatAssignment,
} from "./seatChoice";
import { type RiderPos, Seating } from "./seating";
import { type SeatIndex, seatIndex } from "./seats";
import { SPEC } from "./spec";

export class Crew {
  private seating: Seating;
  private readonly chosenSeats: ChosenSeats | undefined;
  /** Infinite until the first driver: a rebuild cannot recover an earlier handover (ADR 0078). */
  private driverlessTicks = Number.POSITIVE_INFINITY;

  constructor(private readonly profile: VehicleProfile) {
    this.seating = new Seating(profile.seats.positions);
    this.chosenSeats =
      profile.boarding.order === "chosen"
        ? new ChosenSeats({
            positions: profile.seats.positions,
            height: profile.boarding.aimHeight,
            radius: profile.boarding.aimRadius,
          })
        : undefined;
  }

  static restore(
    profile: VehicleProfile,
    riders: readonly RiderPos[],
    f: Vec2,
  ): Crew {
    const crew = new Crew(profile);
    crew.seating = Seating.restore(profile.seats.positions, riders, f);
    return crew;
  }

  update<R extends RiderPos>(
    riders: readonly R[],
    f: Vec2,
    deckSeatRiders: readonly (PlayerId | undefined)[],
  ) {
    const chosen = this.chosenSeats?.seatAboard(
      riders,
      deckSeatRiders.slice(0, this.profile.seats.positions.length),
    );
    const seated = this.seating.update(
      riders,
      f,
      chosen ? aboardSeatOf(chosen) : undefined,
    );
    this.driverlessTicks = seated.driver ? 0 : this.driverlessTicks + 1;
    const awaitingDriver =
      seated.driver === undefined &&
      riders.length > 0 &&
      this.driverlessTicks <= SPEC.driverHandoverTicks;
    return { ...seated, awaitingDriver, chosen };
  }

  request(id: PlayerId, aim: SeatAim): boolean {
    if (!this.chosenSeats) return false;
    this.chosenSeats.request(id, aim);
    return true;
  }

  /**
   * The rider list for a kind whose players choose their seat. The seat of an occupied
   * deck seat is held for its rider, since a player seated there would take the deck seat
   * away under them (ADR 0063). Deck-seat riders who board this tick ask for that seat.
   */
  layout(
    chosen: AboardSeats | undefined,
    departing: boolean,
  ): SeatAssignment | undefined {
    const boarding = this.profile.boarding;
    if (!chosen || !this.chosenSeats || boarding.order !== "chosen")
      return undefined;
    const positions = this.profile.seats.positions;
    if (departing)
      for (const [i, id] of chosen.held.entries()) {
        const at = positions[seatIndex(i)];
        if (id !== undefined && at)
          this.chosenSeats.request(id, {
            eye: { x: at.x, y: boarding.aimHeight, z: at.z },
          });
      }
    return this.chosenSeats.settle(chosen);
  }

  get driver(): PlayerId | undefined {
    return this.seating.driver;
  }
  get occupied(): boolean {
    return this.seating.occupied;
  }
  riders(): ReadonlySet<PlayerId> {
    return this.seating.riders();
  }
  taken(): ReadonlySet<SeatIndex> {
    return this.seating.taken();
  }
}
