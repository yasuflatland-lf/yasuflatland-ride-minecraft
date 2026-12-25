import { system } from "@minecraft/server";
import type { LieOnBeachChair } from "../../../../application/resort/lieOnBeachChair";
import { asBeachChairId } from "../../../../domain/resort/ids";
import { BEACH_CHAIR_SPEC } from "../../../../domain/resort/spec";
import { loadedEntityIds } from "../../../shared/engine/entities";
import { BEACH_CHAIR } from "../../identifiers";

export function registerBeachChairLifecycle(riders: LieOnBeachChair): void {
  system.runInterval(() => {
    riders.refresh(loadedEntityIds(BEACH_CHAIR).map(asBeachChairId));
  }, BEACH_CHAIR_SPEC.dismountScanTicks);
}
