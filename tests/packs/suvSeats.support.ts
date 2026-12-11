const PIXELS_PER_BLOCK = 16;
/** Convert a seat bone pivot in model pixels to rideable x/z in blocks. */
export function seatPivotToPlace(pivot: [number, number, number]) {
  return {
    x: pivot[0] / PIXELS_PER_BLOCK,
    z: -pivot[2] / PIXELS_PER_BLOCK,
  };
}
