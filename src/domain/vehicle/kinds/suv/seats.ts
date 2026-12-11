export interface SeatPlace {
  readonly x: number;
  readonly z: number;
}

export interface SuvSeatLayout {
  readonly places: readonly [SeatPlace, SeatPlace, SeatPlace, SeatPlace];
}

export const SUV_SEATS: SuvSeatLayout = Object.freeze({
  places: Object.freeze([
    { x: -0.45625, z: 0.15 },
    { x: 0.45625, z: 0.15 },
    { x: -0.6125, z: -1.1125 },
    { x: 0.6125, z: -1.1125 },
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
