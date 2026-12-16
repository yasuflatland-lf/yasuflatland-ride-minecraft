import { type Entity, EntityDamageCause } from "@minecraft/server";
import { SPEC } from "../../domain/vehicle/spec";
import type { Arena } from "../arena";
import type { Outcome } from "../outcome";
import { summonCow } from "./shared";

export async function riderResistanceLevel(a: Arena): Promise<Outcome> {
  const cow = summonCow(a, 20.5, 20.5);
  if (!cow) return { pass: false, detail: "cow not found" };

  let control: Entity | undefined;
  let husk: Entity | undefined;
  try {
    control = summonCow(a, 20.5, 24.5);
    if (!control) return { pass: false, detail: "control cow not found" };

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
    const controlBefore =
      control.getComponent("minecraft:health")?.currentValue;
    const attack = {
      cause: EntityDamageCause.entityAttack,
      damagingEntity: husk,
    };
    cow.applyDamage(6, attack);
    control.applyDamage(6, attack);
    const controlAfter = control.getComponent("minecraft:health")?.currentValue;
    const after = cow.getComponent("minecraft:health")?.currentValue;
    return {
      pass:
        amplifier === 4 &&
        before !== undefined &&
        after === before &&
        controlBefore !== undefined &&
        controlAfter !== undefined &&
        controlAfter < controlBefore,
      detail: `amplifier=${amplifier} protected=${before}->${after} control=${controlBefore}->${controlAfter}`,
    };
  } finally {
    if (husk?.isValid) husk.remove();
    if (control?.isValid) control.remove();
    if (cow.isValid) cow.remove();
  }
}
