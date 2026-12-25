import * as fc from "fast-check";
import { expect, it } from "vitest";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { LightClaims } from "../../../../src/infrastructure/shared/laid/lightClaims";

it("reports the brightest other claimant regardless of the caller's level", async () => {
  const level = fc.integer({ min: 0, max: 15 });
  const d = asDimensionId("overworld");
  const cell = cellOf({ x: 1, y: 2, z: 3 });
  await fc.assert(
    fc.property(fc.array(level), level, (others, own) => {
      const claims = new LightClaims();
      let current: number | undefined;
      const self = { levelAt: () => current };
      claims.join(self);
      for (const value of others) claims.join({ levelAt: () => value });
      const before = claims.brightestOther(self, d, cell);
      expect(before).toBe(others.length ? Math.max(...others) : undefined);
      current = own;
      expect(claims.brightestOther(self, d, cell)).toBe(before);
    }),
  );
});
