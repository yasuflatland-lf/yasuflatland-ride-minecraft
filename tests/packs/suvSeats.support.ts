const PIXELS_PER_BLOCK = 16;
// Seat pivots sit behind the rider at the cushion, by a different distance
// for each row; the model's z axis also points opposite to rideable z.
const FRONT_CUSHION_OFFSET_PX = 4.64;
const REAR_CUSHION_OFFSET_PX = 6.09;

/** Convert a seat bone pivot in model pixels to rideable x/z in blocks. */
export function seatPivotToPlace(
  pivot: [number, number, number],
  seat: number,
) {
  const offset = seat < 2 ? FRONT_CUSHION_OFFSET_PX : REAR_CUSHION_OFFSET_PX;
  return {
    x: pivot[0] / PIXELS_PER_BLOCK,
    z: -(pivot[2] - offset) / PIXELS_PER_BLOCK,
  };
}
