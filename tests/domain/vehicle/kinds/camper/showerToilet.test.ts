import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { Vec3 } from "../../../../../src/domain/shared/vec";
import type { TickContext } from "../../../../../src/domain/vehicle/drive";
import { CamperDrive } from "../../../../../src/domain/vehicle/kinds/camper/drive";
import { parkPose } from "../../../../../src/domain/vehicle/kinds/camper/parkPose";
import { roomCells } from "../../../../../src/domain/vehicle/kinds/camper/roomCells";
import { AIR } from "../../../../../src/domain/vehicle/kinds/camper/roomGeometry";
import { CAMPER_SPEC } from "../../../../../src/domain/vehicle/kinds/camper/spec";
import { DOCK } from "../../../../../src/domain/vehicle/motion/dock";
import { camperRoom } from "../../../../support/camperRoom";
import { defined } from "../../../../support/defined";

const SWING = CAMPER_SPEC.doorSwingTicks;

function parked(yaw: number) {
  const ctx: TickContext = {
    tick: 0,
    location: { x: 10.2, y: 64.005, z: -8.7 },
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    deckSeatInputs: [],
    solidAt: () => false,
    waterAt: () => false,
    blockTypes: (cells) => cells.map(() => AIR),
  };
  const drive = new CamperDrive(yaw, {});
  const pose = parkPose(ctx.location, drive.yaw);
  const step = () => drive.step(undefined, { ...ctx, tick: ctx.tick++ });
  for (let i = 0; i <= DOCK.ticks; i++) step();
  const column = defined(
    roomCells(pose, false).find((c) => c.block.type === "showerToilet"),
    "shower-toilet cell",
  );
  const feetAt = (dx: number, dz: number): Vec3 => ({
    x: column.x + 0.5 + dx,
    y: pose.y + 1,
    z: column.z + 0.5 + dz,
  });
  const inside = (feet: Vec3) =>
    Math.floor(feet.x) === column.x && Math.floor(feet.z) === column.z;
  return { ctx, drive, step, feetAt, inside };
}

const press = fc.record({
  gap: fc.integer({ min: 0, max: 2 * SWING }),
  dx: fc.double({ min: -2, max: 2, noNaN: true }),
  dz: fc.double({ min: -2, max: 2, noNaN: true }),
});

it("closes an open shower door from either side, opens a shut one from outside, runs the shower from inside only behind a shut door, and ignores a tap's echo within a swing (ADR 0098, 0105, 0118)", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 3 }),
      fc.array(press, { minLength: 1, maxLength: 12 }),
      (quarter, presses) => {
        const f = parked(quarter * 90);
        let open = false;
        let running = false;
        let showerUntil = 0;
        let lastToggle = Number.NEGATIVE_INFINITY;
        const step = () => {
          const tick = f.ctx.tick;
          const out = f.step();
          for (const command of out.commands)
            if (command.type === "setProperty" && command.name === "shower")
              running = command.value === true;
          expect(running).toBe(tick < showerUntil);
          return out;
        };
        for (const { gap, dx, dz } of presses) {
          for (let i = 0; i < gap; i++) step();
          const tick = f.ctx.tick;
          const feet = f.feetAt(dx, dz);
          const within = tick - lastToggle < SWING;
          const toDoor = open || within || !f.inside(feet);
          const used = camperRoom(f.drive).fixtures.pressShowerToilet(
            feet,
            tick,
          );
          if (toDoor) {
            expect(used).toBe(!within);
            if (!within) {
              open = !open;
              lastToggle = tick;
            }
          } else {
            showerUntil = tick + CAMPER_SPEC.showerTicks;
            expect(used).toBe(true);
          }
          const cells = step().dock?.cells ?? [];
          expect(
            cells.filter((c) => c.block.type === "showerDoor"),
          ).toHaveLength(open ? 3 : 0);
        }
      },
    ),
    {
      examples: [
        // Opened from outside, then closed by a tap from inside: the door shuts and the
        // echo of that tap does not start the shower.
        [
          0,
          [
            { gap: 0, dx: -1, dz: 0 },
            { gap: SWING, dx: 0, dz: 0 },
            { gap: 3, dx: 0, dz: 0 },
          ],
        ],
      ],
    },
  );
});

it("ignores a press on the shower-toilet until parked", () => {
  const drive = new CamperDrive(0, {});
  expect(
    camperRoom(drive).fixtures.pressShowerToilet({ x: 0, y: 0, z: 0 }, 0),
  ).toBe(false);
});
