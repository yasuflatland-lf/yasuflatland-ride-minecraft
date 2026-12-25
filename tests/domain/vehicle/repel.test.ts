import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  dot,
  forward,
  length,
  localOffset,
} from "../../../src/domain/shared/vec";
import { selectRepels } from "../../../src/domain/vehicle/repel";
import { SPEC } from "../../../src/domain/vehicle/spec";
import { blockCoordinate, yaw } from "../../support/arbitraries";

const body = { front: 3, rear: 4, halfWidth: 1 };
// Quarter-block offsets must land both inside and outside the contact volume.
const quarter = blockCoordinate(24).map((n) => n / 4);

it("selects exactly the unprotected hostiles inside the expanded body and contact height", async () => {
  await fc.assert(
    fc.property(
      quarter,
      quarter,
      fc.oneof(quarter, fc.constantFrom(SPEC.ramMinDy, SPEC.ramMaxDy, 0)),
      (x, z, y) => {
        const offset = { x, y, z };
        const inside =
          Math.abs(x) <= body.halfWidth + SPEC.repelMargin &&
          z >= -body.rear - SPEC.repelMargin &&
          z <= body.front + SPEC.repelMargin &&
          y >= SPEC.ramMinDy &&
          y <= SPEC.ramMaxDy;
        const hits = selectRepels(
          forward(0),
          [
            { id: "unknown", offset },
            { id: "cow", hostile: false, offset },
            { id: "rider", hostile: true, mount: "vehicle", offset },
            { id: "mob", hostile: true, offset },
            { id: "deck", hostile: true, mount: "deckSeat", offset },
          ],
          body,
        );
        expect(hits.map((h) => h.id)).toEqual(inside ? ["mob", "deck"] : []);
      },
    ),
    { numRuns: 1000 },
  );
});

it("rotates the outward push with the scene and pushes forward at the center", async () => {
  await fc.assert(
    fc.property(
      yaw,
      fc.integer({ min: -5, max: 4 }),
      fc.integer({ min: -2, max: 2 }),
      (yaw, ahead, side) => {
        function pushAt(angle: number) {
          const f = forward(angle);
          const offset = { ...localOffset(f, ahead, side), y: 0 };
          const hits = selectRepels(
            f,
            [{ id: "mob", hostile: true, offset }],
            body,
          );
          expect(hits).toHaveLength(1);
          const [hit] = hits;
          if (!hit) expect.unreachable();
          expect(hit.damage).toBe(SPEC.repelDamage);
          expect(hit.pushUp).toBe(SPEC.repelPushUp);
          expect(length(hit.push)).toBeCloseTo(SPEC.repelPush);
          const direction = length(offset) === 0 ? f : offset;
          expect(dot(hit.push, direction)).toBeCloseTo(
            length(direction) * SPEC.repelPush,
          );
          return hit.push;
        }
        const base = pushAt(0);
        const rotated = pushAt(yaw);
        const expected = localOffset(forward(yaw), base.z, -base.x);
        expect(rotated.x).toBeCloseTo(expected.x);
        expect(rotated.z).toBeCloseTo(expected.z);
      },
    ),
    { examples: [[45, 0, 0]] },
  );
});
