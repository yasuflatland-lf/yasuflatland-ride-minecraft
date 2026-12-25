import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { cellOf } from "../../../../../src/domain/shared/cells";
import { add3, type Vec3 } from "../../../../../src/domain/shared/vec";
import { DECOR_SLOTS } from "../../../../../src/domain/vehicle/kinds/camper/decor";
import { decorSlotCell } from "../../../../../src/domain/vehicle/kinds/camper/decorCells";
import { slotForPress } from "../../../../../src/domain/vehicle/kinds/camper/decorPlacing";
import { parkPose } from "../../../../../src/domain/vehicle/kinds/camper/parkPose";
import { COUNTER_HEIGHT } from "../../../../../src/domain/vehicle/kinds/camper/spec";
import { CAMPING_GEAR_IDS } from "../../../../../src/domain/vehicle/kinds/index";
import {
  type PressedShape,
  pressedHeight,
  pressedPoint,
  pressedShape,
} from "../../../../../src/infrastructure/vehicle/kinds/camper/faceHeight";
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
  CAMPER_WALL_BLOCK,
  DECOR_HEIGHT_STATE,
  decorBlockId,
  pairDecorBlockId,
} from "../../../../../src/infrastructure/vehicle/kinds/camper/identifiers";
import { decorItemId } from "../../../../support/decorIds";
import { defined } from "../../../../support/defined";

const SIDES = ["North", "South", "East", "West"] as const;
const FACES = ["Up", "Down", ...SIDES] as const;
const reported = fc.double({ min: 0, max: 1, noNaN: true });
const fraction = fc.double({ min: 0, max: 1, noNaN: true });
const shape: fc.Arbitrary<PressedShape> = fc.oneof(
  fc.constant(undefined),
  fc.tuple(fraction, fraction).map(([a, b]) => ({
    kind: "room" as const,
    bottom: Math.min(a, b),
    top: Math.max(a, b),
  })),
  fraction.map((lift) => ({ kind: "decor" as const, lift })),
);

it("turns a side-face press upside down whatever the block (ADR 0111)", async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...SIDES), reported, shape, (face, y, s) => {
      expect(pressedHeight(face, y, s)).toBe(1 - y);
    }),
  );
});

it("puts an Up or Down press on a room block on its box top or bottom, whatever was reported (ADR 0111)", async () => {
  await fc.assert(
    fc.property(reported, fraction, fraction, (y, a, b) => {
      const s = {
        kind: "room" as const,
        bottom: Math.min(a, b),
        top: Math.max(a, b),
      };
      expect(pressedHeight("Up", y, s)).toBe(s.top);
      expect(pressedHeight("Down", y, s)).toBe(s.bottom);
    }),
  );
});

it("adds a decor block's lift to its turned Up-face press, and turns every press on an unknown block (ADR 0111)", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...FACES),
      reported,
      fraction,
      (face, y, lift) => {
        const decor = { kind: "decor" as const, lift };
        expect(pressedHeight(face, y, decor)).toBe(
          face === "Up" ? lift + (1 - y) : 1 - y,
        );
        expect(pressedHeight(face, y, undefined)).toBe(1 - y);
      },
    ),
  );
});

it("gives the furniture block its box per height and every decor block its lift (ADR 0097, 0111)", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 15 }),
      fc.constantFrom(...CAMPING_GEAR_IDS),
      (h, item) => {
        expect(pressedShape(CAMPER_FURNITURE_BLOCK, h)).toEqual({
          kind: "room",
          bottom: 0,
          top: h / 16,
        });
        expect(pressedShape(decorBlockId(item), h)).toEqual({
          kind: "decor",
          lift: h / 16,
        });
      },
    ),
  );
  expect(pressedShape(decorBlockId("saucepan"), undefined)).toEqual({
    kind: "decor",
    lift: 0,
  });
  expect(pressedShape(CAMPER_FURNITURE_BLOCK, undefined)).toBeUndefined();
  expect(pressedShape(CAMPER_WALL_BLOCK, undefined)).toBeUndefined();
  // A pair block is lifted by its height state, or the table's, which has none, by the
  // table's one slot height (ADR 0108).
  for (const h of [4, 10])
    expect(pressedShape(pairDecorBlockId("shelf"), h)).toEqual({
      kind: "decor",
      lift: h / 16,
    });
  expect(pressedShape(pairDecorBlockId("table"), undefined)).toEqual({
    kind: "decor",
    lift: 12 / 16,
  });
  expect(pressedShape("minecraft:stone", undefined)).toBeUndefined();
});

type Box = { origin: [number, number, number]; size: [number, number, number] };
const blockFile = (typeId: string) =>
  JSON.parse(
    readFileSync(
      `packs/yasu_ride_bp/blocks/yasu_ride/${typeId.split(":")[1]}.block.json`,
      "utf8",
    ),
  )["minecraft:block"];
// Every selection box a block file declares, with the permutation condition it sits under.
const selectionBoxes = (typeId: string): { condition: string; box: Box }[] => {
  const block = blockFile(typeId);
  const all = [
    { condition: "", components: block.components },
    ...(block.permutations ?? []),
  ];
  return all
    .map(({ condition, components }) => ({
      condition,
      box: components["minecraft:selection_box"],
    }))
    .filter(({ box }) => box !== undefined && box !== false);
};
const vertical = ({ origin, size }: Box) => ({
  kind: "room",
  bottom: origin[1] / 16,
  top: (origin[1] + size[1]) / 16,
});

it("keeps each room block's box top and bottom in step with its block file (ADR 0111)", () => {
  for (const typeId of [
    CAMPER_FLOOR_BLOCK,
    CAMPER_DOOR_BLOCK,
    CAMPER_SHOWER_TOILET_BLOCK,
    CAMPER_SHOWER_DOOR_BLOCK,
    CAMPER_BED_BLOCK,
    CAMPER_BUNK_BLOCK,
    CAMPER_CEILING_BLOCK,
    CAMPER_CABINET_DOOR_BLOCK,
    CAMPER_FRIDGE_DOOR_BLOCK,
  ]) {
    const boxes = selectionBoxes(typeId);
    expect(boxes.length, typeId).toBeGreaterThan(0);
    for (const { box } of boxes)
      expect(pressedShape(typeId, undefined), typeId).toEqual(vertical(box));
  }
  expect(selectionBoxes(CAMPER_WALL_BLOCK)).toEqual([]);
  const furniture = selectionBoxes(CAMPER_FURNITURE_BLOCK);
  expect(furniture).toHaveLength(16);
  for (const { condition, box } of furniture) {
    const h = Number(/== (\d+)/.exec(condition)?.[1]);
    expect(pressedShape(CAMPER_FURNITURE_BLOCK, h), condition).toEqual(
      vertical(box),
    );
  }
});

// The camper of the presses logged for #434 faced 180, with its stove cell at (320, -59, -520).
const pose = parkPose({ x: 319.5, y: -60, z: -521.5 }, 180);
const stoveCell = cellOf({ x: 320, y: -59, z: -520 });
const loggedEye = {
  x: 318.9638671875,
  y: -57.47998809814453,
  z: -520.3090209960938,
};
const stove = defined(
  DECOR_SLOTS.find((s) => s.id === "stove"),
  "stove",
);
const pressAt = (
  cell: Vec3,
  face: string,
  faceLocation: Vec3,
  typeId: string,
  height?: number,
) =>
  add3(
    cell,
    pressedPoint({ face, faceLocation, inputMode: "Touch" }, typeId, {
      [DECOR_HEIGHT_STATE]: height,
    }),
  );

it("puts the logged Up-face press on the stove top and a saucepan on its burner, with or without the correction (#434, ADR 0111, 0112)", () => {
  expect(decorSlotCell(pose, stove)).toEqual(stoveCell);
  const face = { z: 0.1502685546875, y: 0.0625, x: 0.75244140625 };
  const point = pressAt(stoveCell, "Up", face, CAMPER_FURNITURE_BLOCK, 15);
  expect(point.y).toBe(-59 + 15 / 16);
  expect(
    slotForPress(
      pose,
      decorItemId("saucepan"),
      [],
      { cell: stoveCell, point, eye: loggedEye },
      "nearestFree",
    )?.id,
  ).toBe("stove");
  // The reported y alone puts the point 0.875 below the top; with four burners that picked
  // the wrong one (ADR 0111), and with one there is nothing else to pick.
  const raw = add3(stoveCell, face);
  expect(
    slotForPress(
      pose,
      decorItemId("saucepan"),
      [],
      { cell: stoveCell, point: raw, eye: loggedEye },
      "nearestFree",
    )?.id,
  ).toBe("stove");
});

it("puts the logged west-face press on the stove on its burner (#434, ADR 0111, 0112)", () => {
  const face = { z: 0.3963623046875, y: 0.20313644409179688, x: 0 };
  const point = pressAt(stoveCell, "West", face, CAMPER_FURNITURE_BLOCK, 15);
  expect(point.y).toBeCloseTo(-59 + 0.797, 3);
  expect(
    slotForPress(
      pose,
      decorItemId("saucepan"),
      [],
      { cell: stoveCell, point, eye: loggedEye },
      "nearestFree",
    )?.id,
  ).toBe("stove");
});

it("puts the logged Up-face presses on the table top and the floor top (#434, ADR 0111)", () => {
  const table = cellOf({ x: 318, y: -59, z: -522 });
  const onTable = pressAt(
    table,
    "Up",
    { z: 0.49951171875, y: 0.25, x: 0.24188232421875 },
    CAMPER_FURNITURE_BLOCK,
    12,
  );
  expect(onTable.y).toBe(-59 + 0.75);
  expect(
    slotForPress(
      pose,
      decorItemId("saucepan"),
      [],
      { cell: table, point: onTable },
      "nearestFree",
    )?.id,
  ).toBe("table_aisle");
  const floor = { x: 320, y: -60, z: -520 };
  const onFloor = pressAt(
    floor,
    "Up",
    { z: 0.134033203125, y: 0, x: 0.30279541015625 },
    CAMPER_FLOOR_BLOCK,
  );
  expect(onFloor.y).toBe(-59);
});

it("puts a saucepan on the stove's burner for any Up-face press on it, from any eye above it (ADR 0110, 0111, 0112)", async () => {
  await fc.assert(
    fc.property(
      fraction,
      reported,
      fraction,
      fc.tuple(
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
      ),
      (x, y, z, [ex, ey, ez]) => {
        const point = pressAt(
          stoveCell,
          "Up",
          { x, y, z },
          CAMPER_FURNITURE_BLOCK,
          15,
        );
        const eye = { x: point.x + ex, y: point.y + ey, z: point.z + ez };
        expect(
          slotForPress(
            pose,
            decorItemId("saucepan"),
            [],
            { cell: stoveCell, point, eye },
            "nearestFree",
          ),
        ).toBe(stove);
      },
    ),
  );
});

it("gives the fridge's compartment block, at each height, its box lifted onto the compartment floor and up to the top of the cell, as its block file and transformation put it (ADR 0123)", () => {
  const fridge = pairDecorBlockId("fridge");
  const boxes = selectionBoxes(fridge);
  expect(boxes).toHaveLength(8);
  for (const { condition, box } of boxes) {
    const height = Number(/height'\) == (\d+)/.exec(condition)?.[1]);
    expect([3, 4], condition).toContain(height);
    const { bottom, top } = vertical(box);
    expect(pressedShape(fridge, height)).toEqual({
      kind: "room",
      bottom: bottom + height / 16,
      top: top + height / 16,
    });
    expect(top + height / 16).toBe(1);
  }
  expect(pressedShape(fridge, undefined)).toEqual({
    kind: "room",
    bottom: 3 / 16,
    top: 1,
  });
});

it("gives the wall cabinet's compartment block its box lifted onto the compartment floor, as its block file and transformation put it (ADR 0114)", () => {
  const cabinet = pairDecorBlockId("cabinet");
  const block = blockFile(cabinet);
  const lifts = new Set(
    (block.permutations as { components: Record<string, unknown> }[]).map(
      ({ components }) =>
        (
          components["minecraft:transformation"] as {
            translation: [number, number, number];
          }
        ).translation[1],
    ),
  );
  expect([...lifts]).toEqual([3 / 16]);
  const [box] = selectionBoxes(cabinet);
  const { bottom, top } = vertical(defined(box, "cabinet box").box);
  for (const height of [undefined, 3])
    expect(pressedShape(cabinet, height)).toEqual({
      kind: "room",
      bottom: bottom + 3 / 16,
      top: top + 3 / 16,
    });
  expect(pressedHeight("Down", 0.4, pressedShape(cabinet, undefined))).toBe(
    3 / 16,
  );
});

it("corrects the shared drawer block side heights without embedding the door split in infrastructure", async () => {
  const boxes = selectionBoxes(pairDecorBlockId("drawers"));
  expect(boxes).toHaveLength(2);
  expect(pressedShape(pairDecorBlockId("drawers"), undefined)).toEqual(
    vertical(defined(boxes[0], "empty counter box").box),
  );
  expect(vertical(defined(boxes[1], "counter decor box").box)).toEqual({
    kind: "room",
    bottom: 0,
    top: 1,
  });
  await fc.assert(
    fc.property(reported, fc.constantFrom(...FACES), (y, face) => {
      const shape = pressedShape(pairDecorBlockId("drawers"), undefined);
      expect(shape).toEqual({
        kind: "room",
        bottom: 0,
        top: COUNTER_HEIGHT / 16,
      });
      expect(pressedHeight(face, y, shape)).toBe(
        face === "Up" ? COUNTER_HEIGHT / 16 : face === "Down" ? 0 : 1 - y,
      );
    }),
  );
});

const location = fc.record({ x: fraction, y: fraction, z: fraction });

const woolPress = (
  faceLocation: { x: number; y: number; z: number },
  inputMode: string | undefined,
  face = "East",
) =>
  pressedPoint({ face, faceLocation, inputMode }, "minecraft:yellow_wool", {});

it("corrects touch world-axis x and y while preserving z", async () => {
  await fc.assert(
    fc.property(location, (at) => {
      expect(woolPress(at, "Touch")).toEqual({
        x: 1 - at.x,
        y: 1 - at.y,
        z: at.z,
      });
    }),
  );
});
it("preserves x and z and corrects height for every non-touch input mode", async () => {
  await fc.assert(
    fc.property(
      location,
      fc.option(
        fc.string().filter((s) => s !== "Touch"),
        { nil: undefined },
      ),
      (at, mode) => {
        expect(woolPress(at, mode)).toEqual({ ...at, y: 1 - at.y });
      },
    ),
  );
  for (const mode of ["KeyboardAndMouse", "Gamepad", undefined]) {
    expect(woolPress({ x: 0, y: 4.679 / 16, z: 1 }, mode)).toEqual({
      x: 0,
      y: 1 - 4.679 / 16,
      z: 1,
    });
  }
});
it("reverses a touch side-face correction when applied twice within floating point precision", async () => {
  await fc.assert(
    fc.property(location, (at) => {
      const twice = woolPress(woolPress(at, "Touch"), "Touch");
      expect(twice.x).toBeCloseTo(at.x, 15);
      expect(twice.y).toBeCloseTo(at.y, 15);
      expect(twice.z).toBe(at.z);
    }),
  );
});
it.each([
  ["t1", 0.083, 0.207, true],
  ["t2", 0.974, 0.921, false],
  ["t3", 0.089, 0.447, true],
  ["t4", 0.954, 0.392, false],
  ["t5", 0.54, 0.021, false],
] as const)(
  "replays wool %s at (%s,%s) with east/left half=%s when facing +z",
  (_tap, x, z, east) => {
    const corrected = woolPress({ x, y: 0, z }, "Touch", "Up");
    expect(corrected.x > 0.5).toBe(east);
    expect(corrected.y).toBe(1);
    expect(corrected.z).toBe(z);
  },
);
