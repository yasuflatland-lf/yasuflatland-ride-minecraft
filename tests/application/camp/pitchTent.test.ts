import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PitchTent } from "../../../src/application/camp/pitchTent";
import {
  type PitchRefusal,
  type TentPose,
  tentClearCells,
  tentPose,
} from "../../../src/domain/camp/tent";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { FakeTentWorld, fineSurvey } from "./fakeTentWorld";

const DIM = asDimensionId("overworld");
const PLAYER = asPlayerId("p");
const CLICKED = cellOf({ x: 10, y: 63, z: -4 });
const cmd = {
  playerId: PLAYER,
  dimensionId: DIM,
  clicked: CLICKED,
  yaw: 30,
  slot: 2,
};
const POSE = tentPose(CLICKED, 30);

const REFUSALS: [
  PitchRefusal,
  (pose: TentPose) => ReturnType<typeof fineSurvey>,
][] = [
  ["limit", (p) => ({ ...fineSurvey(p), tents: 4 })],
  ["vehicle", (p) => ({ ...fineSurvey(p), vehicleSpace: true })],
  ["crowded", (p) => ({ ...fineSurvey(p), occupants: 1 })],
  ["blocked", (p) => ({ ...fineSurvey(p), campSpace: true })],
  [
    "blocked",
    (p) => ({
      ...fineSurvey(p),
      clear: fineSurvey(p).clear.map((t, i) =>
        i === 5 ? "minecraft:stone" : t,
      ),
    }),
  ],
  [
    "ground",
    (p) => ({
      ...fineSurvey(p),
      ground: fineSurvey(p).ground.map((g, i) => (i === 5 ? undefined : g)),
    }),
  ],
];

describe("PitchTent (ADR 0131)", () => {
  it("takes the item outside Creative, clears the decorations top first, then pitches once", () => {
    const world = new FakeTentWorld();
    const cells = tentClearCells(POSE);
    world.surveyOf = (p) => ({
      ...fineSurvey(p),
      clear: fineSurvey(p).clear.map((t, i) =>
        i === 0 || i === 3 ? "minecraft:short_grass" : t,
      ),
    });
    expect(new PitchTent(world).execute(cmd)).toBe(true);
    expect(world.calls).toEqual([
      ["consumeItem", PLAYER, 2],
      ["clearDecorations", [cells[3], cells[0]]],
      ["pitch", POSE],
    ]);
  });

  it("pitches in Creative without consuming the tent item", () => {
    const world = new FakeTentWorld();
    world.creative = true;
    expect(new PitchTent(world).execute(cmd)).toBe(true);
    expect(world.calls).toContainEqual(["pitch", POSE]);
    expect(world.names()).not.toContain("consumeItem");
  });

  it("rests the tent under a snow layer or a tuft of grass that took the click", () => {
    for (const decoration of [
      "minecraft:snow_layer",
      "minecraft:short_grass",
    ]) {
      const world = new FakeTentWorld();
      world.types.set("10,63,-4", decoration);
      expect(new PitchTent(world).execute(cmd)).toBe(true);
      expect(world.calls.at(-1)).toEqual([
        "pitch",
        tentPose(cellOf({ ...CLICKED, y: 62 }), 30),
      ]);
    }
  });

  it("keeps the item, pitches nothing, and shows the reason of each refusal", () => {
    for (const [reason, survey] of REFUSALS) {
      const world = new FakeTentWorld();
      world.surveyOf = survey;
      expect(new PitchTent(world).execute(cmd)).toBe(false);
      expect(world.calls).toEqual([["showPitchRefusal", PLAYER, reason]]);
    }
  });

  it("does nothing, silently, when the slot lost the item", () => {
    const world = new FakeTentWorld();
    world.consumeResult = false;
    expect(new PitchTent(world).execute(cmd)).toBe(false);
    expect(world.names()).toEqual(["consumeItem"]);
  });

  it("gives the item back when the spawn fails", () => {
    const world = new FakeTentWorld();
    world.pitchResult = undefined;
    expect(new PitchTent(world).execute(cmd)).toBe(false);
    expect(world.names()).toEqual([
      "consumeItem",
      "clearDecorations",
      "pitch",
      "refund",
    ]);
  });

  it("does not show a refusal for the server test event", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...REFUSALS), ([, survey]) => {
        const world = new FakeTentWorld();
        world.surveyOf = survey;
        const { playerId: _, ...test } = cmd;
        expect(new PitchTent(world).execute(test)).toBe(false);
        expect(world.calls).toEqual([]);
      }),
    );
  });

  it("leaves a press on our own blocks to the block", () => {
    const world = new FakeTentWorld();
    world.ownBlocks.add("10,63,-4");
    const pitch = new PitchTent(world);
    expect(pitch.accepts(DIM, CLICKED)).toBe(false);
    expect(pitch.accepts(DIM, cellOf({ ...CLICKED, x: 11 }))).toBe(true);
  });
});
