import { type Entity, EntityDamageCause } from "@minecraft/server";
import { SPEC } from "../../domain/vehicle/spec";
import type { Arena } from "../arena";
import type { Outcome } from "../outcome";
import { summonCow } from "./shared";

export async function riderResistanceLevel(a: Arena): Promise<Outcome> {
  const cow = summonCow(a, 20.5, 20.5);
  if (!cow) return { pass: false, detail: "cow not found" };

  let husk: Entity | undefined;
  try {
    const at = a.at(22.5, a.gy, 20.5);
    a.dim.runCommand(`summon minecraft:husk ${a.xyz(22.5, a.gy, 20.5)}`);
    husk = a.dim.getEntities({
      type: "minecraft:husk",
      location: at,
      maxDistance: 1,
    })[0];
    if (!husk) return { pass: false, detail: "husk not found" };

    cow.addEffect("resistance", SPEC.damageResistanceTicks, {
      amplifier: 4,
      showParticles: false,
    });
    const amplifier = cow.getEffect("resistance")?.amplifier;
    const before = cow.getComponent("minecraft:health")?.currentValue;
    cow.applyDamage(6, {
      cause: EntityDamageCause.entityAttack,
      damagingEntity: husk,
    });
    const after = cow.getComponent("minecraft:health")?.currentValue;
    return {
      pass: amplifier === 4 && before !== undefined && after === before,
      detail: `amplifier=${amplifier} health=${before}->${after}`,
    };
  } finally {
    if (husk?.isValid) husk.remove();
    if (cow.isValid) cow.remove();
  }
}
