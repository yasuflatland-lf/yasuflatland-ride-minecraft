import {
  type ScriptEventCommandMessageAfterEvent,
  system,
} from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { asVehicleId } from "../../../../src/domain/shared/ids";
import type { RawInput } from "../../../../src/domain/vehicle/driveInput";
import { TEST_INPUT_EVENT } from "../../../../src/infrastructure/vehicle/testHooks/identifiers";
import { registerTestInput } from "../../../../src/infrastructure/vehicle/testHooks/testInput";
import { parseTestInputMessage } from "../../../../src/infrastructure/vehicle/testHooks/testInputMessage";
import { VehicleTestStore } from "../../../../src/infrastructure/vehicle/testHooks/vehicleTestStore";
import { defined } from "../../../support/defined";
import { resetFakeBedrock } from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

function fixture() {
  vi.mocked(system.afterEvents.scriptEventReceive.subscribe).mockClear();
  const testInputs = new VehicleTestStore<RawInput>();
  registerTestInput(testInputs);
  const calls = vi.mocked(system.afterEvents.scriptEventReceive.subscribe).mock
    .calls;
  expect(calls).toHaveLength(1);
  const [receive] = defined(calls[0], "driving-input subscription");
  const vehicleId = asVehicleId("car");
  const send = (
    message: string,
    sourceType = "Server",
    id = TEST_INPUT_EVENT,
  ) =>
    receive({ id, message, sourceType } as ScriptEventCommandMessageAfterEvent);

  return { testInputs, vehicleId, send };
}

it("dispatches driving input only from valid server events", () => {
  const { testInputs, vehicleId, send } = fixture();
  send("car,1,-1,1", "Entity");
  send("car,1,-1,1", "Server", "minecraft:other");
  expect(testInputs.get(vehicleId)).toBeUndefined();
  send("car,1,-1,1");
  const expected = { moveX: 1, moveY: -1, jump: true };
  expect(testInputs.get(vehicleId)).toEqual(expected);
  using warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  send("car,bad");
  expect(warn).toHaveBeenCalledOnce();
  expect(testInputs.get(vehicleId)).toEqual(expected);
  send("car,clear");
  expect(testInputs.get(vehicleId)).toBeUndefined();
});

it("writes only parsed server messages to the store", async () => {
  using warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const message = fc.oneof(
    fc.string(),
    fc
      .stringMatching(/^[a-z]+$/)
      .chain((id) => fc.constantFrom(`${id},clear`, `${id},2,0,1`)),
  );
  await fc.assert(
    fc.property(message, (text) => {
      const parsed = parseTestInputMessage(text);
      for (const source of ["Server", "Entity", "Block", "NPCDialogue"]) {
        const { testInputs, send } = fixture();
        const set = vi.spyOn(testInputs, "set");
        const clear = vi.spyOn(testInputs, "clear");
        warn.mockClear();
        send(text, source);
        expect(warn).toHaveBeenCalledTimes(
          source === "Server" && !parsed ? 1 : 0,
        );
        const accepted = source === "Server" ? parsed : undefined;
        expect(set.mock.calls).toEqual(
          accepted?.input ? [[accepted.vehicleId, accepted.input]] : [],
        );
        expect(clear.mock.calls).toEqual(
          accepted && !accepted.input ? [[accepted.vehicleId]] : [],
        );
      }
    }),
  );
});
