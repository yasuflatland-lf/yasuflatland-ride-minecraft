import * as fc from "fast-check";
import { expect, it } from "vitest";
import { BOOST_CONTROL } from "../../../../../src/domain/vehicle/boost";
import { BulldozerDrive } from "../../../../../src/domain/vehicle/kinds/bulldozer/drive";
import { MOTION } from "../../../../../src/domain/vehicle/motion/constants";
import { type Body, engineStep } from "../../../../support/engineModel";

it("paves every centre-line row after landing with or without boost", async () => {
  await fc.assert(
    fc.property(
      fc.double({ min: MOTION.frictionMin, max: 1, noNaN: true }),
      fc.boolean(),
      (mu, boosted) => {
        const drive = new BulldozerDrive(0, {
          form: "hover",
          blade: 0,
          road_paver: true,
        });
        if (boosted)
          expect(drive.capability(BOOST_CONTROL)?.toggle()).toBe(true);
        const paved = new Set<string>();
        let body: Body = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 } };
        let tick = 0;
        function step(onGround: boolean) {
          const { impulse, pave } = drive.step(
            { moveX: 0, moveY: 1, jump: false },
            {
              tick: tick++,
              deckSeatInputs: [],
              location: { ...body.pos, y: onGround ? 0 : 10 },
              velocity: { ...body.vel, y: 0 },
              onGround,
              blockTypes: () => [],
              solidAt: ({ y }) => onGround && y < 0,
              waterAt: () => false,
              heldBlock: "minecraft:stone",
            },
          );
          for (const { x, z } of pave?.cells ?? []) paved.add(`${x},${z}`);
          body = engineStep(body, impulse, { mu }, onGround).body;
        }
        for (let i = 0; i < 200; i++) step(false);
        const first = Math.floor(body.pos.z + 4);
        for (let i = 0; i < 60; i++) step(true);
        const last = Math.floor(body.pos.z - 4);
        expect(last).toBeGreaterThanOrEqual(first);
        const missing = [];
        for (let z = first; z <= last; z++) {
          if (!paved.has(`0,${z}`)) missing.push(z);
        }
        expect(missing, `Missing rows out of ${last - first + 1}`).toEqual([]);
      },
    ),
    { examples: [[0.22, true]] },
  );
});
