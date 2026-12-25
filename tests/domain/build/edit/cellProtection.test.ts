import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  mayEditCell,
  mayRestoreCell,
} from "../../../../src/domain/build/edit/cellProtection";

it("allows edits only on readable, unclaimed cells without laid blocks", () => {
  const facts = fc.record({
    claimed: fc.boolean(),
    block: fc.option(fc.record({ laid: fc.boolean() }), { nil: undefined }),
  });

  fc.assert(
    fc.property(facts, (cell) => {
      const { claimed, block } = cell;
      const edit = mayEditCell(cell);
      const restore = mayRestoreCell(cell);
      expect(edit).toBe(!claimed && block !== undefined && !block.laid);
      expect(restore).toBe(!claimed);
      expect(!edit || restore).toBe(true);
    }),
  );
});
