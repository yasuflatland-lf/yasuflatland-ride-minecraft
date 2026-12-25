import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { asFirePitId } from "../../../src/domain/camp/firePit";
import { FirePitCover } from "../../../src/infrastructure/camp/bedrock/firePitCovered";
import {
  FIRE_PIT_COVERED_PROPERTY,
  FIRE_PIT_TYPE,
} from "../../../src/infrastructure/camp/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const getEntity = fakeBedrock.world.getEntity;
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

it("reads back a cover written in the same tick and the applied property after it", async () => {
  const operation = fc.constantFrom(
    true,
    false,
    "read",
    "advance",
    "unload",
    "reload",
    "fail",
  );
  await fc.assert(
    fc.property(fc.array(operation, { minLength: 1 }), (operations) => {
      let tick = 0;
      let loaded = true;
      let applied = false;
      let pending: boolean | undefined;
      const pit = {
        isValid: true,
        typeId: FIRE_PIT_TYPE,
        getProperty: vi.fn(
          (key: string) => key === FIRE_PIT_COVERED_PROPERTY && applied,
        ),
        setProperty: vi.fn((key: string, value: boolean) => {
          expect(key).toBe(FIRE_PIT_COVERED_PROPERTY);
          pending = value;
        }),
      };
      getEntity.mockImplementation(() => (loaded ? pit : undefined));
      const cover = new FirePitCover(() => tick);
      const id = asFirePitId("pit");
      let expected = false;
      for (const op of operations) {
        if (typeof op === "boolean") {
          cover.setCovered(id, op);
          if (loaded) expected = op;
        } else if (op === "advance") {
          tick++;
          applied = pending ?? applied;
          pending = undefined;
        } else if (op === "unload" || op === "reload") {
          loaded = op === "reload";
        } else if (op === "fail" && loaded) {
          pit.setProperty.mockImplementationOnce(() => {
            throw new Error("write failed");
          });
          expect(() => cover.setCovered(id, !expected)).toThrow("write failed");
        }
        pit.getProperty.mockClear();
        expect(cover.isCovered(id)).toBe(loaded && expected);
        if (loaded && pending === undefined)
          expect(pit.getProperty).toHaveBeenCalledWith(
            FIRE_PIT_COVERED_PROPERTY,
          );
      }
    }),
  );
});
