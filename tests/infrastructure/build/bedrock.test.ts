import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import type { BuildMessage } from "../../../src/application/build/ports/feedback";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { cornerMarkerEdges } from "../../../src/domain/build/cornerMarker";
import type { PreviewSet } from "../../../src/domain/build/preview/preview";
import { boxOutline } from "../../../src/domain/build/preview/preview";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockBlockWorld } from "../../../src/infrastructure/build/bedrock/bedrockBlockWorld";
import { BedrockFeedback } from "../../../src/infrastructure/build/bedrock/bedrockFeedback";
import { BUILD_MESSAGE } from "../../../src/infrastructure/build/identifiers";
import { recordMessages } from "../../../src/infrastructure/build/testHooks/recordMessages";
import { LAID_BLOCK_TAG } from "../../../src/infrastructure/shared/identifiers";
import {
  BlockPermutation,
  fakeBedrock,
  resetFakeBedrock,
} from "../../support/fakeBedrock";

import { readLang } from "../../support/lang";

const { world } = fakeBedrock;

const engine = { getBlock: vi.fn(), heightRange: { min: -64, max: 320 } };
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    MolangVariableMap: class {
      readonly colors: Record<string, unknown> = {};
      readonly vectors: Record<string, unknown> = {};
      readonly floats: Record<string, unknown> = {};

      setColorRGB(name: string, color: unknown): void {
        this.colors[name] = color;
      }

      setVector3(name: string, vector: unknown): void {
        this.vectors[name] = vector;
      }

      setFloat(name: string, value: number): void {
        this.floats[name] = value;
      }
    },
  }),
);
beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
  world.getDimension.mockReturnValue({
    getBlock: engine.getBlock,
    heightRange: engine.heightRange,
  });
});
const dimension = asDimensionId("minecraft:overworld");
const playerId = asPlayerId("player");
const cell = fc.record({
  x: fc.integer({ min: -100, max: 100 }),
  y: fc.integer({ min: -60, max: 200 }),
  z: fc.integer({ min: -100, max: 100 }),
});

it("sends terrain notices to the owner in chat with the chunk or block count", () => {
  const sendMessage = vi.fn();
  world.getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    sendMessage,
  });
  const feedback = new BedrockFeedback();
  feedback.showNotice(playerId, { notice: "terrainWaiting", chunks: 7 });
  feedback.showNotice(playerId, { notice: "terrainDone", count: 42 });
  feedback.showNotice(playerId, { notice: "terrainIdleEnd", count: 12 });
  feedback.showNotice(playerId, { notice: "terrainDimensionEnd", count: 5 });
  expect(sendMessage.mock.calls).toEqual([
    [{ translate: "yasu_build.message.terrain_waiting", with: ["7"] }],
    [{ translate: "yasu_build.message.terrain_done", with: ["42"] }],
    [{ translate: "yasu_build.message.terrain_idle_end", with: ["12"] }],
    [{ translate: "yasu_build.message.terrain_dimension_end", with: ["5"] }],
  ]);
});

function preview(part: Partial<PreviewSet>): PreviewSet {
  return {
    startMarker: [],
    tapMarker: [],
    shape: [],
    endMarker: [],
    sharedMarker: [],
    roof: [],
    stairs: [],
    paste: [],
    pasteVertical: [],
    pasteFront: [],
    ...part,
  };
}

it("keeps all production feedback calls identical with recording enabled", async () => {
  const size = fc.record({ x: fc.nat(), y: fc.nat(), z: fc.nat() });
  await fc.assert(
    fc.property(
      fc.record({
        id: fc.string(),
        message: fc.oneof(
          fc.record({ message: fc.constant("endSet"), count: fc.nat() }),
          fc.record({
            message: fc.constant("building"),
            material: fc.string().map(blockStateOf),
          }),
          fc.record({
            message: fc.constant("undoDonePartial"),
            count: fc.nat(),
            skippedCount: fc.nat(),
          }),
        ),
        size,
        aiming: fc.option(fc.boolean(), { nil: undefined }),
        blockCount: fc.nat(),
        degrees: fc.constantFrom(0, 90, 180, 270),
        isSneaking: fc.boolean(),
        points: fc.array(cell, { maxLength: 4 }),
        previewDimension: fc.option(fc.constant(dimension), { nil: undefined }),
      }),
      (input) => {
        const calls = { actionBar: vi.fn(), chat: vi.fn(), particle: vi.fn() };
        world.getEntity.mockReturnValue({
          typeId: "minecraft:player",
          isValid: true,
          dimension: { id: dimension },
          isSneaking: input.isSneaking,
          onScreenDisplay: { setActionBar: calls.actionBar },
          sendMessage: calls.chat,
          spawnParticle: calls.particle,
        });
        const id = asPlayerId(input.id);
        const mode = {
          kind: "pasteReady" as const,
          size: input.size,
          blockCount: input.blockCount,
          degrees: input.degrees,
        };
        const showFeedback = (feedback: BedrockFeedback) => {
          feedback.showMessage(id, input.message);
          feedback.showMode(id, mode);
          feedback.showUndoHint(id);
          feedback.showSize(id, input.size, input.aiming);
          feedback.drawPreview(
            id,
            input.previewDimension,
            preview({
              startMarker: input.points.flatMap((point) =>
                cornerMarkerEdges(cellOf(point)),
              ),
              paste: input.points,
            }),
          );
        };

        showFeedback(new BedrockFeedback());
        const productionCalls = [
          calls.actionBar.mock.calls.slice(),
          calls.chat.mock.calls.slice(),
          calls.particle.mock.calls.slice(),
        ];
        for (const call of Object.values(calls)) call.mockClear();

        const feedback = new BedrockFeedback();
        const recorded = recordMessages(feedback);
        const onMessage = vi.fn();
        feedback.listeners.add({ onMessage });
        showFeedback(feedback);

        expect([
          calls.actionBar.mock.calls,
          calls.chat.mock.calls,
          calls.particle.mock.calls,
        ]).toEqual(productionCalls);
        expect(calls.actionBar).toHaveBeenLastCalledWith({
          translate: input.aiming
            ? BUILD_MESSAGE.heightAimSize
            : BUILD_MESSAGE.heightSize,
          with: [
            String(input.size.x),
            String(input.size.y),
            String(input.size.z),
          ],
        });
        expect(onMessage).toHaveBeenCalledExactlyOnceWith(id, input.message);
        expect(recorded.last(id)).toEqual(
          input.message.message === "building"
            ? { message: "building" }
            : input.message,
        );
        expect(recorded.lastMode(id)).toEqual(mode);
        expect(recorded.hints(id)).toBe(1);
      },
    ),
  );
});

it("preserves permutation states", async () => {
  await fc.assert(
    fc.property(cell, fc.constantFrom("x", "y", "z"), (at, axis) => {
      const state = blockStateOf("minecraft:oak_log", { pillar_axis: axis });
      const permutation = Object.assign(
        BlockPermutation.resolve(state.typeId, state.states),
        { type: { id: state.typeId } },
      );
      const setPermutation = vi.fn();
      engine.getBlock.mockReturnValue({ permutation, setPermutation });
      BlockPermutation.resolve.mockClear();
      BlockPermutation.resolve.mockReturnValueOnce(permutation);
      const blocks = new BedrockBlockWorld({ isProtected: () => false });
      expect(blocks.stateAt(dimension, cellOf(at))).toEqual(state);
      expect(blocks.setState(dimension, cellOf(at), state)).toBe(true);
      expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(
        state.typeId,
        state.states,
      );
      expect(setPermutation).toHaveBeenCalledWith(permutation);
    }),
  );
});

it("checks space claims before reading a block and refuses claimed cells", () => {
  const at = cellOf({ x: 1, y: 2, z: 3 });
  const isProtected = vi.fn(() => true);
  const blocks = new BedrockBlockWorld({ isProtected });
  expect(blocks.mayEdit(dimension, at)).toBe(false);
  expect(isProtected).toHaveBeenCalledExactlyOnceWith(dimension, at);
  expect(world.getDimension).not.toHaveBeenCalled();
  expect(engine.getBlock).not.toHaveBeenCalled();
  expect(blocks.mayRestore(dimension, at)).toBe(false);
  expect(isProtected).toHaveBeenLastCalledWith(dimension, at);
  expect(engine.getBlock).not.toHaveBeenCalled();
});

it("reads the laid tag for edits and lets snapshot Undo bypass the block read", () => {
  const at = cellOf({ x: 1, y: 2, z: 3 });
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const hasTag = vi.fn(() => true);
  engine.getBlock.mockReturnValue({ hasTag });
  expect(blocks.mayEdit(dimension, at)).toBe(false);
  expect(engine.getBlock).toHaveBeenCalledExactlyOnceWith(at);
  expect(hasTag).toHaveBeenCalledExactlyOnceWith(LAID_BLOCK_TAG);
  expect(blocks.mayRestore(dimension, at)).toBe(true);
  expect(engine.getBlock).toHaveBeenCalledTimes(1);

  hasTag.mockReturnValue(false);
  expect(blocks.mayEdit(dimension, at)).toBe(true);
});

it("reports air only when the engine can read an air block", () => {
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const at = cellOf({ x: 0, y: 0, z: 0 });
  engine.getBlock.mockReturnValue({ isAir: true });
  expect(blocks.isAir(dimension, at)).toBe(true);
  engine.getBlock.mockReturnValue({ isAir: false });
  expect(blocks.isAir(dimension, at)).toBe(false);
});

it("erases a block by writing air", () => {
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const setPermutation = vi.fn();
  engine.getBlock.mockReturnValue({ setPermutation });
  const air = BlockPermutation.resolve(AIR.typeId, AIR.states);
  BlockPermutation.resolve.mockClear();
  BlockPermutation.resolve.mockReturnValueOnce(air);
  expect(blocks.erase(dimension, cellOf({ x: 1, y: 2, z: 3 }))).toBe(true);
  expect(BlockPermutation.resolve).toHaveBeenCalledWith(AIR.typeId, AIR.states);
  expect(setPermutation).toHaveBeenCalledWith(air);
});

it("fails closed for unreadable blocks and rejected permutations", () => {
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const at = cellOf({ x: 0, y: 0, z: 0 });
  for (const get of [
    () => undefined,
    () => {
      throw new Error("unloaded");
    },
  ]) {
    engine.getBlock.mockImplementation(get);
    expect(blocks.stateAt(dimension, at)).toBeUndefined();
    expect(blocks.isAir(dimension, at)).toBe(false);
    expect(
      blocks.setState(dimension, at, blockStateOf("minecraft:stone")),
    ).toBe(false);
    expect(blocks.erase(dimension, at)).toBe(false);
    expect(blocks.mayEdit(dimension, at)).toBe(false);
  }
  const setPermutation = vi.fn();
  engine.getBlock.mockReturnValue({ setPermutation });
  BlockPermutation.resolve.mockImplementation(() => {
    throw new Error("invalid state");
  });
  expect(blocks.setState(dimension, at, blockStateOf("invalid"))).toBe(false);
  expect(setPermutation).not.toHaveBeenCalled();
  BlockPermutation.resolve.mockReset();
  setPermutation.mockImplementation(() => {
    throw new Error("unloaded");
  });
  expect(blocks.setState(dimension, at, blockStateOf("minecraft:stone"))).toBe(
    false,
  );
  expect(blocks.erase(dimension, at)).toBe(false);
});

it("supplies the English action bar arguments for every build message", async () => {
  const english = readLang("packs/yasu_ride_rp/texts/en_US.lang");
  await fc.assert(
    fc.property(
      fc.nat(),
      fc.nat(),
      fc.constantFrom("stone", "oak_log", "glass"),
      (count, skippedCount, block) => {
        const setActionBar = vi.fn();
        world.getEntity.mockReturnValue({
          typeId: "minecraft:player",
          isValid: true,
          onScreenDisplay: { setActionBar },
        });
        const feedback = new BedrockFeedback();
        const check = (
          message: BuildMessage,
          args: string[] | { rawtext: { translate: string }[] },
        ) => {
          const translate = BUILD_MESSAGE[message.message];
          setActionBar.mockClear();
          feedback.showMessage(playerId, message);
          expect(setActionBar).toHaveBeenCalledExactlyOnceWith({
            translate,
            with: args,
          });
          const line = english.get(translate);
          expect(line).toBeDefined();
          expect(Array.isArray(args) ? args : args.rawtext).toHaveLength(
            line?.match(/%s/g)?.length ?? 0,
          );
        };
        for (const message of [
          "pasteInactive",
          "pasteTapPosition",
          "structureReading",
          "placeTapPosition",
          "cutRestored",
          "cutIncomplete",
          "removing",
          "pointSet",
          "heightAim",
          "stairTapGoal",
          "noStairGoal",
          "materialRefused",
          "fillMaterialRefused",
          "endCleared",
          "startCleared",
          "selectionCleared",
          "noSelection",
          "roofAboveWorld",
          "busy",
          "busyTerrain",
          "noClipboard",
          "noGround",
          "spawnGlassRefused",
          "nothingToUndo",
          "pasteFailed",
          "pasteIncomplete",
          "pasteBlocked",
          "rotateBlocked",
          "rotateFailed",
          "copyUnreadable",
          "undoFailed",
        ] as const)
          check({ message }, []);
        for (const message of [
          "endSet",
          "copied",
          "editDone",
          "editDoneCount",
          "undoDone",
          "rotateTooLarge",
          "rotateDone",
        ] as const)
          check({ message, count }, [String(count)]);
        check({ message: "tooLarge", count }, [
          String(count),
          String(BUILD_SPEC.maxVolume),
          String(BUILD_SPEC.maxCopyVolume),
        ]);
        expect(BUILD_MESSAGE.terrainProgress).toBe(
          "yasu_build.message.terrain_progress",
        );
        check(
          { message: "terrainProgress", count, pendingChunks: skippedCount },
          [String(count), String(skippedCount)],
        );
        check({ message: "undoDonePartial", count, skippedCount }, [
          String(count),
          String(skippedCount),
        ]);
        check(
          { message: "building", material: blockStateOf(`minecraft:${block}`) },
          { rawtext: [{ translate: `tile.${block}.name` }] },
        );
      },
    ),
  );
});

it.each(["placeReading", "placeShown", "placeHidden"] as const)(
  "shows the structure name and size for %s",
  (kind) => {
    for (const isSneaking of [false, true]) {
      const setActionBar = vi.fn();
      world.getEntity.mockReturnValue({
        typeId: "minecraft:player",
        isValid: true,
        isSneaking,
        onScreenDisplay: { setActionBar },
      });
      const name = "mystructure:house";
      new BedrockFeedback().showMode(playerId, {
        kind,
        name,
        size: { x: 9, y: 12, z: 5 },
      });
      const line = {
        translate: BUILD_MESSAGE[kind],
        with: [name, "9", "12", "5"],
      };
      expect(setActionBar).toHaveBeenCalledWith(
        isSneaking
          ? {
              rawtext: [
                { translate: BUILD_MESSAGE.sneakingPrefix },
                { text: " " },
                line,
              ],
            }
          : line,
      );
    }
  },
);

it("sends translated sizes and bounded player-only particles at block centers", async () => {
  await fc.assert(
    fc.property(
      cell,
      cell,
      fc.constantFrom("selection" as const, "paste" as const),
      fc.nat(),
      (a, b, style, count) => {
        const setActionBar = vi.fn();
        const spawnParticle = vi.fn();
        const player = {
          typeId: "minecraft:player",
          isValid: true,
          dimension: { id: dimension },
          onScreenDisplay: { setActionBar },
          spawnParticle,
        };
        world.getEntity.mockReturnValue(player);
        const feedback = new BedrockFeedback();
        feedback.showSize(playerId, { x: 9, y: 12, z: 5 });
        expect(setActionBar).toHaveBeenLastCalledWith({
          translate: BUILD_MESSAGE.heightSize,
          with: ["9", "12", "5"],
        });
        feedback.showMode(playerId, {
          kind: "pasteReady",
          size: { x: 9, y: 12, z: 5 },
          blockCount: count,
          degrees: 270,
        });
        expect(setActionBar).toHaveBeenLastCalledWith({
          translate: BUILD_MESSAGE.pasteReady,
          with: ["9", "12", "5", String(count), "270"],
        });
        for (const sneaking of [false, true]) {
          Object.assign(player, { isSneaking: sneaking });
          feedback.showMode(playerId, {
            kind: "pasteAimed",
            size: { x: 9, y: 12, z: 5 },
            blockCount: count,
            degrees: 270,
          });
          const line = {
            translate: BUILD_MESSAGE.pasteAimed,
            with: ["9", "12", "5", String(count), "270"],
          };
          expect(setActionBar).toHaveBeenLastCalledWith(
            sneaking
              ? {
                  rawtext: [
                    { translate: BUILD_MESSAGE.sneakingPrefix },
                    { text: " " },
                    line,
                  ],
                }
              : line,
          );
        }
        const box = cellBox(cellOf(a), cellOf(b));
        const outlinePoints = boxOutline(box);
        const set = preview(
          style === "selection"
            ? { shape: outlinePoints }
            : { paste: outlinePoints },
        );
        feedback.drawPreview(playerId, dimension, set);
        expect(spawnParticle.mock.calls).toEqual(
          outlinePoints.map((p) => [
            style === "selection"
              ? "yasu_build:outline"
              : "minecraft:blue_flame_particle",
            p,
            style === "selection" ? expect.anything() : undefined,
          ]),
        );
        spawnParticle.mockClear();
        feedback.drawPreview(playerId, asDimensionId("minecraft:nether"), set);
        expect(spawnParticle).not.toHaveBeenCalled();
        player.isValid = false;
        setActionBar.mockClear();
        feedback.showMessage(playerId, { message: "selectionCleared" });
        feedback.showMode(playerId, {
          kind: "pasteReady",
          size: { x: 9, y: 12, z: 5 },
          blockCount: count,
          degrees: 270,
        });
        feedback.showSize(playerId, { x: 9, y: 12, z: 5 });
        feedback.drawPreview(playerId, dimension, set);
        expect(setActionBar).not.toHaveBeenCalled();
        expect(spawnParticle).not.toHaveBeenCalled();
      },
    ),
  );
});

it("draws the marker particles on the corner boundary for the owner only", async () => {
  await fc.assert(
    fc.property(cell, (at) => {
      const spawnParticle = vi.fn();
      const player = {
        typeId: "minecraft:player",
        isValid: true,
        dimension: { id: dimension },
        spawnParticle,
      };
      world.getEntity.mockReturnValue(player);
      const feedback = new BedrockFeedback();
      const edges = cornerMarkerEdges(cellOf(at));
      const set = preview({ startMarker: edges });
      feedback.drawPreview(playerId, dimension, set);
      expect(world.getEntity).toHaveBeenLastCalledWith(playerId);
      expect(spawnParticle).toHaveBeenCalledTimes(12);
      expect(
        spawnParticle.mock.calls.map(([particle, point]) => [particle, point]),
      ).toEqual(edges.map(({ center }) => ["yasu_build:marker", center]));
      spawnParticle.mockClear();
      feedback.drawPreview(playerId, asDimensionId("minecraft:nether"), set);
      expect(spawnParticle).not.toHaveBeenCalled();
      player.isValid = false;
      feedback.drawPreview(playerId, dimension, set);
      expect(spawnParticle).not.toHaveBeenCalled();
      world.getEntity.mockReturnValue(undefined);
      feedback.drawPreview(playerId, dimension, set);
      expect(spawnParticle).not.toHaveBeenCalled();
    }),
  );
});

it("stops a corner marker at the first rejected particle without throwing", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.integer({ min: 0, max: 11 }),
      (at, successfulSpawns) => {
        const spawnParticle = vi.fn(() => {
          if (spawnParticle.mock.calls.length > successfulSpawns) {
            throw new Error("unloaded");
          }
        });
        world.getEntity.mockReturnValue({
          typeId: "minecraft:player",
          isValid: true,
          dimension: { id: dimension },
          spawnParticle,
        });
        expect(() =>
          new BedrockFeedback().drawPreview(
            playerId,
            dimension,
            preview({
              startMarker: cornerMarkerEdges(cellOf(at)),
              shape: [{ x: 0, y: 0, z: 0 }],
              endMarker: cornerMarkerEdges(cellOf(at)),
            }),
          ),
        ).not.toThrow();
        expect(spawnParticle).toHaveBeenCalledTimes(successfulSpawns + 1);
      },
    ),
  );
});

it("passes each edge's axis and length to its particle", async () => {
  await fc.assert(
    fc.property(cell, (at) => {
      const spawnParticle = vi.fn();
      world.getEntity.mockReturnValue({
        typeId: "minecraft:player",
        isValid: true,
        dimension: { id: dimension },
        spawnParticle,
      });
      const edges = cornerMarkerEdges(cellOf(at));
      new BedrockFeedback().drawPreview(
        playerId,
        dimension,
        preview({ startMarker: edges }),
      );
      expect(spawnParticle.mock.calls).toEqual(
        edges.map(({ axis, center }) => [
          "yasu_build:marker",
          center,
          expect.objectContaining({
            colors: { "variable.color": { red: 1, green: 1, blue: 1 } },
            vectors: {
              "variable.direction": {
                x: Number(axis === "x"),
                y: Number(axis === "y"),
                z: Number(axis === "z"),
              },
            },
            floats: { "variable.length": 1.125 },
          }),
        ]),
      );
      expect(
        new Set(spawnParticle.mock.calls.map(([, , molang]) => molang)).size,
      ).toBe(12);
    }),
  );
});

it("draws marker and outline layers in order with their own colors", () => {
  const spawnParticle = vi.fn();
  world.getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    dimension: { id: dimension },
    spawnParticle,
  });
  const edges = cornerMarkerEdges(cellOf({ x: 1, y: 2, z: 3 })).slice(0, 2);
  const points = edges.map(({ center }) => center);
  new BedrockFeedback().drawPreview(
    playerId,
    dimension,
    preview({
      startMarker: edges,
      tapMarker: edges,
      shape: points,
      endMarker: edges,
      sharedMarker: edges,
    }),
  );
  const layers = [
    { particle: "yasu_build:marker", color: { red: 1, green: 1, blue: 1 } },
    { particle: "yasu_build:marker", color: { red: 1, green: 0.9, blue: 0.1 } },
    {
      particle: "yasu_build:outline",
      color: { red: 0.25, green: 1, blue: 0.35 },
    },
    {
      particle: "yasu_build:marker",
      color: { red: 1, green: 0.35, blue: 0.35 },
    },
    { particle: "yasu_build:marker", color: { red: 1, green: 0.7, blue: 0.2 } },
  ];
  expect(spawnParticle.mock.calls).toEqual(
    layers.flatMap(({ particle, color }) =>
      points.map((point) => [
        particle,
        point,
        expect.objectContaining({ colors: { "variable.color": color } }),
      ]),
    ),
  );
  const outlineMaps = spawnParticle.mock.calls
    .slice(4, 6)
    .map(([, , molang]) => molang);
  expect(new Set(outlineMaps).size).toBe(1);
});

it("draws outlines with the outline particle and flames without Molang variables in the viewer dimension when no dimension is fixed", () => {
  const spawnParticle = vi.fn();
  world.getEntity.mockReturnValue({
    typeId: "minecraft:player",
    isValid: true,
    dimension: { id: "minecraft:nether" },
    spawnParticle,
  });
  const point = { x: 1, y: 2, z: 3 };
  new BedrockFeedback().drawPreview(
    playerId,
    undefined,
    preview({
      shape: [point],
      roof: [point],
      stairs: [point],
      paste: [point],
      pasteVertical: [point],
      pasteFront: [point],
    }),
  );
  expect(spawnParticle.mock.calls).toEqual([
    ["yasu_build:outline", point, expect.anything()],
    ["yasu_build:outline", point, expect.anything()],
    ["yasu_build:outline", point, expect.anything()],
    ["minecraft:blue_flame_particle", point, undefined],
    ["minecraft:basic_flame_particle", point, undefined],
    [
      "yasu_build:outline",
      point,
      expect.objectContaining({
        colors: { "variable.color": { red: 1, green: 0.9, blue: 0.1 } },
      }),
    ],
  ]);
});

it("converts each dimension's exclusive height maximum to the highest block Y", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: -128, max: 128 }),
      fc.integer({ min: 1, max: 1024 }),
      (min, span) => {
        const blocks = new BedrockBlockWorld({ isProtected: () => false });
        world.getDimension.mockImplementation((id: string) => ({
          heightRange:
            id === "minecraft:overworld"
              ? { min: -64, max: 320 }
              : { min, max: min + span },
        }));
        expect(blocks.heightRange(asDimensionId("minecraft:nether"))).toEqual({
          minY: min,
          maxY: min + span - 1,
        });
        expect(world.getDimension).toHaveBeenLastCalledWith("minecraft:nether");
        expect(blocks.heightRange(dimension)).toEqual({ minY: -64, maxY: 319 });
        expect(world.getDimension).toHaveBeenLastCalledWith(dimension);
      },
    ),
  );
});

it.each([true, false])(
  "reports the dimension ceiling for a readable column (air=%s)",
  (isAir) => {
    const blocks = new BedrockBlockWorld({ isProtected: () => false });
    engine.getBlock.mockReturnValue({ isAir });
    expect(blocks.columnTop(dimension, -17, 4)).toEqual({
      kind: "top",
      y: 319,
    });
    expect(world.getDimension).toHaveBeenCalledWith(dimension);
    expect(engine.getBlock).toHaveBeenCalledExactlyOnceWith({
      x: -17,
      y: 319,
      z: 4,
    });
  },
);

it("reports an unreadable column when the ceiling is missing or the engine throws", () => {
  const blocks = new BedrockBlockWorld({ isProtected: () => false });
  const read = () => blocks.columnTop(dimension, 1, 2);
  engine.getBlock.mockReturnValue(undefined);
  expect(read()).toEqual({ kind: "unreadable" });
  const fail = () => {
    throw new Error("unavailable");
  };
  engine.getBlock.mockImplementationOnce(fail);
  expect(read()).toEqual({ kind: "unreadable" });
  world.getDimension.mockImplementationOnce(fail);
  expect(read()).toEqual({ kind: "unreadable" });
});

it.each([
  ["erase", 0, 0, dimension, true],
  ["erase", 1, 0, dimension, true],
  ["erase", 2, 0, dimension, false],
  ["erase", 0, 2, dimension, false],
  ["erase", 0, 0, "minecraft:nether", false],
  ["setState", 0, 0, dimension, false],
  ["failed erase", 0, 0, dimension, false],
] as const)(
  "checks drops after %s at tick +%i, distance %i in %s",
  (action, delay, distance, id, removed) => {
    const blocks = new BedrockBlockWorld({ isProtected: () => false });
    const at = cellOf({ x: 1, y: 2, z: 3 });
    fakeBedrock.tick = 10;
    engine.getBlock.mockReturnValue({
      setPermutation: () => {
        if (action === "failed erase") throw new Error("rejected");
      },
    });
    if (action === "setState")
      expect(blocks.setState(dimension, at, AIR)).toBe(true);
    else expect(blocks.erase(dimension, at)).toBe(action === "erase");
    fakeBedrock.tick += delay;
    const item = {
      isValid: true,
      typeId: "minecraft:item",
      dimension: { id },
      location: { x: 1.5 + distance, y: 2.5, z: 3.5 },
      remove: vi.fn(),
    };
    expect(blocks.sweepDrop(item as never)).toBe(removed);
    expect(item.remove).toHaveBeenCalledTimes(Number(removed));
  },
);
