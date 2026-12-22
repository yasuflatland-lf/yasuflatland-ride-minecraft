import * as fc from "fast-check";
import { expect, it } from "vitest";
import { profileOf } from "../../../../../src/domain/vehicle/kinds/index";
import {
  rollCommand,
  SPORTSBOAT_ENTITY,
  trimCommand,
} from "../../../../../src/domain/vehicle/kinds/sportsboat/entity";
import { SPORTSBOAT_SPEC } from "../../../../../src/domain/vehicle/kinds/sportsboat/spec";
import { expectDeclaredCommand } from "../../../../support/entityContract";

it.each([
  ["trim", trimCommand, 0, SPORTSBOAT_SPEC.attitude.maxTrim],
  [
    "roll",
    rollCommand,
    -SPORTSBOAT_SPEC.attitude.maxRoll,
    SPORTSBOAT_SPEC.attitude.maxRoll,
  ],
] as const)(
  "writes the declared %s property over its range",
  async (name, build, min, max) => {
    await fc.assert(
      fc.property(fc.double({ min, max, noNaN: true }), (value) => {
        const command = build(value);
        expect(command).toEqual({ type: "setProperty", name, value });
        expectDeclaredCommand(
          command,
          SPORTSBOAT_ENTITY,
          profileOf("sportsboat"),
        );
      }),
    );
  },
);
