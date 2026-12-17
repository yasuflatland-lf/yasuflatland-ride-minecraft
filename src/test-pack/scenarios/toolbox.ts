import { EquipmentSlot, GameMode, ItemStack, world } from "@minecraft/server";
import { type Arena, wait } from "../arena";
import { withCleanup } from "../cleanup";
import type { Outcome } from "../outcome";

const TOOLBOX = "yasu_ride:toolbox";
const SYNC_TICKS = 10;

export function toolboxCreativeSwitch(arena: Arena) {
  return checkToolbox(arena, "creative");
}

export function toolboxSpectatorKeeps(arena: Arena) {
  return checkToolbox(arena, "spectator");
}

async function checkToolbox(
  { dim, gy, at }: Arena,
  scenario: "creative" | "spectator",
): Promise<Outcome> {
  const player = world.getAllPlayers()[0];
  if (!player?.isValid)
    return { pass: false, detail: "A connected player is required" };
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const gear = player.getComponent("minecraft:equippable");
  if (!inventory || !gear)
    return { pass: false, detail: "Player inventory or equipment unavailable" };

  const size = inventory.size;
  const read = (slot: number) =>
    slot < size
      ? inventory.getItem(slot)
      : gear.getEquipment(EquipmentSlot.Offhand);
  const items = () => Array.from({ length: size + 1 }, (_, i) => read(i));
  const original = items();
  const available = original
    .slice(0, size)
    .filter((item) => !item || item.typeId === TOOLBOX).length;
  if (available < 3)
    return {
      pass: false,
      detail: `Need 3 empty inventory slots (toolbox slots count), found ${available}`,
    };

  const signature = (item?: ItemStack) =>
    item && JSON.stringify([item.typeId, item.amount, item.nameTag]);
  const write = (slot: number, item?: ItemStack) => {
    if (slot < size) {
      inventory.setItem(slot, item);
      return;
    }
    if (signature(read(slot)) === signature(item)) return;
    gear.setEquipment(EquipmentSlot.Offhand, item);
    if (signature(read(slot)) !== signature(item))
      throw new Error(`Offhand rejected ${item?.typeId ?? "empty slot"}`);
  };
  const add = (item: ItemStack) => {
    for (let slot = 0; slot < size; slot++) {
      if (read(slot)) continue;
      write(slot, item);
      return slot;
    }
    throw new Error(`No empty inventory slot for ${item.typeId}`);
  };
  const removeToolboxes = () => {
    for (const [slot, item] of items().entries())
      if (item?.typeId === TOOLBOX) write(slot);
  };
  const mode = player.getGameMode();
  const selected = player.selectedSlotIndex;
  const { dimension, location } = player;
  const rotation = player.getRotation();

  const ground = at(115.5, gy, 85.5);
  const drops = () =>
    dim
      .getEntities({
        type: "minecraft:item",
        location: ground,
        maxDistance: 6,
      })
      .filter(
        (e) => e.getComponent("minecraft:item")?.itemStack.typeId === TOOLBOX,
      );
  const existing = new Set(drops().map((e) => e.id));
  const newDrops = () => drops().filter((drop) => !existing.has(drop.id));
  const switchTo = async (
    step: string,
    target: GameMode,
    allowSame = false,
  ) => {
    // A flying player can fall immediately when leaving Creative or Spectator.
    if (!player.tryTeleport(ground, { dimension: dim, checkForBlocks: true }))
      throw new Error(
        `${step}: teleport to arena floor failed at ${JSON.stringify(player.location)}`,
      );
    if (player.getGameMode() !== target) player.setGameMode(target);
    else if (!allowSame)
      throw new Error(`${step}: already in ${target}, no transition`);
    // The product schedules sync after the mode event, including during cleanup.
    await wait(SYNC_TICKS);
    const observed = player.getGameMode();
    if (observed !== target)
      throw new Error(`${step}: expected ${target}, got ${observed}`);
  };

  const snapshot = (omitToolboxes = false) =>
    items().map((item) =>
      omitToolboxes && item?.typeId === TOOLBOX ? undefined : signature(item),
    );
  const compare = (
    step: string,
    expected: ReturnType<typeof snapshot>,
    omitToolboxes = false,
  ) => {
    const actual = snapshot(omitToolboxes);
    for (const [i, value] of expected.entries()) {
      if (actual[i] !== value)
        throw new Error(
          `${step}: ${i === size ? "offhand" : `slot ${i}`} expected ${value ?? "empty"}, got ${actual[i] ?? "empty"}`,
        );
    }
  };
  const spectator = async (step: string) => {
    const before = snapshot();
    await switchTo(step, GameMode.Spectator);
    compare(step, before);
  };

  const stone = new ItemStack("minecraft:stone", 13);
  stone.nameTag = "Toolbox sentinel";
  let sentinelSlot: number | undefined;
  return withCleanup(
    async () => {
      removeToolboxes();
      sentinelSlot = add(stone);
      const sentinels = snapshot(true);
      const check = (step: string, expected: number) => {
        const count = items().reduce(
          (n, item) => (item?.typeId === TOOLBOX ? n + item.amount : n),
          0,
        );
        if (count !== expected)
          throw new Error(
            `${step}: expected ${expected} toolboxes, got ${count}`,
          );
        compare(step, sentinels, true);
      };

      await switchTo("setup", GameMode.Creative, true);
      check("Creative setup", 0);
      await switchTo("initial grant", GameMode.Survival);
      check("initial Survival", 1);
      add(new ItemStack(TOOLBOX));
      check("added spare", 2);
      if (scenario === "spectator") {
        await spectator("Spectator with two");
        await switchTo("Survival with two", GameMode.Survival);
        check("Survival with two", 2);
      }
      await switchTo("remove both", GameMode.Creative);
      check("Creative", 0);
      await switchTo("return to Survival", GameMode.Survival);
      check("return to Survival", 1);

      if (scenario === "creative") {
        await wait(SYNC_TICKS);
        check("delayed Survival", 1);
        const count = newDrops().length;
        if (count)
          throw new Error(`delayed Survival: found ${count} toolbox drops`);
      } else {
        removeToolboxes();
        await wait(SYNC_TICKS);
        check("Survival after deletion", 0);
        await spectator("Spectator without toolbox");
        await switchTo("final grant", GameMode.Survival);
        check("final Survival", 1);
      }
      return { pass: true, detail: `${scenario} inventory checks passed` };
    },
    async () => {
      const failures: string[] = [];
      const restore = async (
        step: string,
        action: () => void | Promise<void>,
      ) => {
        try {
          await action();
        } catch (error) {
          const message = `Toolbox restore ${step}: ${error}`;
          console.warn(message);
          failures.push(message);
        }
      };
      try {
        player.tryTeleport(ground, { dimension: dim, checkForBlocks: true });
      } catch {
        // A blocked floor must not prevent mode or inventory restoration.
      }
      await restore("mode", () => player.setGameMode(mode));
      await restore("sync", async () => {
        await wait(SYNC_TICKS);
        const observed = player.getGameMode();
        if (observed !== mode)
          throw new Error(`Expected ${mode}, got ${observed}`);
      });
      for (const [slot, before] of original.entries()) {
        await restore(`slot ${slot}`, () => {
          const current = read(slot);
          const sentinel =
            slot === sentinelSlot && signature(current) === signature(stone);
          if (
            !sentinel &&
            current?.typeId !== TOOLBOX &&
            before?.typeId !== TOOLBOX
          )
            return;
          if (current && current.typeId !== TOOLBOX && !sentinel)
            throw new Error(`Refusing to overwrite ${current.typeId}`);
          write(slot, before);
        });
      }
      await restore("selection", () => {
        player.selectedSlotIndex = selected;
      });
      await restore("drops", async () => {
        for (const drop of newDrops())
          await restore(`drop ${drop.id}`, () => drop.remove());
      });
      await restore("position", () =>
        player.teleport(location, { dimension, rotation }),
      );
      if (failures.length) throw new Error(failures.join("; "));
    },
  );
}
