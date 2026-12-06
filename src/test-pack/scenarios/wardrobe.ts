import {
  EnchantmentTypes,
  type Entity,
  EntityDamageCause,
  EquipmentSlot,
  GameMode,
  ItemStack,
  world,
} from "@minecraft/server";
import { type Arena, wait } from "../arena";
import { withCleanup } from "../cleanup";
import type { Outcome } from "../outcome";

const WIG = "yasu_ride:long_hair_wig";
const SHIRT = "yasu_ride:t_shirt";
const DAMAGE_PER_HIT = 2;
const DAMAGE_ATTEMPTS = 3;
const HIT_COOLDOWN_TICKS = 11;
const LAVA_EXPOSURE_TICKS = 60;

export async function wardrobeDurability(): Promise<Outcome> {
  const player = world.getAllPlayers()[0];
  if (!player?.isValid)
    return { pass: false, detail: "A connected player is required" };
  if (player.getGameMode() !== GameMode.Survival)
    return { pass: false, detail: "Survival mode is required" };

  const equipment = player.getComponent("minecraft:equippable");
  const health = player.getComponent("minecraft:health");
  if (!equipment || !health)
    return { pass: false, detail: "Player equipment or health unavailable" };
  const originalHealth = health.currentValue;
  if (originalHealth <= DAMAGE_PER_HIT * DAMAGE_ATTEMPTS)
    return { pass: false, detail: "Player health too low for damage test" };

  const pieces = [
    {
      slot: EquipmentSlot.Head,
      item: WIG,
      max: 407,
      initialDamage: 0,
      worn: false,
    },
    {
      slot: EquipmentSlot.Chest,
      item: SHIRT,
      max: 592,
      initialDamage: 0,
      worn: false,
    },
  ];
  const otherSlots = [EquipmentSlot.Legs, EquipmentSlot.Feet];
  const originalArmor = [...pieces.map(({ slot }) => slot), ...otherSlots].map(
    (slot) => ({ slot, item: equipment.getEquipment(slot) }),
  );
  const readDurability = (piece: (typeof pieces)[number]) => {
    const equipped = equipment.getEquipment(piece.slot);
    if (equipped?.typeId !== piece.item) return;
    const durability = equipped.getComponent("minecraft:durability");
    if (durability)
      return { max: durability.maxDurability, damage: durability.damage };
  };
  const restoreArmor = () => {
    const failed = originalArmor.filter(
      ({ slot, item }) => !equipment.setEquipment(slot, item),
    );
    if (failed.length > 0)
      throw new Error(
        `Could not restore ${failed.map(({ slot }) => slot).join(", ")}`,
      );
  };

  try {
    // Keep contact damage from wearing the player's own leggings and boots.
    for (const slot of otherSlots) {
      if (equipment.getEquipment(slot) && !equipment.setEquipment(slot))
        return { pass: false, detail: `Could not clear ${slot}` };
    }
    for (const piece of pieces) {
      const { slot, item, max } = piece;
      if (!equipment.setEquipment(slot, new ItemStack(item)))
        return { pass: false, detail: `Could not equip ${item}` };
      const durability = readDurability(piece);
      if (durability?.max !== max)
        return {
          pass: false,
          detail: `${item} max durability ${durability?.max ?? "missing"}, expected ${max}`,
        };
      piece.initialDamage = durability.damage;
    }

    let applied = 0;
    for (let attempt = 0; attempt < DAMAGE_ATTEMPTS; attempt++) {
      if (attempt > 0) await wait(HIT_COOLDOWN_TICKS);
      if (health.currentValue <= DAMAGE_PER_HIT)
        return { pass: false, detail: "Player health too low for another hit" };
      if (
        !player.applyDamage(DAMAGE_PER_HIT, {
          cause: EntityDamageCause.contact,
        })
      )
        continue;
      applied++;
      await wait(1);
      for (const piece of pieces) {
        const { damage } = readDurability(piece) ?? {};
        if (damage !== undefined && damage > piece.initialDamage)
          piece.worn = true;
      }
      if (pieces.every((piece) => piece.worn))
        return {
          pass: true,
          detail: `Both pieces wore after ${applied} contact hits`,
        };
    }
    const unworn = pieces
      .filter((piece) => !piece.worn)
      .map((piece) => piece.item);
    return {
      pass: false,
      detail: `No wear observed on ${unworn.join(", ")} (${applied} contact hits applied)`,
    };
  } finally {
    try {
      restoreArmor();
    } finally {
      if (health.currentValue !== originalHealth)
        health.setCurrentValue(originalHealth);
    }
  }
}

export function wardrobeLava(a: Arena): Promise<Outcome> {
  const { dim, gy } = a;
  const chamber = a.box(4, gy, 4, 6, gy + 2, 6);
  const spawned: Entity[] = [];

  return withCleanup(
    async () => {
      // The walls contain the lava and the roof keeps floating drops inside.
      dim.runCommand(`fill ${chamber} stone`);
      dim.runCommand(`setblock ${a.xyz(5, gy + 1, 5)} air`);
      dim.runCommand(`setblock ${a.xyz(5, gy, 5)} lava`);
      const drop = (item: string) => {
        const entity = dim.spawnItem(
          new ItemStack(item),
          a.at(5.5, gy + 0.1, 5.5),
        );
        spawned.push(entity);
        return entity;
      };
      const wig = drop(WIG);
      const shirt = drop(SHIRT);
      const stick = drop("minecraft:stick");
      await wait(LAVA_EXPOSURE_TICKS);
      const wigSurvived = wig.isValid;
      const shirtSurvived = shirt.isValid;
      const stickBurned = !stick.isValid;
      return {
        pass: wigSurvived && shirtSurvived && stickBurned,
        detail: `wig survived=${wigSurvived}, shirt survived=${shirtSurvived}, stick burned=${stickBurned}`,
      };
    },
    () => {
      try {
        for (const entity of spawned) {
          if (entity.isValid) entity.remove();
        }
      } finally {
        dim.runCommand(`fill ${chamber} air`);
      }
    },
  );
}

export async function wardrobeEnchantable(): Promise<Outcome> {
  const armor = ["protection", "unbreaking", "mending", "thorns"];
  const headOnly = ["respiration", "aqua_affinity"];
  const rejected = ["sharpness", "feather_falling"];
  for (const { item, accepts, rejects } of [
    { item: WIG, accepts: [...armor, ...headOnly], rejects: rejected },
    { item: SHIRT, accepts: armor, rejects: [...rejected, ...headOnly] },
  ]) {
    const stack = new ItemStack(item);
    const enchantable = stack.getComponent("minecraft:enchantable");
    if (!enchantable)
      return { pass: false, detail: `${item} has no enchantable component` };
    for (const name of [...accepts, ...rejects]) {
      const type = EnchantmentTypes.get(`minecraft:${name}`);
      if (!type)
        return { pass: false, detail: `Enchantment ${name} unavailable` };
      const allowed = enchantable.canAddEnchantment({ type, level: 1 });
      if (allowed !== accepts.includes(name))
        return {
          pass: false,
          detail: `${item} ${allowed ? "accepts" : "rejects"} ${name}`,
        };
    }
  }
  return {
    pass: true,
    detail: "Wig and T-shirt enchantments match their armor slots",
  };
}
