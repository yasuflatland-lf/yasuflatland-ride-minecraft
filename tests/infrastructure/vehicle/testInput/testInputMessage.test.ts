import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseTestInputMessage } from "../../../../src/infrastructure/vehicle/testInput/testInputMessage";

const vehicleId = fc.string({ minLength: 1 }).filter((id) => !id.includes(","));
const axis = fc
  .double({ min: -1, max: 1, noNaN: true })
  .filter((value) => !Object.is(value, -0));
const finite = fc.double({ noNaN: true, noDefaultInfinity: true });
const part = fc.string().filter((value) => !value.includes(","));

describe("parseTestInputMessage", () => {
  it("formatting a valid input as a message and parsing it returns the original values", async () => {
    await fc.assert(
      fc.property(vehicleId, axis, axis, fc.boolean(), (id, x, y, jump) => {
        expect(
          parseTestInputMessage(`${id},${x},${y},${jump ? "1" : "0"}`),
        ).toEqual({
          vehicleId: id,
          input: { moveX: x, moveY: y, jump },
        });
      }),
    );
  });

  it("clear means clearing the input of the given vehicle", async () => {
    await fc.assert(
      fc.property(vehicleId, (id) => {
        expect(parseTestInputMessage(`${id},clear`)).toEqual({
          vehicleId: id,
          input: undefined,
        });
      }),
    );
  });

  it("finite move values always fall within -1 to 1", async () => {
    await fc.assert(
      fc.property(vehicleId, finite, finite, fc.boolean(), (id, x, y, jump) => {
        const parsed = parseTestInputMessage(
          `${id},${x},${y},${jump ? "1" : "0"}`,
        );
        expect(parsed?.input).toBeDefined();
        expect(parsed?.input?.moveX).toBeGreaterThanOrEqual(-1);
        expect(parsed?.input?.moveX).toBeLessThanOrEqual(1);
        expect(parsed?.input?.moveY).toBeGreaterThanOrEqual(-1);
        expect(parsed?.input?.moveY).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("rejects the message when either move value is NaN or positive/negative Infinity", async () => {
    await fc.assert(
      fc.property(
        vehicleId,
        fc.constantFrom("NaN", "Infinity", "-Infinity"),
        finite,
        (id, invalid, valid) => {
          expect(
            parseTestInputMessage(`${id},${invalid},${valid},0`),
          ).toBeUndefined();
          expect(
            parseTestInputMessage(`${id},${valid},${invalid},1`),
          ).toBeUndefined();
        },
      ),
    );
  });

  it("rejects move values that cannot be converted to numbers", async () => {
    const nonNumeric = fc
      .string()
      .filter((value) => Number.isNaN(Number(value)));
    await fc.assert(
      fc.property(vehicleId, nonNumeric, finite, (id, invalid, valid) => {
        expect(
          parseTestInputMessage(`${id},${invalid},${valid},0`),
        ).toBeUndefined();
        expect(
          parseTestInputMessage(`${id},${valid},${invalid},1`),
        ).toBeUndefined();
      }),
    );
  });

  it("rejects empty or whitespace-only move values", async () => {
    const blank = fc
      .array(fc.constantFrom(" ", "\t", "\n", "\r"))
      .map((chars) => chars.join(""));
    await fc.assert(
      fc.property(vehicleId, blank, (id, invalid) => {
        expect(parseTestInputMessage(`${id},${invalid},0,0`)).toBeUndefined();
        expect(parseTestInputMessage(`${id},0,${invalid},1`)).toBeUndefined();
      }),
    );
  });

  it("rejects messages whose field count is not 2 or 4", async () => {
    await fc.assert(
      fc.property(
        fc
          .array(part, { maxLength: 10 })
          .filter((parts) => ![2, 4].includes(parts.length)),
        (parts) => {
          expect(parseTestInputMessage(parts.join(","))).toBeUndefined();
        },
      ),
    );
  });

  it("rejects a two-field message unless it is clear", async () => {
    const command = fc
      .string()
      .filter((value) => value !== "clear" && !value.includes(","));
    await fc.assert(
      fc.property(vehicleId, command, (id, value) => {
        expect(parseTestInputMessage(`${id},${value}`)).toBeUndefined();
      }),
    );
  });

  it("rejects a jump value other than 0 or 1", async () => {
    const invalidJump = fc
      .string()
      .filter((value) => value !== "0" && value !== "1");
    await fc.assert(
      fc.property(vehicleId, axis, axis, invalidJump, (id, x, y, jump) => {
        expect(
          parseTestInputMessage(`${id},${x},${y},${jump}`),
        ).toBeUndefined();
      }),
    );
  });

  it("rejects both input and clear when the vehicle id is empty", async () => {
    await fc.assert(
      fc.property(axis, axis, fc.boolean(), (x, y, jump) => {
        expect(
          parseTestInputMessage(`,${x},${y},${jump ? "1" : "0"}`),
        ).toBeUndefined();
      }),
    );
  });

  it("rejects clear when the vehicle id is empty", () => {
    expect(parseTestInputMessage(",clear")).toBeUndefined();
  });
});
