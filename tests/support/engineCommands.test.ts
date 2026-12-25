import * as fc from "fast-check";
import { expect, it } from "vitest";
import { soundId } from "../../src/domain/shared/soundId";
import { PropertyLog } from "./engineCommands";

it("remembers the last setProperty for each name across command lists", async () => {
  const name = fc.oneof(
    fc.string(),
    fc.constantFrom("bank", "gear_down", "trim"),
  );
  const command = fc.oneof(
    fc.record({
      type: fc.constant("setProperty" as const),
      name,
      value: fc.oneof(fc.double(), fc.boolean(), fc.string()),
    }),
    fc.record({ type: fc.constant("triggerEvent" as const), name }),
    fc.record({ type: fc.constant("playAnimation" as const), name }),
    fc.record({
      type: fc.constant("playSound" as const),
      name: fc.constantFrom(soundId("bank"), soundId("random.click")),
    }),
  );
  await fc.assert(
    fc.property(fc.array(fc.array(command)), name, (lists, query) => {
      const log = new PropertyLog();
      expect(log.value(query)).toBeUndefined();
      for (const list of lists) log.record(list);
      const history = lists.flat().reverse();
      for (const key of new Set([query, ...history.map((c) => c.name)])) {
        const last = history.find(
          (c) => c.type === "setProperty" && c.name === key,
        );
        expect(log.value(key)).toBe(
          last?.type === "setProperty" ? last.value : undefined,
        );
      }
    }),
  );
});
