import type { WashstandWorld } from "../../../application/resort/ports/washstandWorld";
import { asFurnitureId, type FurnitureId } from "../../../domain/resort/ids";
import { loadedEntityIds } from "../../shared/engine/entities";
import { gearEntities } from "../../shared/gear/gearEntity";
import { FURNITURE_IDS, WASHSTAND_RUNNING } from "../identifiers";

const entities = gearEntities<FurnitureId>(FURNITURE_IDS.washstand.entity);

export class BedrockWashstandWorld implements WashstandWorld {
  entity = entities.entity;

  setRunning(id: FurnitureId, on: boolean): void {
    this.entity(id)?.setProperty(WASHSTAND_RUNNING, on);
  }

  loadedWashstands(): readonly FurnitureId[] {
    return loadedEntityIds(FURNITURE_IDS.washstand.entity).map(asFurnitureId);
  }
}
