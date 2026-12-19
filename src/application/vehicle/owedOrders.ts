import { cellKey } from "../../domain/shared/cells";
import type { VehicleId } from "../../domain/shared/ids";
import type { ClearCell, Departure } from "../../domain/vehicle/dock/dock";
import { SPEC } from "../../domain/vehicle/spec";

export interface OneShotOrders {
  readonly clear: readonly ClearCell[];
  readonly boardDeckRiders: boolean;
  readonly depart?: Departure;
}

type Issued<T> = { tick: number; value: T };

function expired(entry: Issued<unknown>, tick: number): boolean {
  return tick - entry.tick > SPEC.oneShotRetryTicks;
}

export class OwedOrders {
  private readonly pending = {
    clear: new Map<VehicleId, Issued<readonly ClearCell[]>>(),
    boardDeckRiders: new Map<VehicleId, Issued<boolean>>(),
    depart: new Map<VehicleId, Issued<Departure>>(),
  };

  owe(id: VehicleId, tick: number, orders: OneShotOrders): OneShotOrders {
    const { clear, boardDeckRiders, depart } = this.pending;
    for (const entries of [clear, boardDeckRiders, depart]) {
      const entry = entries.get(id);
      if (entry && expired(entry, tick)) entries.delete(id);
    }
    if (orders.clear.length) {
      const previous = clear.get(id)?.value ?? [];
      const cells = new Map(previous.map((cell) => [cellKey(cell), cell]));
      for (const cell of orders.clear) {
        const key = cellKey(cell);
        if (!cells.has(key)) cells.set(key, cell);
      }
      clear.set(id, { tick, value: [...cells.values()] });
    }
    if (orders.boardDeckRiders) boardDeckRiders.set(id, { tick, value: true });
    if (orders.depart) depart.set(id, { tick, value: orders.depart });
    return {
      clear: clear.get(id)?.value ?? [],
      boardDeckRiders: boardDeckRiders.has(id),
      depart: depart.get(id)?.value,
    };
  }

  owes(id: VehicleId, tick: number, kind: keyof OneShotOrders): boolean {
    const entry = this.pending[kind].get(id);
    return entry !== undefined && !expired(entry, tick);
  }

  settle(id: VehicleId, kind: keyof OneShotOrders): void {
    this.pending[kind].delete(id);
  }

  forget(id: VehicleId): void {
    for (const entries of Object.values(this.pending)) entries.delete(id);
  }
}
