import * as fc from "fast-check";
import { expect, it } from "vitest";
import { RotateBox } from "../../../src/application/build/rotateBox";
import { RotateSelection } from "../../../src/application/build/rotateSelection";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { planRotationAboutCenter } from "../../../src/domain/build/rotation/rotateBox";
import { cellOf } from "../../../src/domain/shared/cells";
import { buildFixture } from "../../support/buildFixture";
import { tappedSelection } from "../../support/buildSelection";
import { aimLiveHeight, aimSelectedHeight } from "../../support/buildSession";
import { playerId } from "../../support/buildValues";
import { nether, overworld } from "./fakes";

const from = cellOf({ x: 4, y: 64, z: 0 });
const to = cellOf({ x: 0, y: 65, z: 2 });
const span = cellBox(from, to);
const material = blockStateOf("minecraft:stone");

function setup(liveHeight: number) {
  const { world, structures, repo, feedback, players, log, session } =
    buildFixture();
  aimLiveHeight(session, {
    from,
    to,
    dimensionId: overworld,
    material,
    height: liveHeight,
  });
  const core = new RotateBox(repo, world, players, structures, feedback, log);
  return {
    session,
    structures,
    feedback,
    rotate: new RotateSelection(repo, core, feedback, world),
  };
}

it("rotates the tapped span for any live height", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 256 }), (liveHeight) => {
      const { rotate, session, structures } = setup(liveHeight);
      expect(rotate.execute({ playerId, dimensionId: overworld })).toBe(
        "rotated",
      );
      expect(structures.calls).toContainEqual({
        kind: "capture",
        box: span,
        dimensionId: overworld,
        ownerId: playerId,
        mode: "exact",
      });
      expect(session.flow).toMatchObject({
        kind: "selected",
        menuLevel: "root",
        ...tappedSelection(
          {
            box: planRotationAboutCenter(span).target,
            material,
            dimensionId: overworld,
          },
          planRotationAboutCenter(span).target.min,
          planRotationAboutCenter(span).target.max,
        ),
      });
    }),
  );
});

it.each([
  ["edit", "busy"],
  ["terrain", "busyTerrain"],
] as const)(
  "keeps the confirmed span selected when a busy edit refuses rotation (%s)",
  (run, message) => {
    const { rotate, session, feedback } = setup(7);
    session.beginEdit(run);
    expect(rotate.execute({ playerId, dimensionId: overworld })).toBe(
      "refused",
    );
    expect(feedback.messages.at(-1)?.message).toBe(message);
    expect(session.flow).toMatchObject({
      kind: "selected",
      menuLevel: "root",
      selection: { box: span },
      taps: { from: from, to: to },
    });
  },
);

it("reports no selection in another dimension and preserves live height", () => {
  const { rotate, session, structures, feedback } = setup(7);
  const before = session.flow;
  expect(rotate.execute({ playerId, dimensionId: nether })).toBe("noSelection");
  expect(feedback.messages.at(-1)?.message).toBe("noSelection");
  expect(session.flow).toBe(before);
  expect(structures.calls).toEqual([]);
});

it("turns the current footprint and confirmed height when editing height again", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 3, max: 12 }),
      fc.boolean(),
      (height, turnFirst) => {
        const { session, rotate, structures } = setup(height);
        const flow = session.flow;
        if (flow.kind !== "baseHeight") throw new Error("Expected baseHeight");
        session.confirmLiveHeight();
        const cmd = { playerId, dimensionId: overworld };
        if (turnFirst) expect(rotate.execute(cmd)).toBe("rotated");
        const selected = session.flow;
        if (selected.kind !== "selected") throw new Error("Expected selected");
        const before = selected.selection.box;
        aimSelectedHeight(session, 1);
        structures.calls.length = 0;
        expect(rotate.execute(cmd)).toBe("rotated");
        expect(structures.calls).toContainEqual({
          kind: "capture",
          box: before,
          dimensionId: overworld,
          ownerId: playerId,
          mode: "exact",
        });
        const target = planRotationAboutCenter(before).target;
        expect(session.flow).toMatchObject({
          selection: { box: target },
          taps: {
            from: { ...target.min, y: from.y },
            to: { ...target.max, y: to.y },
          },
        });
      },
    ),
  );
});
