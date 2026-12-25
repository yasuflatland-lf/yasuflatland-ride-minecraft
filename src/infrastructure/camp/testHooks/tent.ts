// Lets in-game tests pitch and hit a tent, which a test has no player to do (ADR 0010, 0131).
import { ScriptEventSource, system, world } from "@minecraft/server";
import type { FoldLegacyTents } from "../../../application/camp/foldLegacyTents";
import type { PitchTent } from "../../../application/camp/pitchTent";
import type { TakeDownTent } from "../../../application/camp/takeDownTent";
import { asTentId } from "../../../domain/camp/tent";
import { cellOf } from "../../../domain/shared/cells";
import { asDimensionId } from "../../../domain/shared/ids";
import { NAMESPACE } from "../../shared/identifiers";
import { TEST_PLACER } from "../../shared/testHooks/freePayment";
import { TENTS_PROPERTY, TENTS_REBUILDING_PROPERTY } from "../identifiers";
import type { DynamicPropertyTentRegistry } from "../persistence/tentRegistry";
import {
  TEST_TENT_FOLD_LEGACY_EVENT,
  TEST_TENT_HIT_EVENT,
  TEST_TENT_PITCH_EVENT,
  TEST_TENT_REGISTRY_DAMAGE_EVENT,
} from "./identifiers";

const OVERWORLD = asDimensionId("minecraft:overworld");

export function registerTestTent(
  pitchTent: PitchTent,
  takeDown: TakeDownTent,
  registry: DynamicPropertyTentRegistry,
  foldLegacy: FoldLegacyTents,
  adoptLoaded: () => void,
): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (ev.sourceType !== ScriptEventSource.Server) return;
      if (ev.id === TEST_TENT_PITCH_EVENT) {
        const parts = ev.message.trim().split(/\s+/).map(Number);
        const [x, y, z, yaw] = parts;
        if (
          parts.length !== 4 ||
          x === undefined ||
          y === undefined ||
          z === undefined ||
          yaw === undefined ||
          ![x, y, z].every(Number.isInteger) ||
          !Number.isFinite(yaw)
        ) {
          console.warn(
            `[${NAMESPACE}] ignored test tent pitch: "${ev.message}"`,
          );
          return;
        }
        pitchTent.execute({
          dimensionId: OVERWORLD,
          clicked: cellOf({ x, y, z }),
          yaw,
          playerId: TEST_PLACER,
          slot: 0,
        });
      } else if (ev.id === TEST_TENT_REGISTRY_DAMAGE_EVENT) {
        if (ev.message === "damage") {
          world.setDynamicProperty(TENTS_PROPERTY, "{not json");
          registry.reload();
          // Already loaded entities get no new load event before the next clearGone.
          adoptLoaded();
        } else if (ev.message === "reset") {
          world.setDynamicProperty(TENTS_REBUILDING_PROPERTY, undefined);
          world.setDynamicProperty(TENTS_PROPERTY, "[]");
          registry.reload();
        }
      } else if (ev.id === TEST_TENT_FOLD_LEGACY_EVENT) {
        const entry = registry
          .all()
          .find((tent) => tent.id === ev.message.trim());
        if (!entry) return;
        // Replacing the entry simulates a reload with an older layout, without reloading the test pack.
        registry.add({ ...entry, layout: 0 });
        foldLegacy.execute();
      } else if (ev.id === TEST_TENT_HIT_EVENT) {
        const tentId = ev.message.trim();
        if (tentId === "") {
          console.warn(`[${NAMESPACE}] ignored test tent hit: no entity id`);
          return;
        }
        takeDown.execute({
          tentId: asTentId(tentId),
          tick: system.currentTick,
        });
      }
    },
    { namespaces: [NAMESPACE] },
  );
}
