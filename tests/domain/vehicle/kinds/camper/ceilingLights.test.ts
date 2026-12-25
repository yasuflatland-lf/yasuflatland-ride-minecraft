// The parked camper's ceiling lights: where they shine and who switches them (ADR 0115).
import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { cellKey } from "../../../../../src/domain/shared/cells";
import type { Vec3 } from "../../../../../src/domain/shared/vec";
import type { DockCell } from "../../../../../src/domain/vehicle/dock/floor";
import type {
  DriveStep,
  EngineCommand,
  TickContext,
} from "../../../../../src/domain/vehicle/drive";
import type { RawInput } from "../../../../../src/domain/vehicle/driveInput";
import { slotCells } from "../../../../../src/domain/vehicle/kinds/camper/decorCells";
import { CamperDrive } from "../../../../../src/domain/vehicle/kinds/camper/drive";
import { SWITCH_CLICK } from "../../../../../src/domain/vehicle/kinds/camper/entity";
import {
  CEILING_LIGHTS,
  STORAGE_DOORS,
} from "../../../../../src/domain/vehicle/kinds/camper/furniture";
import { parkPose } from "../../../../../src/domain/vehicle/kinds/camper/parkPose";
import {
  ceilingLightCells,
  deckSeats,
  exitCells,
  insideRoom,
  roomCells,
} from "../../../../../src/domain/vehicle/kinds/camper/roomCells";
import { AIR } from "../../../../../src/domain/vehicle/kinds/camper/roomGeometry";
import { CAMPER_SAVED } from "../../../../../src/domain/vehicle/kinds/camper/saved";
import {
  cargoCells,
  compartmentCells,
  storagePlateChecks,
} from "../../../../../src/domain/vehicle/kinds/camper/storagePlates";
import { DOCK } from "../../../../../src/domain/vehicle/motion/dock";
import { SPEC } from "../../../../../src/domain/vehicle/spec";
import { camperRoom } from "../../../../support/camperRoom";
import { FORWARD } from "../../../../support/driveInputs";

const pose = fc
  .record({
    x: fc.integer({ min: -1000, max: 1000 }),
    y: fc.integer({ min: -60, max: 300 }),
    z: fc.integer({ min: -1000, max: 1000 }),
    yaw: fc.constantFrom(0, 90, 180, -90),
  })
  .map((p) => ({ ...p, x: p.x + 0.5, z: p.z + 0.5 }));
const middle = (c: Vec3, rise = 0): Vec3 => ({
  x: c.x + 0.5,
  y: c.y + rise,
  z: c.z + 0.5,
});

describe("ceiling light cells (ADR 0115)", () => {
  it("lights open room cells one under the ceiling layer, never a cell the room, a slot, or a compartment lays; the front one is the fridge top door's plate cell, which the open plate lights instead (ADR 0115, 0123)", async () => {
    await fc.assert(
      fc.property(pose, (p) => {
        const lights = ceilingLightCells(p);
        expect(lights).toHaveLength(CEILING_LIGHTS.length);
        const open = new Set(
          [
            ...cargoCells(p),
            ...storagePlateChecks(p, STORAGE_DOORS).map(({ cell }) => cell),
          ].map(cellKey),
        );
        const taken = new Set(
          [
            ...roomCells(p, true, new Set(["sink", "stove"])),
            ...compartmentCells(p, [], new Set()),
            ...slotCells(p),
          ].map(cellKey),
        );
        for (const cell of lights) {
          expect(cell.block).toEqual({ type: "light" });
          expect(cell.y).toBe(p.y + 2);
          expect(open.has(cellKey(cell))).toBe(true);
          expect(taken.has(cellKey(cell))).toBe(false);
        }
        expect(new Set(lights.map(cellKey)).size).toBe(lights.length);
      }),
    );
  });

  it("counts a player standing on the floor or seated as inside, and the exit or the roof as outside", async () => {
    await fc.assert(
      fc.property(pose, (p) => {
        for (const cell of ceilingLightCells(p))
          expect(insideRoom(p, middle(cell, -1))).toBe(true);
        for (const seat of deckSeats(p)) {
          expect(insideRoom(p, seat)).toBe(true);
          if (seat.stand) expect(insideRoom(p, seat.stand)).toBe(true);
        }
        const exit = exitCells(p)[0];
        if (exit) expect(insideRoom(p, middle(exit))).toBe(false);
        expect(insideRoom(p, { x: p.x, y: p.y + 4, z: p.z })).toBe(false);
      }),
    );
  });
});

function fixture(restored: Record<string, unknown> = {}) {
  const ctx: TickContext = {
    tick: 0,
    location: { x: 10.2, y: 64.005, z: -8.7 },
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    deckSeatInputs: [],
    solidAt: () => false,
    waterAt: () => false,
    blockTypes: vi.fn((cells: readonly Vec3[]) => cells.map(() => AIR)),
  };
  const drive = new CamperDrive(90, restored);
  const p = parkPose(ctx.location, drive.yaw);
  const step = (raw?: RawInput): DriveStep =>
    drive.step(raw, { ...ctx, tick: ctx.tick++ });
  const park = () => {
    for (let i = 0; i <= DOCK.ticks; i++) step();
  };
  const inside = middle(ceilingLightCells(p)[0] ?? p, -1);
  return { drive, room: camperRoom(drive), pose: p, step, park, inside };
}

const lightCells = (cells: readonly DockCell[] | undefined) =>
  (cells ?? []).filter((c) => c.block.type === "light");
const lightValues = (commands: readonly EngineCommand[]) =>
  commands.flatMap((c) =>
    c.type === "setProperty" && c.name === "ceiling_lights" ? [c.value] : [],
  );
const clicks = (commands: readonly EngineCommand[]) =>
  commands.filter((c) => c.type === "playSound").length;

describe("CamperDrive ceiling lights (ADR 0115)", () => {
  it("switches only while parked, and only for a player inside the room", () => {
    const f = fixture();
    const roof = { ...f.inside, y: f.inside.y + 3 };
    expect(f.room.fixtures.ceilingLightsReachable(f.inside)).toBe(false);
    expect(f.room.fixtures.switchCeilingLights(f.inside, 0)).toBe(false);
    f.park();
    expect(f.room.fixtures.ceilingLightsReachable(roof)).toBe(false);
    expect(
      f.room.fixtures.switchCeilingLights(roof, SPEC.headlightSwitchCooldown),
    ).toBe(false);
    expect(f.room.fixtures.ceilingLightsReachable(f.inside)).toBe(true);
    expect(
      f.room.fixtures.switchCeilingLights(
        f.inside,
        2 * SPEC.headlightSwitchCooldown,
      ),
    ).toBe(true);
  });

  it("lays a light under each ceiling light, lights the panels, and clicks once per switch, until switched off", () => {
    const f = fixture();
    f.park();
    const dark = f.step();
    expect(lightCells(dark.dock?.cells)).toEqual([]);
    expect(lightValues(dark.commands)).toEqual([]);
    for (const [index, on] of [true, false, true].entries()) {
      f.room.fixtures.switchCeilingLights(
        f.inside,
        index * SPEC.headlightSwitchCooldown,
      );
      const out = f.step();
      expect(lightValues(out.commands)).toEqual([on]);
      expect(out.commands.filter((c) => c === SWITCH_CLICK)).toHaveLength(1);
      expect(lightCells(out.dock?.cells)).toEqual(
        on ? ceilingLightCells(f.pose) : [],
      );
      const after = f.step();
      expect(lightValues(after.commands)).toEqual([]);
      expect(clicks(after.commands)).toBe(0);
      expect(lightCells(after.dock?.cells)).toHaveLength(
        on ? CEILING_LIGHTS.length : 0,
      );
    }
  });

  it("turns the lights off on departure and parks dark the next time", () => {
    const f = fixture();
    f.park();
    f.room.fixtures.switchCeilingLights(f.inside, 0);
    f.step();
    const out = f.step(FORWARD);
    expect(out.depart).toBeDefined();
    expect(out.dock).toBeUndefined();
    expect(lightValues(out.commands)).toEqual([false]);
    expect(clicks(out.commands)).toBe(0);
    let parked = f.step();
    for (let i = 1; i < 40 && !parked.dock; i++) parked = f.step();
    expect(parked.dock?.hold).toEqual(f.pose);
    expect(parked.commands).toContainEqual({
      type: "setProperty",
      name: "docked",
      value: true,
    });
    expect(lightCells(f.step().dock?.cells)).toEqual([]);
  });

  it("restores lights that were on only while the camper was docked", () => {
    for (const docked of [true, false]) {
      const f = fixture({
        docked,
        ceiling_lights: true,
        [CAMPER_SAVED.laid]: true,
      });
      const out = f.step();
      expect(lightValues(out.commands)).toEqual([docked]);
      expect(lightCells(out.dock?.cells)).toHaveLength(
        docked ? CEILING_LIGHTS.length : 0,
      );
    }
  });
});
