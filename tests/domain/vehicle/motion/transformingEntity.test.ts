import * as fc from "fast-check";
import { expect, it } from "vitest";
import { FORMS } from "../../../../src/domain/vehicle/motion/forms";
import {
  formCommands,
  transformingProperties,
} from "../../../../src/domain/vehicle/motion/transformingEntity";
import { testBank } from "../../../support/transforming";

it("keeps gravity on only in car form and writes the form after the event (ADR 0021, 0039)", async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...FORMS), (form) => {
      expect(formCommands(form)).toStrictEqual([
        {
          type: "triggerEvent",
          name: form === "car" ? "gravity_on" : "gravity_off",
        },
        { type: "setProperty", name: "form", value: form },
      ]);
    }),
  );
});

it("declares a bank range of plus or minus maxBank (ADR 0026)", async () => {
  await fc.assert(
    fc.property(fc.double({ min: 0.5, max: 90, noNaN: true }), (maxBank) => {
      expect(transformingProperties(testBank(maxBank)).bank).toStrictEqual({
        type: "float",
        range: [-maxBank, maxBank],
      });
    }),
  );
});

// BDS 1.26.52.3 rejects [0.0, 0.0]: "range max is less than range min" (ADR 0136).
it("declares a nonzero [0, 1] bank range when the kind has no bank", () => {
  expect(transformingProperties(undefined).bank.range).toStrictEqual([0, 1]);
  const properties = transformingProperties(undefined);
  expect(JSON.parse(JSON.stringify(properties))).toStrictEqual(properties);
});
