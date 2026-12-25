import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { heightStepBox } from "../../../src/domain/build/flow/heightFlow";
import type { HeightStepFlow } from "../../../src/domain/build/flow/state";
import type { HeightStepKind } from "../../../src/domain/build/volume/kind";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId } from "../../../src/domain/shared/ids";

const coordinate = fc.integer({ min: -100, max: 100 });
const cell = fc.record({ x: coordinate, y: coordinate, z: coordinate });
const dimensionId = asDimensionId("minecraft:overworld");
const stone = blockStateOf("minecraft:stone");

const heightStepKind = fc.constantFrom<HeightStepKind>(
  "gable",
  "hip",
  "cube",
  "cylinder",
  "sphere",
);

it("grows the inclusive height-step box from its base without changing the flow", async () => {
  await fc.assert(
    fc.property(
      cell,
      cell,
      fc.integer({ min: 1, max: 400 }),
      heightStepKind,
      fc.boolean(),
      (a, b, height, kind, heightLocked) => {
        const base = cellBox(cellOf(a), cellOf(b));
        const flow: HeightStepFlow = {
          kind: "heightStep",
          base,
          heightedKind: kind,
          liveHeight: height,
          heightLocked,
          start: { dimensionId, cell: cellOf(a), material: stone },
          taps: { from: cellOf(a), to: cellOf(b) },
        };
        const before = structuredClone(flow);
        const box = heightStepBox(flow);
        expect(box.min).toEqual(base.min);
        expect(box.max.x).toBe(base.max.x);
        expect(box.max.z).toBe(base.max.z);
        expect(box.max.y - box.min.y + 1).toBe(height);
        expect(flow).toEqual(before);
      },
    ),
  );
});
