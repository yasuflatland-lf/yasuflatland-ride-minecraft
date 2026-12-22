import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  type OneShotOrders,
  OwedOrders,
} from "../../../src/application/vehicle/owedOrders";
import { cellKey, cellOf } from "../../../src/domain/shared/cells";
import { asVehicleId } from "../../../src/domain/shared/ids";
import { SPEC } from "../../../src/domain/vehicle/spec";

const kinds = ["clear", "boardDeckRiders", "depart"] as const;
const orders = fc.record({
  clear: fc.array(
    fc
      .record({
        x: fc.integer({ min: 0, max: 3 }),
        typeId: fc.constantFrom("grass", "fern"),
      })
      .map(({ x, typeId }) => ({ ...cellOf({ x, y: 64, z: 0 }), typeId })),
    { maxLength: 5 },
  ),
  boardDeckRiders: fc.boolean(),
  depart: fc.option(
    fc.integer().map((x) => ({
      boxes: [{ min: { x, y: 64, z: 0 }, max: { x: x + 1, y: 65, z: 1 } }],
    })),
    { nil: undefined },
  ),
});
const action = fc.record({
  id: fc.constantFrom(asVehicleId("a"), asVehicleId("b")),
  op: fc.constantFrom("owe", "owe", "owe", "settle", "forget"),
  kind: fc.constantFrom(...kinds),
  gap: fc.oneof(
    fc.constant(1),
    fc.integer({ min: 1, max: SPEC.oneShotRetryTicks + 1 }),
  ),
  orders,
});

function issued(orders: OneShotOrders, kind: keyof OneShotOrders) {
  return kind === "clear" ? orders.clear.length > 0 : Boolean(orders[kind]);
}

it("matches unsettled issues per vehicle through merges, expiry, settlement and removal", async () => {
  await fc.assert(
    fc.property(
      fc.array(action, { minLength: 20, maxLength: 60 }),
      (actions) => {
        const owed = new OwedOrders();
        let tick = 0;
        const history: ((typeof actions)[number] & { tick: number })[] = [];
        for (const a of actions) {
          const { id, op, kind } = a;
          if (op === "owe") tick += a.gap;
          const active = (key: keyof OneShotOrders) => {
            const issues: OneShotOrders[] = [];
            let until = tick;
            for (const past of history) {
              if (past.id === id) {
                if (
                  past.op === "forget" ||
                  (past.op === "settle" && past.kind === key)
                )
                  break;
                if (past.op === "owe" && issued(past.orders, key)) {
                  if (until - past.tick > SPEC.oneShotRetryTicks) break;
                  issues.unshift(past.orders);
                  until = past.tick;
                }
              }
            }
            return issues;
          };
          if (op === "forget") owed.forget(id);
          if (op === "settle") owed.settle(id, kind);
          history.unshift({ ...a, tick });
          if (op === "owe") {
            const cells = active("clear").flatMap((o) => o.clear);
            expect(owed.owe(id, tick, a.orders)).toEqual({
              clear: cells.filter(
                (cell, i) =>
                  cells.findIndex((c) => cellKey(c) === cellKey(cell)) === i,
              ),
              boardDeckRiders: active("boardDeckRiders").length > 0,
              depart: active("depart").at(-1)?.depart,
            });
          }
          for (const key of kinds)
            expect(owed.owes(id, tick, key)).toBe(active(key).length > 0);
        }
      },
    ),
  );
});
