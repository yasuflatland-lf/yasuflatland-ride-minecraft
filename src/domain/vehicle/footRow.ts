/** Feet up to slack below a block top count as standing on it. */
export function rowHoldingFeet(feetY: number, slack: number): number {
  return Math.floor(feetY + slack);
}

/** The first row starting at or above the feet, allowing slack above a block top. */
export function rowAboveFeet(feetY: number, slack: number): number {
  return Math.ceil(feetY - slack);
}
