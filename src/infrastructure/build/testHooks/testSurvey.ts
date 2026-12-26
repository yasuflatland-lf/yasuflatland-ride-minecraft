import { ScriptEventSource, system } from "@minecraft/server";
import type { StructureScan } from "../../../domain/build/placer/scan";
import { BUILD_SPEC } from "../../../domain/build/spec";
import {
  type StructureHandle,
  structureHandle,
} from "../../../domain/build/structure/handle";
import { BUILD_NAMESPACE } from "../identifiers";
import { TEST_SURVEY_EVENT, TEST_SURVEY_RESULT_EVENT } from "./identifiers";

export type OpenSurvey = (handle: StructureHandle) =>
  | {
      readonly scan: StructureScan;
      readonly cells: number;
      countGhosts(): number | "tooMany";
    }
  | undefined;

export function registerTestSurvey(open: OpenSurvey): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.sourceType !== ScriptEventSource.Server ||
        ev.id !== TEST_SURVEY_EVENT
      )
        return;
      let request: unknown;
      try {
        request = JSON.parse(ev.message);
      } catch {
        return;
      }
      if (
        !request ||
        typeof request !== "object" ||
        !("token" in request) ||
        typeof request.token !== "string" ||
        !("name" in request) ||
        typeof request.name !== "string" ||
        !request.name.trim() ||
        Object.keys(request).length !== 2
      )
        return;

      const { token, name } = request;
      const survey = open(structureHandle(name));
      if (!survey) return;
      const { scan, cells, countGhosts } = survey;
      let ticks = 0;
      const run = system.runInterval(() => {
        ticks++;
        if (!scan.step(BUILD_SPEC.scanCellsPerTick)) return;
        system.clearRun(run);
        system.sendScriptEvent(
          TEST_SURVEY_RESULT_EVENT,
          JSON.stringify({
            token,
            front: scan.front ?? null,
            cells,
            ticks,
            ghosts: countGhosts(),
          }),
        );
      }, 1);
    },
    { namespaces: [BUILD_NAMESPACE] },
  );
}
