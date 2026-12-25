// Light blocks: invisible, not solid, and treated as air by the scripts (ADR 0020, 0115).

import { isLightBlockId } from "../../../domain/shared/standing";

/** Block id of a light block emitting `level` (an integer from 0 to 15). */
export function lightBlockId(level: number): string {
  if (!Number.isInteger(level) || level < 0 || level > 15) {
    throw new RangeError(
      `Light block level must be an integer from 0 to 15, got ${level}`,
    );
  }
  return `minecraft:light_block_${level}`;
}

export function lightLevelOf(typeId: string): number | undefined {
  const match = /^minecraft:light_block_([0-9]|1[0-5])$/.exec(typeId);
  return match ? Number(match[1]) : undefined;
}

/** The full-brightness light block the headlights and the camper's ceiling light lay. */
export const LIGHT_BLOCK = lightBlockId(15);

/** Light blocks are not solid and a player cannot see them, so the scripts treat them as air. */
export const isLightBlock = (b: { readonly typeId: string }): boolean =>
  isLightBlockId(b.typeId);
