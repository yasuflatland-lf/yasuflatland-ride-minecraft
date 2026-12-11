export interface SeatPlace {
  readonly x: number;
  readonly z: number;
}

export interface SuvSeatLayout {
  readonly places: readonly [SeatPlace, SeatPlace, SeatPlace, SeatPlace];
}

export const SUV_SEATS: SuvSeatLayout = Object.freeze({
  places: Object.freeze([
    { x: -0.463, z: -0.089 },
    { x: 0.463, z: -0.089 },
    { x: -0.463, z: -0.974 },
    { x: 0.463, z: -0.974 },
  ] as const),
});

export function seatPlaceOf(
  layout: SuvSeatLayout,
  seat: number,
): SeatPlace | undefined {
  return Number.isInteger(seat) && seat >= 0 && seat < layout.places.length
    ? layout.places[seat]
    : undefined;
}
