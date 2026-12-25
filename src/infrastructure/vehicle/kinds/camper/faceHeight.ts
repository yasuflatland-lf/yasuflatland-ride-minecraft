// All camper press coordinates follow ADR 0111. Touch mirrors world-axis x, and every
// input mode uses the measured height rule until PC measurements are available.

import type { BlockComponentPlayerInteractEvent } from "@minecraft/server";
import { PIXELS_PER_BLOCK } from "../../../../domain/shared/units";
import { add3, type Vec3 } from "../../../../domain/shared/vec";
import {
  COUNTER_HEIGHT,
  pairHeights,
} from "../../../../domain/vehicle/kinds/index";
import {
  CAMPER_BED_BLOCK,
  CAMPER_BUNK_BLOCK,
  CAMPER_CABINET_DOOR_BLOCK,
  CAMPER_CEILING_BLOCK,
  CAMPER_DOOR_BLOCK,
  CAMPER_FLOOR_BLOCK,
  CAMPER_FRIDGE_DOOR_BLOCK,
  CAMPER_FURNITURE_BLOCK,
  CAMPER_SHOWER_DOOR_BLOCK,
  CAMPER_SHOWER_TOILET_BLOCK,
  campingGearOfDecorBlock,
  DECOR_HEIGHT_STATE,
  pairKindOfBlock,
} from "./identifiers";

/**
 * What the corrected height can rely on about a pressed block: a room block's selection
 * box bottom and top within its cell, or a decor block's lift, the slot height its
 * transformation raises the item by. Undefined for any other block.
 */
export type PressedShape =
  | { readonly kind: "room"; readonly bottom: number; readonly top: number }
  | { readonly kind: "decor"; readonly lift: number }
  | undefined;

const FULL = { kind: "room", bottom: 0, top: 1 } as const;
// A wall cabinet compartment's box rises this far above the lift its transformation adds:
// from the compartment floor to the top of the door (ADR 0114).
const CABINET_BOX_PX = 10;

type PairKind = NonNullable<ReturnType<typeof pairKindOfBlock>>;

// A storage compartment's box is a room box, not a decor block's, so each storage pair kind
// gives its own from the block's height state (ADR 0114, 0121).
const COMPARTMENT_SHAPES: Partial<
  Record<PairKind, (height: number | undefined) => PressedShape>
> = {
  // Lifted with its one height, which is no state (ADR 0114).
  cabinet: () => {
    const lift = Math.min(...pairHeights("cabinet"));
    return {
      kind: "room",
      bottom: lift / PIXELS_PER_BLOCK,
      top: (lift + CABINET_BOX_PX) / PIXELS_PER_BLOCK,
    };
  },
  // A fridge compartment's box runs from its floor, the height its state lifts it by, to the
  // top of the cell, so a press anywhere on the door's height in that cell reaches it (ADR 0123).
  fridge: (height) => ({
    kind: "room",
    bottom: (height ?? Math.min(...pairHeights("fridge"))) / PIXELS_PER_BLOCK,
    top: 1,
  }),
  // The box spans floor to counter; drawerHit/drawerAtHeight route presses inside it (ADR 0121).
  drawers: () => ({
    kind: "room",
    bottom: 0,
    top: COUNTER_HEIGHT / PIXELS_PER_BLOCK,
  }),
};

// Selection boxes of the room blocks in packs/yasu_ride_bp/blocks/yasu_ride; the wall
// has none, so it is never pressed. tests/infrastructure/vehicle/kinds/camper/faceHeight.test.ts
// checks these against the block files.
const ROOM_BOXES: Readonly<Record<string, PressedShape>> = {
  [CAMPER_FLOOR_BLOCK]: FULL,
  [CAMPER_DOOR_BLOCK]: FULL,
  [CAMPER_SHOWER_TOILET_BLOCK]: FULL,
  [CAMPER_SHOWER_DOOR_BLOCK]: FULL,
  [CAMPER_BED_BLOCK]: { kind: "room", bottom: 0, top: 9 / PIXELS_PER_BLOCK },
  // BUNK_TOP - BUNK_DECK_BOTTOM in tools/gen_camper.py: the bunk's top above its cell bottom (ADR 0182).
  [CAMPER_BUNK_BLOCK]: { kind: "room", bottom: 0, top: 5.5 / PIXELS_PER_BLOCK },
  [CAMPER_CEILING_BLOCK]: {
    kind: "room",
    bottom: 13 / PIXELS_PER_BLOCK,
    top: 1,
  },
  [CAMPER_CABINET_DOOR_BLOCK]: {
    kind: "room",
    bottom: 2 / PIXELS_PER_BLOCK,
    top: 13 / PIXELS_PER_BLOCK,
  },
  [CAMPER_FRIDGE_DOOR_BLOCK]: FULL,
};

/**
 * The shape of a pressed block of type `typeId` whose height state is `height` (px).
 * The furniture block fills its cell up to the furniture top, except at height 0, the
 * box hanging under the ceiling hook from 6 px up (ADR 0097, 0102).
 */
export function pressedShape(
  typeId: string,
  height: number | undefined,
): PressedShape {
  if (typeId === CAMPER_FURNITURE_BLOCK) {
    if (height === undefined) return undefined;
    if (height === 0)
      return { kind: "room", bottom: 6 / PIXELS_PER_BLOCK, top: 1 };
    return { kind: "room", bottom: 0, top: height / PIXELS_PER_BLOCK };
  }
  if (campingGearOfDecorBlock(typeId) !== undefined)
    return { kind: "decor", lift: (height ?? 0) / PIXELS_PER_BLOCK };
  // A pair block is lifted like a decor block. The table's has no height state, since its
  // one height cannot be a state, and its permutations lift it by that height (ADR 0108).
  const pair = pairKindOfBlock(typeId);
  const compartment = pair && COMPARTMENT_SHAPES[pair];
  if (compartment) return compartment(height);
  if (pair !== undefined)
    return {
      kind: "decor",
      lift: (height ?? Math.min(...pairHeights(pair))) / PIXELS_PER_BLOCK,
    };
  return ROOM_BOXES[typeId];
}

/**
 * The real height within the block of a press reported at `reportedY` on face `face`
 * (a Direction name). An Up or Down face of a room block is its box's top or bottom,
 * whatever was reported. The Up face of a decor block reports 1 minus its untransformed
 * box top, so the lift is added back. Every other press is 1 minus the reported y (ADR 0111).
 */
export function pressedHeight(
  face: string,
  reportedY: number,
  shape: PressedShape,
): number {
  const flipped = 1 - reportedY;
  if (face === "Up") {
    if (shape?.kind === "room") return shape.top;
    if (shape?.kind === "decor") return shape.lift + flipped;
  }
  if (face === "Down" && shape?.kind === "room") return shape.bottom;
  return flipped;
}

export function pressedPoint(
  {
    face,
    faceLocation,
    inputMode,
  }: { face: string; faceLocation: Vec3; inputMode: string | undefined },
  typeId: string,
  states: Readonly<Record<string, unknown>>,
): Vec3 {
  const height = states[DECOR_HEIGHT_STATE];
  const shape = pressedShape(
    typeId,
    typeof height === "number" ? height : undefined,
  );
  return {
    x: inputMode === "Touch" ? 1 - faceLocation.x : faceLocation.x,
    y: pressedHeight(face, faceLocation.y, shape),
    z: faceLocation.z,
  };
}

export function componentPressPoint(
  { block, face, faceLocation }: BlockComponentPlayerInteractEvent,
  inputMode: string,
): Vec3 | undefined {
  if (!faceLocation) return undefined;
  return add3(
    block.location,
    pressedPoint(
      { face, faceLocation, inputMode },
      block.typeId,
      block.permutation.getAllStates(),
    ),
  );
}
