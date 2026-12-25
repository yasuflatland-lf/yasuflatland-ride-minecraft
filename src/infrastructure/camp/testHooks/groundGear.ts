import { ScriptEventSource, system, world } from "@minecraft/server";
import { PlaceChair } from "../../../application/camp/placeChair";
import { PlaceFirePit } from "../../../application/camp/placeFirePit";
import { asChairId, type ChairKindId } from "../../../domain/camp/chair";
import { asFirePitId } from "../../../domain/camp/firePit";
import { cellOf } from "../../../domain/shared/cells";
import type { SnappedYaw } from "../../../domain/shared/facing";
import { asDimensionId, type DimensionId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { freeOfCharge, TEST_PLACER } from "../../shared/testHooks/freePayment";
import { BedrockChairWorld } from "../bedrock/bedrockChairWorld";
import { BedrockFirePitWorld } from "../bedrock/bedrockFirePitWorld";
import { CHAIR_KINDS, FIRE_PIT_TYPE } from "../identifiers";

export const TEST_GROUND_GEAR_PLACE = "yasu_ride_test:test_ground_gear_place";

// Summon keeps the gear alive in an arena far from players (ADR 0010).
function summon(dimension: DimensionId, type: string, at: Vec3, yaw: number) {
  const dim = world.getDimension(dimension);
  dim.runCommand(`summon ${type} ${at.x} ${at.y} ${at.z}`);
  const entity = dim.getEntities({ type, location: at, maxDistance: 0.5 })[0];
  entity?.setRotation({ x: 0, y: yaw });
  return entity;
}

class TestChairs extends BedrockChairWorld {
  override paymentFor(kind: ChairKindId) {
    return freeOfCharge(super.paymentFor(kind));
  }
  override spawnChair(
    kind: ChairKindId,
    dimension: DimensionId,
    at: Vec3,
    yaw: SnappedYaw,
  ) {
    const entity = summon(dimension, CHAIR_KINDS[kind].typeId, at, yaw);
    return entity && asChairId(entity.id);
  }
}

class TestPits extends BedrockFirePitWorld {
  override spawnFirePit(dimension: DimensionId, at: Vec3, yaw: number) {
    const entity = summon(dimension, FIRE_PIT_TYPE, at, yaw);
    return entity && asFirePitId(entity.id);
  }
}

export function registerTestGroundGear(
  deps: ConstructorParameters<typeof BedrockFirePitWorld>[0],
): void {
  const chairs = new PlaceChair(new TestChairs(deps));
  const pits = new PlaceFirePit(freeOfCharge(new TestPits(deps)));
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.id !== TEST_GROUND_GEAR_PLACE ||
        ev.sourceType !== ScriptEventSource.Server
      )
        return;
      const [kind, ...args] = ev.message.trim().split(/\s+/);
      const [x, y, z, yaw] = args.map(Number);
      if (
        args.length !== 4 ||
        x === undefined ||
        y === undefined ||
        z === undefined ||
        yaw === undefined ||
        ![x, y, z].every(Number.isSafeInteger) ||
        !Number.isFinite(yaw)
      )
        return;
      const dimension = asDimensionId("minecraft:overworld");
      const block = cellOf({ x, y, z });
      if (kind === "fire_pit")
        pits.execute({ player: TEST_PLACER, dimension, block, yaw, slot: 0 });
      else if (kind === "low_chair" || kind === "noga_chair")
        chairs.execute({
          playerId: TEST_PLACER,
          kind,
          dimensionId: dimension,
          blockLocation: block,
          yaw,
          slot: 0,
        });
    },
    { namespaces: ["yasu_ride_test"] },
  );
}
