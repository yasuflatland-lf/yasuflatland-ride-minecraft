import { GameMode, Player } from "@minecraft/server";
import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { PAINTS, type Paint } from "../../../src/domain/shared/paint";
import { dyeOf } from "../../../src/infrastructure/shared/dyes";
import { subscribeGearHits } from "../../../src/infrastructure/shared/gearHits";

const game = vi.hoisted(() => ({
  tick: 0,
  queue: [] as (() => void)[],
  handlers: new Map<string, (event: unknown) => void>(),
}));

vi.mock("@minecraft/server", () => {
  const signal = (path: string) => ({
    subscribe(handler: (event: unknown) => void) {
      game.handlers.set(path, handler);
    },
  });
  return {
    Player: class {},
    GameMode: { Creative: "Creative", Survival: "Survival" },
    system: {
      get currentTick() {
        return game.tick;
      },
      run: (f: () => void) => game.queue.push(f),
    },
    world: {
      afterEvents: {
        entityHitEntity: signal("entity"),
        entityHitBlock: signal("block"),
      },
      beforeEvents: { playerBreakBlock: signal("break") },
    },
  };
});

const subscription = fc.record({
  dyes: fc.boolean(),
  blocks: fc.boolean(),
  defer: fc.boolean(),
});

const swing = fc.record({
  player: fc.constantFrom("p", "q", "mob"),
  path: fc.constantFrom("entity", "block", "break"),
  owned: fc.boolean(),
  held: fc.oneof(
    fc.constant(undefined),
    fc.constant("stick" as const),
    fc.constantFrom(...PAINTS),
  ),
  creative: fc.boolean(),
  leaves: fc.boolean(),
  gone: fc.boolean(),
  advance: fc.boolean(),
});

type Delivery = [
  kind: "hit" | "dye",
  player: string,
  tick: number,
  paint: Paint | undefined,
  when: "now" | "later",
];

const gear = "yasu_ride:tent";

it("routes every gear swing by the shared hit rule", async () => {
  await fc.assert(
    fc.property(
      subscription,
      fc.array(swing, { maxLength: 20 }),
      ({ dyes, blocks, defer }, swings) => {
        game.tick = 1;
        game.handlers.clear();
        game.queue.length = 0;
        const actual: Delivery[] = [];
        const expected: Delivery[] = [];
        const missing = new Set<number>();
        const slots = new Set<string>();
        let when: "now" | "later" = "now";

        function flush() {
          game.tick++;
          when = "later";
          for (const run of game.queue.splice(0)) run();
          when = "now";
        }

        subscribeGearHits({
          defer,
          idOf: (entity) => (entity.typeId === gear ? entity.id : undefined),
          ownerOfBlock: blocks
            ? (_dimension, cell, typeId) =>
                typeId === gear && !missing.has(cell.x) ? "tent" : undefined
            : undefined,
          onHit: ({ player, tick }) =>
            actual.push(["hit", player, tick, undefined, when]),
          onDye: dyes
            ? ({ player, tick, paint }) =>
                actual.push(["dye", player, tick, paint, when])
            : undefined,
        });

        for (const [
          x,
          { player, path, owned, held, creative, leaves, gone, advance },
        ] of swings.entries()) {
          if (player === "mob" && path === "break") continue;
          const paint = held === "stick" ? undefined : held;
          let item =
            held === undefined
              ? undefined
              : { typeId: held === "stick" ? "minecraft:stick" : dyeOf(held) };
          const attacker = {
            id: player,
            isValid: true,
            selectedSlotIndex: 0,
            getGameMode: () =>
              creative ? GameMode.Creative : GameMode.Survival,
            getComponent: (name: string) =>
              name === "minecraft:inventory"
                ? { container: { getItem: () => item } }
                : undefined,
          };
          if (player !== "mob")
            Object.setPrototypeOf(attacker, Player.prototype);
          const typeId = owned ? gear : "minecraft:stone";
          const block = {
            typeId,
            dimension: { id: "overworld" },
            location: { x, y: 2, z: 3 },
          };
          const hitEntity = { id: "tent", typeId, isValid: true };
          const send = game.handlers.get(path);
          if (path === "entity")
            send?.({
              damagingEntity: attacker,
              hitEntity,
            });
          else if (path === "block")
            send?.({ damagingEntity: attacker, hitBlock: block });
          else send?.({ player: attacker, block });
          hitEntity.isValid = !gone;
          if (gone) missing.add(x);
          block.typeId = "minecraft:air";
          attacker.isValid = !leaves;
          item = undefined;

          const kind = paint === undefined ? "hit" : "dye";
          const slot = `${game.tick}:${player}:${kind}`;
          if (
            owned &&
            player !== "mob" &&
            (path === "entity" || blocks) &&
            (path !== "break" || creative) &&
            (kind === "hit" || dyes) &&
            !slots.has(slot)
          ) {
            slots.add(slot);
            const later = defer || path === "break";
            if (!later || (!leaves && !gone))
              expected.push([
                kind,
                player,
                game.tick,
                paint,
                later ? "later" : "now",
              ]);
          }
          if (advance) flush();
        }
        flush();
        expect(actual.sort()).toEqual(expected.sort());
      },
    ),
    { numRuns: 5000 },
  );
});
