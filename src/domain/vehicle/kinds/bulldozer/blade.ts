import { rowAboveFeet, rowHoldingFeet } from "../../../shared/footRow";
import { dot, forward, type Vec2, type Vec3 } from "../../../shared/vec";
import type { CutColumn } from "../../cut";
import { rectCells, sweptBoxCells } from "../../cutArea";
import { type BladeRule, BULLDOZER_SPEC } from "./spec";

export function bladeEngaged(
  input: { readonly throttle: number; readonly steer: number },
  speed: number,
  rule: BladeRule,
): boolean {
  return (
    input.steer === 0 &&
    (speed > rule.minSpeed || (input.throttle > 0 && speed >= 0))
  );
}

export function bladeFar(
  far: number,
  yaw: number,
  move: Vec2,
  boxHalf: number,
): number {
  const f = forward(yaw);
  const boxReach = boxHalf * (Math.abs(f.x) + Math.abs(f.z));
  return Math.max(far, boxReach + Math.max(0, dot(move, f)));
}

export type CutReach =
  | { readonly kind: "run" }
  | { readonly kind: "fixed"; readonly grounded: boolean };

interface ShaftBox {
  readonly halfExtent: number;
  readonly bodyHeight: number;
  readonly reach: number;
}

/**
 * Feet on a partial block (dirt path, farmland, mud, a bottom slab) stand inside
 * that block's row, so a ground cut starts one row up to keep the floor. A
 * hovering body at fractional height still needs the row it sits in (ADR 0136).
 * A fixed-height cut resting on the ground, such as a submarine on the seabed,
 * keeps the floor too (ADR 0155). The road paver reads the same rounding (ADR 0181).
 */
export function feetRow(feetY: number, grounded: boolean): number {
  const { feetSlack } = BULLDOZER_SPEC.blade;
  return grounded
    ? rowAboveFeet(feetY, feetSlack)
    : rowHoldingFeet(feetY, feetSlack);
}

/**
 * Clear through air gaps up to the body's top. Ground cuts also clear any longer
 * unbroken non-air run from the feet; fixed cuts stop at the body's top.
 */
function columnRange(location: Vec3, rule: BladeRule, reach: CutReach) {
  const bottom = feetRow(location.y, reach.kind === "run" || reach.grounded);
  const bodyHeight = Math.ceil(location.y + rule.bodyHeight) - bottom;
  return reach.kind === "run"
    ? { bottom, minHeight: bodyHeight }
    : { bottom, height: bodyHeight };
}

export function bladeColumns(
  location: Vec3,
  yaw: number,
  rule: BladeRule,
  reach: CutReach,
): CutColumn[] {
  const range = columnRange(location, rule, reach);
  return rectCells(location, yaw, rule).map((cell) => ({ ...cell, ...range }));
}

export function bodyColumns(
  location: Vec3,
  move: Vec2,
  boxHalf: number,
  rule: BladeRule,
  reach: CutReach,
): CutColumn[] {
  const range = columnRange(location, rule, reach);
  return sweptBoxCells(location, move, boxHalf).map((cell) => ({
    ...cell,
    ...range,
  }));
}

/**
 * The columns of the square, axis-aligned box that reaches `halfExtent` blocks
 * from `location` on x and z, over the `reach` cells starting at the cell that
 * holds the body's top (ADR 0155). The box follows the compass, not the yaw.
 */
export function shaftColumns(
  location: Vec3,
  { halfExtent, bodyHeight, reach }: ShaftBox,
): CutColumn[] {
  const bottom = Math.floor(location.y + bodyHeight);
  const columns: CutColumn[] = [];
  for (
    let x = Math.floor(location.x - halfExtent);
    x < location.x + halfExtent;
    x++
  )
    for (
      let z = Math.floor(location.z - halfExtent);
      z < location.z + halfExtent;
      z++
    )
      columns.push({ x, z, bottom, height: reach });
  return columns;
}
