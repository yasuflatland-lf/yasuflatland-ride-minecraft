/** Absorbs yaw normalization and projection rounding so a touching edge counts the same on either side of a cell (ADR 0136). */
export function touchTolerance(origin: {
  readonly x: number;
  readonly z: number;
}): number {
  return (
    Number.EPSILON * Math.max(1, Math.abs(origin.x), Math.abs(origin.z)) * 16
  );
}
