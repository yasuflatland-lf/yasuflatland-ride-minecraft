import * as fc from "fast-check";
import { expect, it } from "vitest";
import { TrackGaze } from "../../../src/application/build/trackGaze";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox } from "../../../src/domain/build/box";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { cell } from "../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import { enterHeightStep } from "../../support/buildSession";
import { nether } from "./fakes";
import { wandFixture } from "./fakes/pressWand";

const playerId = asPlayerId("builder");
const player = { playerId, dimensionId: nether };
const stone = blockStateOf("minecraft:stone");
// Leave room in the Nether for the roof and stair goals above the start.
const cells = fc
  .tuple(cell, fc.integer({ min: 0, max: 80 }))
  .map(([c, y]) => cellOf({ ...c, y }));

it("sets a one-cell endpoint on the second block press and ignores later gaze", async () => {
  const { repo, press, world, feedback } = wandFixture();
  const foot = cellOf({ x: 0, y: 64, z: 0 });
  world.put(foot, stone);
  const input = {
    playerId,
    intent: "selectPoint" as const,
    tap: blockTapOf(nether, foot),
  };
  expect(press.execute(input)).toBe("none");
  expect(press.execute(input)).toBe("none");
  expect(feedback.messages.at(-1)).toEqual({ message: "endSet", count: 1 });

  const session = repo.getOrCreate(playerId);
  expect(session.flow).toMatchObject({
    kind: "selected",
    selection: { box: cellBox(foot, foot) },
  });
  const selected = session.flow;
  const trackGaze = new TrackGaze(world);
  await fc.assert(
    fc.property(
      cells,
      fc.integer({ min: -90, max: 90 }),
      fc.integer({ min: 0, max: 359 }),
      (origin, pitch, yaw) => {
        const elevation = (pitch * Math.PI) / 180;
        const azimuth = (yaw * Math.PI) / 180;
        trackGaze.execute(session, {
          input: "pointer",
          ray: {
            origin,
            direction: {
              x: Math.cos(elevation) * Math.cos(azimuth),
              y: Math.sin(elevation),
              z: Math.cos(elevation) * Math.sin(azimuth),
            },
          },
        });
        expect(session.flow).toBe(selected);
      },
    ),
    { examples: [[cellOf({ x: -6, y: 65, z: 0 }), 60, 0]] },
  );
});

it("fixes a virtual span seven blocks apart in height and ignores later gaze", async () => {
  const { repo, press, world, feedback } = wandFixture();
  const start = cellOf({ x: 0, y: 64, z: 0 });
  const end = cellOf({ x: 0, y: 71, z: 2 });
  world.put(start, stone);
  press.execute({
    playerId,
    intent: "selectPoint",
    tap: blockTapOf(nether, start),
  });
  expect(
    press.execute({
      ...player,
      intent: "fixEndpoint",
      itemUse: {
        aim: {
          input: "pointer",
          ray: {
            origin: { x: -5.5, y: 71.5, z: 2.5 },
            direction: { x: 1, y: 0, z: 0 },
          },
        },
        tick: 0,
        sneaking: false,
      },
    }),
  ).toBe("none");
  const session = repo.getOrCreate(playerId);
  const selection = {
    kind: "selected",
    freshEnd: true,
    taps: { from: start, to: end },
    selection: { box: cellBox(start, end) },
  };
  expect(session.flow).toMatchObject(selection);
  expect(feedback.messages.at(-1)).toEqual({ message: "endSet", count: 24 });

  const trackGaze = new TrackGaze(world);
  await fc.assert(
    fc.property(
      cells,
      fc.integer({ min: -90, max: 90 }),
      fc.integer({ min: 0, max: 359 }),
      (origin, pitch, yaw) => {
        const elevation = (pitch * Math.PI) / 180;
        const azimuth = (yaw * Math.PI) / 180;
        trackGaze.execute(session, {
          input: "pointer",
          ray: {
            origin,
            direction: {
              x: Math.cos(elevation) * Math.cos(azimuth),
              y: Math.sin(elevation),
              z: Math.cos(elevation) * Math.sin(azimuth),
            },
          },
        });
        expect(session.flow).toMatchObject(selection);
      },
    ),
    { examples: [[cellOf({ x: -6, y: 72, z: 1 }), -60, 0]] },
  );
});

it("samples the final ray before offering the shape or roof contents menu", async () => {
  await fc.assert(
    fc.property(
      cells,
      fc.constantFrom("gable" as const, "hip" as const),
      (cell, roof) => {
        const { repo, press, world } = wandFixture();
        world.put(cell, stone);
        const end = { ...cell, x: cell.x + 4, z: cell.z + 4 };
        for (const point of [cell, end]) {
          expect(
            press.execute({
              playerId,
              intent: "selectPoint",
              tap: blockTapOf(nether, point),
            }),
          ).toBe("none");
        }
        const session = repo.getOrCreate(playerId);
        const ray = {
          origin: { x: cell.x - 1.5, y: cell.y + 4, z: cell.z + 2.5 },
          direction: { x: 0.8, y: 0.6, z: 0 },
        };
        expect(press.execute({ playerId, intent: "confirmLiveHeight" })).toBe(
          "none",
        );
        expect(session.flow.kind).toBe("baseHeight");
        expect(
          press.execute({ playerId, intent: "confirmLiveHeight", ray }),
        ).toBe("utilityMenu");
        expect(session.flow).toMatchObject({
          kind: "selected",
          selection: {
            box: cellBox(cell, cellOf({ ...end, y: cell.y + 3 })),
          },
        });
        enterHeightStep(session, roof);
        expect(press.execute({ playerId, intent: "aimHeight" })).toBe("none");
        expect(
          press.execute({
            playerId,
            intent: "aimHeight",
            ray: { ...ray, direction: { x: 1, y: 0, z: 0 } },
          }),
        ).toBe("contentsMenu");
        expect(session.flow).toMatchObject({
          kind: "heightStep",
          liveHeight: 5,
        });
      },
    ),
  );
});

it("fixes a virtual endpoint and offers the stair or terrace form only for a valid goal", async () => {
  await fc.assert(
    fc.property(
      cells,
      fc.constantFrom("stairs" as const, "terrace" as const),
      fc.boolean(),
      (cell, op, confirmByTap) => {
        const { repo, press, world, feedback } = wandFixture();
        world.put(cell, stone);
        press.execute({
          playerId,
          intent: "selectPoint",
          tap: blockTapOf(nether, cell),
        });
        const ray = {
          origin: { ...cell, x: cell.x - 1, z: cell.z + 2 },
          direction: { x: 1, y: 0, z: 0 },
        };
        const sample = { input: "pointer" as const, ray };
        expect(
          press.execute({
            ...player,
            intent: "fixEndpoint",
            itemUse: { aim: sample, tick: 0, sneaking: false },
          }),
        ).toBe("none");
        const session = repo.getOrCreate(playerId);
        expect(session.flow).toMatchObject({
          kind: "selected",
          taps: { from: cell, to: { ...cell, z: cell.z + 2 } },
        });
        expect(press.execute({ playerId, intent: "openUtilityMenu" })).toBe(
          "utilityMenu",
        );
        session.chooseStairs(op);
        expect(
          press.execute({
            playerId,
            intent: "confirmStairGoal",
            quietTicks: 9,
          }),
        ).toBe("none");
        expect(feedback.messages.at(-1)?.message).toBe("stairTapGoal");
        const tap = blockTapOf(
          nether,
          cellOf({ x: cell.x + 4, y: cell.y + 2, z: cell.z + 1 }),
          "up",
        );
        expect(
          press.execute({
            playerId,
            intent: "tapStairGoal",
            tap,
            quietTicks: 9,
          }),
        ).toBe("none");
        expect(
          press.execute({
            playerId,
            intent: confirmByTap ? "tapStairGoal" : "confirmStairGoal",
            tap,
            quietTicks: 9,
          }),
        ).toBe(op === "stairs" ? "stairContents" : "terraceMenu");
        expect(session.flow).toMatchObject({
          kind: "stairContents",
          op,
          staircase: { rise: 2, run: 4 },
        });
      },
    ),
  );
});

it("opens paste options on a plain press and refreshes only a completed paste", async () => {
  await fc.assert(
    fc.property(cells, fc.nat(), (cell, tick) => {
      const { press, repo, structures, feedback, onPasted } = wandFixture();
      const session = repo.getOrCreate(playerId);
      holdClipboard(
        session,
        structureClipboard(cellBox(cell, cell), () => stone, structures),
      );
      expect(session.resumePasteAim()).toBe(true);
      const paste = {
        ...player,
        intent: "pasteAim" as const,
        quietTicks: Infinity,
      };
      expect(
        press.execute({
          ...paste,
          itemUse: { tick, sneaking: false, aim: undefined },
        }),
      ).toBe("pasteMenu");
      expect(
        press.execute({
          ...paste,
          itemUse: { tick, sneaking: true, aim: undefined },
        }),
      ).toBe("none");
      expect(feedback.messages.at(-1)?.message).toBe("pasteTapPosition");
      expect(onPasted).not.toHaveBeenCalled();
      const aim = {
        input: "pointer" as const,
        ray: { origin: cell, direction: { x: 1, y: 0, z: 0 } },
        block: { cell, face: "up" as const },
      };
      session.tapPaste(blockTapOf(nether, cell, "up"), 0, "east");
      expect(
        press.execute({ ...paste, itemUse: { tick, sneaking: true, aim } }),
      ).toBe("none");
      expect(session.flow).toEqual({ kind: "pasteAim", manualTurn: 0 });
      expect(onPasted).toHaveBeenCalledExactlyOnceWith(playerId, tick);
    }),
  );
});

it("opens the structure picker without a session", () => {
  const { press, repo } = wandFixture();
  expect(press.execute({ playerId, intent: "pickStructure" })).toBe(
    "structurePicker",
  );
  expect(repo.get(playerId)).toBeUndefined();
});
