import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import type { PasteAt } from "../../../src/application/build/pasteAt";
import { PressPasteAim } from "../../../src/application/build/pressPasteAim";
import { ResolvePasteTarget } from "../../../src/application/build/resolvePasteTarget";
import { ShowPreview } from "../../../src/application/build/showPreview";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  pasteTarget,
} from "../../../src/domain/build/clipboard/clipboard";
import {
  frontBox,
  worldFront,
} from "../../../src/domain/build/clipboard/front";
import { frontPlacement } from "../../../src/domain/build/clipboard/placement";
import { previewModel } from "../../../src/domain/build/preview/preview";
import {
  effectiveTurn,
  FACINGS,
  oppositeFacing,
  turnBetween,
} from "../../../src/domain/build/rotation/facing";
import { rotatedSize } from "../../../src/domain/build/rotation/quarterTurn";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import type { BlockFace } from "../../../src/domain/shared/blockFace";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { cell } from "../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import { buildFixture } from "../../support/buildFixture";
import { playerId } from "../../support/buildValues";
import {
  FakeAimReader,
  FakeFeedback,
  FakeGroundProbe,
  FakeSessions,
  FakeWorld,
  fakeSyncTapTarget,
  nether,
} from "./fakes";

const tapped = fc
  .record({
    cell,
    face: fc.constantFrom<BlockFace | undefined>(
      "up",
      "down",
      "north",
      "south",
      "east",
      "west",
      undefined,
    ),
  })
  .map(({ cell, face }) => blockTapOf(nether, cell, face));
const facing = fc.constantFrom(...FACINGS);

function setup() {
  const { repo, session } = buildFixture();
  const clipboard = structureClipboard(
    cellBox(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 1, y: 2, z: 3 })),
  );
  holdClipboard(session, clipboard);
  expect(session.resumePasteAim()).toBe(true);
  return { repo, session, clipboard };
}

it("matches the domain target for every face and turn, including a tap without a face", async () => {
  await fc.assert(
    fc.property(tapped, facing, (tap, facing) => {
      const { repo, session, clipboard } = setup();
      session.tapPaste(tap, 0, facing);
      const resolver = new ResolvePasteTarget(repo, new FakeGroundProbe());
      expect(
        resolver.execute({ playerId, dimensionId: nether, tick: 0 }),
      ).toEqual({
        kind: "target",
        target: pasteTarget(
          clipboard,
          { ...tap, facing },
          turnBetween(clipboard.facing, facing),
        ),
      });
    }),
  );
});

it.each([
  ["north", 0, "south"],
  ["east", 1, "west"],
] as const)(
  "faces a south-front structure toward a player looking %s",
  (facing, turn, front) => {
    const { session, repo, clipboard } = setup();
    session.loadStructure(
      borrowedClipboard({
        name: clipboard.contents.handle,
        size: { x: 3, y: 1, z: 2 },
        front: "south",
        lift: 0,
      }),
      { cell: cellOf({ x: 10, y: 64, z: 10 }), dimensionId: nether, facing },
    );
    expect(
      new ResolvePasteTarget(repo, new FakeGroundProbe()).execute({
        playerId,
        dimensionId: nether,
        tick: 0,
      }),
    ).toMatchObject({ kind: "target", target: { turn, front } });
  },
);

it("uses the feet cell and facing without probing ground", async () => {
  await fc.assert(
    fc.property(
      tapped,
      facing,
      fc.integer({ min: -64, max: 64 }),
      fc.constantFrom(0, 1, 2, 3),
      (tap, locked, lift, manual) => {
        const { repo, session, clipboard } = setup();
        holdClipboard(session, {
          ...clipboard,
          placement: frontPlacement(lift),
        });
        const probe = new FakeGroundProbe();
        const resolver = new ResolvePasteTarget(repo, probe);
        const command = { playerId, dimensionId: nether, tick: 0 };
        expect(resolver.execute(command)).toEqual({ kind: "noTarget" });
        session.standPaste({ ...tap, facing: locked });
        for (let i = 0; i < manual; i++) session.rotatePaste();
        const turn = effectiveTurn(clipboard.facing, locked, manual);
        const box = frontBox(
          { ...tap, facing: locked },
          rotatedSize(clipboard.size, turn),
          lift,
        );
        const result = resolver.execute(command);
        expect(result).toEqual({
          kind: "target",
          target: {
            turn,
            box,
            anchor: box.min,

            front: worldFront(oppositeFacing(locked), manual),
          },
        });
        expect(
          resolver.execute({
            ...command,
            fresh: true,
          }),
        ).toEqual(result);
        session.pasted();
        const otherFace = tap.face === "down" ? "up" : "down";
        session.standPaste({ ...tap, face: otherFace, facing: locked });
        expect(resolver.execute(command)).toEqual(result);
        expect(probe.calls).toEqual([]);
      },
    ),
  );
});

it("snaps the aimed target down to flat ground", async () => {
  await fc.assert(
    fc.property(
      tapped,
      facing,
      fc.integer({ min: 1, max: BUILD_SPEC.groundSearchDepth - 2 }),
      (tap, facing, drop) => {
        const { repo, session, clipboard } = setup();
        session.tapPaste(tap, 0, facing);
        const unsnapped = pasteTarget(
          clipboard,
          { ...tap, facing },
          turnBetween(clipboard.facing, facing),
        );
        const groundY = unsnapped.box.min.y - drop - 1;
        const probe = new FakeGroundProbe();
        probe.topOf = () => groundY;
        const resolver = new ResolvePasteTarget(repo, probe);
        const min = { ...unsnapped.box.min, y: groundY + 1 };
        expect(
          resolver.execute({ playerId, dimensionId: nether, tick: 0 }),
        ).toEqual({
          kind: "target",
          target: {
            ...unsnapped,
            box: {
              min,
              max: { ...unsnapped.box.max, y: unsnapped.box.max.y - drop },
            },
            anchor: min,
            corner: { ...unsnapped.corner, y: min.y },
          },
        });
      },
    ),
  );
});

it("returns no target without a session or clipboard", () => {
  const repo = new FakeSessions();
  const resolver = new ResolvePasteTarget(repo, new FakeGroundProbe());
  expect(resolver.execute({ playerId, dimensionId: nether, tick: 0 })).toEqual({
    kind: "noTarget",
  });
  expect(repo.get(playerId)).toBeUndefined();
  repo.getOrCreate(playerId);
  expect(resolver.execute({ playerId, dimensionId: nether, tick: 0 })).toEqual({
    kind: "noTarget",
  });
});

it("draws the same paste box that the press sends to PasteAt", async () => {
  await fc.assert(
    fc.property(
      tapped,
      facing,
      fc.boolean(),
      fc.boolean(),
      fc.constantFrom(0, 1, 2, 3),
      (tap, facing, hasBlock, sneaking, manualTurn) => {
        const { repo, session, clipboard } = setup();
        for (let i = 0; i < manualTurn; i++) session.rotatePaste();
        for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
          session.tickMode({ holding: true });
        if (hasBlock) session.tapPaste(tap, 0, facing);
        const reader = new FakeAimReader();
        const read = vi.spyOn(reader, "aim");
        const feedback = new FakeFeedback();
        const probe = new FakeGroundProbe();
        probe.topOf = (x, z, fromY) => fromY - 1 - ((((x + z) % 7) + 7) % 7);
        const resolver = new ResolvePasteTarget(repo, probe);
        const execute = vi.fn<PasteAt["execute"]>(() => "pasted");
        const press = new PressPasteAim(
          repo,
          { execute } as unknown as PasteAt,
          feedback,
          resolver,
          { facingOf: () => facing },
          { standOf: () => undefined },
        );
        new ShowPreview(
          repo,
          feedback,
          reader,
          resolver,
          fakeSyncTapTarget(),
          new FakeWorld(),
          { execute: () => "none" },
        ).execute(0);
        const result = press.execute({
          playerId,
          dimensionId: nether,
          quietTicks: Infinity,
          tick: 0,
          sneaking,
        });
        expect(read).not.toHaveBeenCalled();
        if (!hasBlock) {
          expect(result).toBe(sneaking ? "ignored" : "menu");
          expect(execute).not.toHaveBeenCalled();
          expect(feedback.previews).toEqual([]);
          return;
        }
        if (!sneaking) {
          expect(result).toBe("menu");
          expect(execute).not.toHaveBeenCalled();
          expect(feedback.previews).toHaveLength(1);
          return;
        }
        expect(result).toBe("pasted");
        expect(execute).toHaveBeenCalledTimes(1);
        const target = execute.mock.calls[0]?.[0].target;
        if (!target) throw new Error("Expected a paste target");
        expect(target.anchor).toEqual(target?.box.min);
        expect(target?.turn).toBe(
          effectiveTurn(clipboard.facing, facing, manualTurn),
        );
        expect(probe.calls.every((call) => call.dimensionId === nether)).toBe(
          true,
        );
        const unsnapped = pasteTarget(
          clipboard,
          { ...tap, facing },
          effectiveTurn(clipboard.facing, facing, manualTurn),
        );
        if (!unsnapped) throw new Error("Expected hit target");
        expect(
          probe.calls.every((call) => call.fromY === unsnapped.box.min.y),
        ).toBe(true);
        expect(target?.corner).toEqual({
          ...unsnapped.corner,
          y: target?.box.min.y,
        });
        expect(target?.box.min.y).toBeLessThanOrEqual(unsnapped.box.min.y);
        expect(feedback.previews).toHaveLength(1);
        expect(feedback.previews[0]?.set).toEqual(
          previewModel(session.flow, {
            blink: true,
            pasteTarget: { ...target, placement: clipboard.placement.kind },
          }).set,
        );
      },
    ),
  );
});

it("refuses no ground with feedback and no paste outline or placement", () => {
  const { repo, session } = setup();
  for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
    session.tickMode({ holding: true });
  const probe = new FakeGroundProbe();
  probe.topOf = () => undefined;
  const resolver = new ResolvePasteTarget(repo, probe);
  const reader = new FakeAimReader();
  const tap = blockTapOf(nether, cellOf({ x: 0, y: 80, z: 0 }), "up");
  session.tapPaste(tap, 0, "east");
  const feedback = new FakeFeedback();
  const execute = vi.fn<PasteAt["execute"]>(() => "pasted");
  expect(resolver.execute({ playerId, dimensionId: nether, tick: 0 })).toEqual({
    kind: "noGround",
  });
  new ShowPreview(
    repo,
    feedback,
    reader,
    resolver,
    fakeSyncTapTarget(),
    new FakeWorld(),
    { execute: () => "none" },
  ).execute(0);
  const press = new PressPasteAim(
    repo,
    { execute } as unknown as PasteAt,
    feedback,
    resolver,
    { facingOf: () => "east" },
    { standOf: () => undefined },
  );
  expect(
    press.execute({
      playerId,
      dimensionId: nether,
      tick: 0,
      quietTicks: Infinity,
      sneaking: true,
    }),
  ).toBe("refused");
  expect(feedback.messages).toEqual([{ message: "noGround" }]);
  expect(feedback.previews).toEqual([]);
  expect(execute).not.toHaveBeenCalled();
});

it("caches unchanged preview snaps until expiry and re-probes on a press", () => {
  const { repo, session } = setup();
  const probe = new FakeGroundProbe();
  const resolver = new ResolvePasteTarget(repo, probe);
  const hit = blockTapOf(nether, cellOf({ x: 0, y: 80, z: 0 }), "up");
  session.tapPaste(hit, 0, "east");
  const resolve = (tick: number, extra: Partial<{ fresh: boolean }> = {}) => {
    probe.calls = [];
    const result = resolver.execute({
      playerId,
      dimensionId: nether,
      tick,
      ...extra,
    });
    return { result, probed: probe.calls.length > 0 };
  };
  const first = resolve(0);
  expect(first.probed).toBe(true);
  expect(resolve(BUILD_SPEC.groundCacheTicks - 1)).toEqual({
    result: first.result,
    probed: false,
  });
  expect(resolve(BUILD_SPEC.groundCacheTicks).probed).toBe(true);
  expect(resolve(BUILD_SPEC.groundCacheTicks, { fresh: true }).probed).toBe(
    true,
  );
  probe.calls = [];
  const moved = { ...hit, cell: cellOf({ x: 1, y: 80, z: 0 }) };
  session.tapPaste(moved, 0, "east");
  resolver.execute({
    playerId,
    dimensionId: nether,
    tick: BUILD_SPEC.groundCacheTicks,
  });
  expect(probe.calls.length).toBeGreaterThan(0);
  probe.calls = [];
  const dimensionId = asDimensionId("minecraft:overworld");
  session.tapPaste({ ...moved, dimensionId }, 0, "east");
  resolver.execute({
    playerId,
    dimensionId,
    tick: BUILD_SPEC.groundCacheTicks,
  });
  expect(probe.calls.length).toBeGreaterThan(0);
});

it("reads one cell per footprint column on flat ground", () => {
  const { repo, session, clipboard } = setup();
  const probe = new FakeGroundProbe();
  session.tapPaste(
    blockTapOf(nether, cellOf({ x: 0, y: 80, z: 0 }), "up"),
    0,
    "east",
  );
  new ResolvePasteTarget(repo, probe).execute({
    playerId,
    dimensionId: nether,
    tick: 0,
  });
  expect(probe.calls).toHaveLength(clipboard.size.x * clipboard.size.z);
  expect(probe.calls.slice(1).every((call) => call.fromY === call.toY)).toBe(
    true,
  );
});

it("rejects a tap in another dimension without probing ground", () => {
  const { repo, session } = setup();
  const probe = new FakeGroundProbe();
  const tap = blockTapOf(
    asDimensionId("minecraft:overworld"),
    cellOf({ x: 0, y: 80, z: 0 }),
    "up",
  );
  session.tapPaste(tap, 0, "east");
  expect(
    new ResolvePasteTarget(repo, probe).execute({
      playerId,
      dimensionId: nether,
      tick: 0,
    }),
  ).toEqual({ kind: "noTarget" });
  expect(probe.calls).toEqual([]);
});
