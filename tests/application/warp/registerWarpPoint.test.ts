import * as fc from "fast-check";
import { expect, it } from "vitest";
import { RegisterWarpPoint } from "../../../src/application/warp/registerWarpPoint";
import { RemoveWarpPoint } from "../../../src/application/warp/removeWarpPoint";
import { cellOf } from "../../../src/domain/shared/cells";
import { WARP_SPEC } from "../../../src/domain/warp/spec";
import { pointAt } from "../../../src/domain/warp/warpRegistry";
import { registry } from "../../domain/warp/arbitraries";
import { named, overworld, player, point, setup } from "./fakes";

const command = {
  playerId: player,
  dimension: overworld,
  cell: cellOf({ x: -4, y: 70, z: 5 }),
};
function register(e: ReturnType<typeof setup>) {
  return new RegisterWarpPoint(
    e.store,
    e.players,
    e.menus,
    e.feedback,
    e.ticks,
  );
}

it("saves the default before retrying a busy name form", async () => {
  const e = setup({ points: [point(1)] });
  e.menus.nameAnswers.push(
    { kind: "busy" },
    { kind: "busy" },
    { kind: "name", name: named("Home") },
  );
  e.menus.beforeNameAnswer = () => {
    expect(e.store.registry?.points[1]).toMatchObject({
      name: "Warp 1",
      owner: "Player Name",
      dimension: overworld,
      cell: command.cell,
    });
  };
  expect(await register(e).run(command)).toBe("registered");
  expect(e.ticks.waits).toEqual([
    WARP_SPEC.formRetryTicks,
    WARP_SPEC.formRetryTicks,
  ]);
  expect(e.store.registry?.points.map((p) => p.name)).toEqual([
    "Warp 2",
    "Home",
  ]);
});

it("keeps the default after cancellation or exhausting busy retries", async () => {
  await fc.assert(
    fc.property(fc.boolean(), async (busy) => {
      const e = setup();
      e.menus.nameAnswers = Array.from(
        { length: WARP_SPEC.formMaxRetries + 2 },
        () => ({ kind: busy ? ("busy" as const) : ("cancelled" as const) }),
      );
      expect(await register(e).run(command)).toBe("registered");
      expect(e.store.registry?.points[0]?.name).toBe("Warp 1");
      expect(e.store.writes).toHaveLength(1);
      expect(e.menus.nameRequests).toHaveLength(
        busy ? WARP_SPEC.formMaxRetries + 1 : 1,
      );
      expect(e.ticks.waits).toEqual(
        Array(busy ? WARP_SPEC.formMaxRetries : 0).fill(
          WARP_SPEC.formRetryTicks,
        ),
      );
    }),
  );
});

it.each([true, false])(
  "re-asks after a taken name and keeps the default until a free answer (cancelled: %s)",
  async (cancelled) => {
    const e = setup({ points: [{ ...point(), name: named("Home") }] });
    const busy = Array.from({ length: WARP_SPEC.formMaxRetries }, () => ({
      kind: "busy" as const,
    }));
    e.menus.nameAnswers.push(
      ...busy,
      { kind: "name", name: named("HOME") },
      ...busy,
      cancelled
        ? { kind: "cancelled" }
        : { kind: "name", name: named("Cabin") },
    );
    e.menus.beforeNameAnswer = () => {
      expect(e.store.registry?.points.map((p) => p.name)).toEqual([
        "Home",
        "Warp 1",
      ]);
      expect(e.store.writes).toHaveLength(1);
    };
    expect(await register(e).run(command)).toBe("registered");
    expect(e.menus.nameRequests).toEqual([
      ...Array(busy.length + 1).fill({
        playerId: player,
        current: undefined,
        taken: undefined,
      }),
      ...Array(busy.length + 1).fill({
        playerId: player,
        current: undefined,
        taken: "HOME",
      }),
    ]);
    expect(e.store.registry?.points.map((p) => p.name)).toEqual([
      "Home",
      cancelled ? "Warp 1" : "Cabin",
    ]);
    expect(e.store.writes).toHaveLength(cancelled ? 1 : 2);
  },
);

it("never grows a full registry or asks for a name", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: -1000, max: -1 }), async (x) => {
      const points = Array.from({ length: WARP_SPEC.maxPoints }, (_, i) =>
        point(i),
      );
      const e = setup({ points });
      expect(
        await register(e).run({
          ...command,
          cell: cellOf({ ...command.cell, x }),
        }),
      ).toBe("full");
      expect(e.store.registry?.points).toEqual(points);
      expect(e.store.writes).toEqual([]);
      expect(e.feedback.full).toEqual([player]);
      expect(e.menus.nameRequests).toEqual([]);
    }),
  );
});

it("does not overwrite concurrent registration when applying a name", async () => {
  const e = setup();
  const useCase = register(e);
  e.menus.nameAnswers.push(
    { kind: "name", name: named("First") },
    { kind: "cancelled" },
  );
  let second: Promise<string> | undefined;
  e.menus.beforeNameAnswer = () => {
    e.menus.beforeNameAnswer = () => {};
    second = useCase.run({
      ...command,
      cell: cellOf({ ...command.cell, x: 100 }),
    });
  };
  await useCase.run(command);
  await second;
  expect(e.store.registry?.points.map((p) => p.name)).toEqual([
    "First",
    "Warp 2",
  ]);
  expect(new Set(e.store.registry?.points.map((p) => p.id)).size).toBe(2);
});

it("does not rename a replacement point when an old registration form answers", async () => {
  const e = setup();
  e.menus.nameAnswers.push(
    { kind: "name", name: named("Old answer") },
    { kind: "cancelled" },
  );
  let replacement: Promise<string> | undefined;
  e.menus.beforeNameAnswer = () => {
    e.menus.beforeNameAnswer = () => {};
    new RemoveWarpPoint(e.store).run(command);
    replacement = register(e).run(command);
  };
  await register(e).run(command);
  await replacement;
  expect(e.store.registry?.points.map((p) => p.name)).toEqual(["Warp 1"]);
});

it("never overwrites data that becomes unreadable while the name form is open", async () => {
  const e = setup();
  e.menus.nameAnswers.push({ kind: "name", name: named("Home") });
  e.menus.beforeNameAnswer = () => {
    e.store.registry = undefined;
  };
  expect(await register(e).run(command)).toBe("registered");
  expect(e.store.writes).toHaveLength(1);
  expect(e.store.registry).toBeUndefined();
  expect(e.feedback.unreadable).toEqual([player]);
});

it("a placement on a registered cell hands the point to the placer", async () => {
  await fc.assert(
    fc.property(
      registry.filter((reg) => reg.points.length > 0),
      fc.nat(),
      fc.option(fc.string()),
      fc.constantFrom("free", "taken", "cancelled", "busy"),
      fc.nat(),
      async (reg, n, placer, answer, number) => {
        const index = n % reg.points.length;
        const target = reg.points[index];
        const other = reg.points[(index + 1) % reg.points.length];
        if (!target || !other) throw Error("missing fixture points");
        fc.pre(answer !== "taken" || other !== target);
        const e = setup(reg);
        if (placer === null) e.players.names.delete(player);
        else e.players.names.set(player, placer);
        const free = named(`Home ${number}`);
        if (answer === "taken")
          e.menus.nameAnswers.push({ kind: "name", name: other.name });
        if (answer === "free" || answer === "taken") {
          e.menus.nameAnswers.push({ kind: "name", name: free });
        } else if (answer === "busy") {
          e.menus.nameAnswers = Array(WARP_SPEC.formMaxRetries + 1).fill({
            kind: "busy",
          });
        } else {
          e.menus.nameAnswers.push({ kind: "cancelled" });
        }
        const expected = [...reg.points];
        const owned = { ...target, owner: placer ?? "" };
        expected[index] = owned;
        e.menus.beforeNameAnswer = () => {
          expect(e.store.writes).toEqual([{ points: expected }]);
        };
        expect(
          await register(e).run({
            playerId: player,
            dimension: target.dimension,
            cell: target.cell,
          }),
        ).toBe("registered");
        expect(e.menus.nameRequests[0]).toEqual({
          playerId: player,
          current: target.name,
          taken: undefined,
        });
        if (answer === "taken")
          expect(e.menus.nameRequests[1]?.taken).toBe(other.name);
        if (answer === "busy")
          expect(e.menus.nameRequests).toHaveLength(
            WARP_SPEC.formMaxRetries + 1,
          );
        if (answer === "free" || answer === "taken")
          expected[index] = { ...owned, name: free };
        expect(e.store.registry?.points).toEqual(expected);
      },
    ),
  );
});

function failSave() {
  throw Error("save failed");
}

it.each(["readable", "unreadable", "full"])(
  "the result says whether the block is registered (%s)",
  async (state) => {
    await fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.constantFrom("named", "kept", "unavailable"),
        fc.integer({ min: 1, max: WARP_SPEC.maxPoints - 1 }),
        async (stale, throws, naming, count) => {
          const length = state === "full" ? WARP_SPEC.maxPoints : count;
          const points = Array.from({ length }, (_, i) => point(i));
          if (stale) points[0] = { ...point(), cell: command.cell };
          const before = structuredClone(points);
          const e = setup({ points });
          if (state === "unreadable") e.store.load = () => undefined;
          if (throws) e.store.save = failSave;
          if (naming !== "kept")
            e.menus.nameAnswers.push({ kind: "name", name: named("Home") });
          if (naming === "unavailable") {
            e.menus.beforeNameAnswer = () => {
              e.store.load = () => undefined;
            };
          }
          const result = await register(e).run(command);
          const saved =
            e.store.registry &&
            pointAt(e.store.registry, command.dimension, command.cell);
          expect(result === "registered").toBe(saved?.owner === "Player Name");
          if (state === "unreadable") {
            expect(e.feedback.unreadable).toEqual([player]);
            expect(result).toBe("unavailable");
          } else if (state === "full" && !stale) {
            expect(result).toBe("full");
          } else {
            expect(result).toBe(throws ? "unavailable" : "registered");
          }
          if (result !== "registered") {
            expect(e.store.registry?.points).toEqual(before);
            expect(e.menus.nameRequests).toEqual([]);
          } else if (naming === "unavailable") {
            expect(e.feedback.unreadable).toEqual([player]);
          }
        },
      ),
    );
  },
);

it.each([false, true])(
  "a throwing save reports registration failure once without opening the form (stale: %s)",
  async (stale) => {
    const e = setup({
      points: stale ? [{ ...point(), cell: command.cell }] : [],
    });
    e.store.save = failSave;
    expect(await register(e).run(command)).toBe("unavailable");
    expect(e.feedback.registrationFailures).toEqual([player]);
    expect(e.menus.nameRequests).toEqual([]);
  },
);

it("propagates a naming save failure after registration", async () => {
  const e = setup();
  e.menus.nameAnswers.push({ kind: "name", name: named("Home") });
  e.menus.beforeNameAnswer = () => {
    e.store.save = failSave;
  };
  await expect(register(e).run(command)).rejects.toThrow("save failed");
  expect(e.store.writes).toHaveLength(1);
  expect(e.feedback.registrationFailures).toEqual([]);
});
