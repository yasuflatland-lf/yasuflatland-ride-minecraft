import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { HostedItemsGuard } from "../../../src/application/shared/hostedItemsGuard";
import type { HostedKindPort } from "../../../src/application/shared/ports/hostedKind";
import { asFirePitId } from "../../../src/domain/camp/firePit";
import { asTableId } from "../../../src/domain/camp/table";
import type { Host } from "../../../src/domain/shared/hosted";
import { asVehicleId } from "../../../src/domain/shared/ids";

interface FakeItem {
  host: Host;
  areaLoaded: boolean;
}

/** An in-memory kind: an item is loaded while it has an entry in `items`. */
class FakeKind implements HostedKindPort {
  readonly removed: string[] = [];

  constructor(
    readonly items: Map<string, FakeItem>,
    private readonly hosts: ReadonlySet<string>,
    private readonly failures: ReadonlySet<string> = new Set(),
  ) {}

  loaded(): readonly string[] {
    return [...this.items.keys()];
  }
  host(id: string): Host {
    return this.items.get(id)?.host ?? { kind: "ground" };
  }
  isHostAreaLoaded(id: string): boolean {
    return this.items.get(id)?.areaLoaded ?? false;
  }
  hostExists(hostId: string): boolean {
    return this.hosts.has(hostId);
  }
  remove(id: string): void {
    if (this.failures.has(id)) throw new Error("Removal failed");
    this.removed.push(id);
    this.items.delete(id);
  }
}

const hostId = fc.constantFrom("table", "pit", "gone");
const host: fc.Arbitrary<Host> = fc.oneof(
  fc.constant({ kind: "ground" } as const),
  fc.record({
    kind: fc.constant("vehicle" as const),
    id: hostId.map(asVehicleId),
  }),
  fc.record({
    kind: fc.constant("spot" as const),
    hostType: fc.constant("fire_pit" as const),
    id: hostId.map(asFirePitId),
    spot: fc.constant(0),
  }),
  fc.record({
    kind: fc.constant("top" as const),
    hostType: fc.constantFrom("camp_table", "beach_chair", "dining_table"),
    id: hostId.map(asTableId),
    at: fc.record({
      x: fc.integer({ min: -9, max: 9 }),
      z: fc.integer({ min: -1, max: 1 }),
    }),
  }),
);
const items = fc.array(fc.record({ host, areaLoaded: fc.boolean() }), {
  maxLength: 8,
});
const existingHosts = fc
  .subarray(["table", "pit", "gone"])
  .map((ids) => new Set(ids));

const kindOf = (list: readonly FakeItem[], hosts: ReadonlySet<string>) =>
  new FakeKind(new Map(list.map((item, i) => [`item${i}`, item])), hosts);

const missingHost = (item: FakeItem, hosts: ReadonlySet<string>) =>
  item.host.kind !== "ground" &&
  item.host.kind !== "vehicle" &&
  item.areaLoaded &&
  !hosts.has(item.host.id);

it("removes exactly the hosted items whose host is gone from a loaded area", async () => {
  await fc.assert(
    fc.property(items, existingHosts, (list, hosts) => {
      const kind = kindOf(list, hosts);
      new HostedItemsGuard([kind], { warn: vi.fn() }).check();
      const expected = list.flatMap((item, i) =>
        missingHost(item, hosts) ? [`item${i}`] : [],
      );
      expect(kind.removed).toEqual(expected);
    }),
  );
});

it("checks every registered kind against its own hosts", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.tuple(items, existingHosts), { maxLength: 3 }),
      (kinds) => {
        const fakes = kinds.map(([list, hosts]) => kindOf(list, hosts));
        new HostedItemsGuard(fakes, { warn: vi.fn() }).check();
        kinds.forEach(([list, hosts], k) => {
          expect(fakes[k]?.removed.length).toBe(
            list.filter((item) => missingHost(item, hosts)).length,
          );
        });
      },
    ),
  );
});

it("removes nothing more on a second pass", async () => {
  await fc.assert(
    fc.property(items, existingHosts, (list, hosts) => {
      const kind = kindOf(list, hosts);
      const guard = new HostedItemsGuard([kind], { warn: vi.fn() });
      guard.check();
      const first = kind.removed.length;
      guard.check();
      expect(kind.removed.length).toBe(first);
    }),
  );
});

it("skips vehicle hosts without querying ordinary hosted-item presence", () => {
  const kind = kindOf(
    [{ host: { kind: "vehicle", id: asVehicleId("gone") }, areaLoaded: true }],
    new Set(),
  );
  kind.isHostAreaLoaded = () => {
    throw new Error("Vehicle hosts need their own guard");
  };
  kind.hostExists = () => {
    throw new Error("Vehicle hosts need their own lookup");
  };
  const warn = vi.fn();
  new HostedItemsGuard([kind], { warn }).check();
  expect(warn).not.toHaveBeenCalled();
  expect(kind.removed).toEqual([]);
});

it("removes lanterns and ovens after a dining table is lost, but waits for its area to load", () => {
  const hosts = new Set(["dining"]);
  const item: FakeItem = {
    host: {
      kind: "top",
      hostType: "dining_table",
      id: "dining",
      at: { x: 0, z: 0 },
    },
    areaLoaded: true,
  };
  const lanterns = kindOf([item], hosts);
  const ovens = kindOf([{ ...item, areaLoaded: false }], hosts);
  const guard = new HostedItemsGuard([lanterns, ovens], { warn: vi.fn() });
  guard.check();
  expect(lanterns.removed).toEqual([]);
  hosts.clear();
  guard.check();
  expect(lanterns.removed).toEqual(["item0"]);
  expect(ovens.removed).toEqual([]);
  ovens.items.set("item0", item);
  guard.check();
  expect(ovens.removed).toEqual(["item0"]);
});

const orphan: FakeItem = {
  host: {
    kind: "spot",
    hostType: "fire_pit",
    id: asFirePitId("gone"),
    spot: 0,
  },
  areaLoaded: true,
};

it("removes every other orphan across both kinds and warns once per failed removal", async () => {
  const failures = fc.array(fc.boolean());
  await fc.assert(
    fc.property(failures, failures, (ovens, lanterns) => {
      const expectedWarnings: string[] = [];
      const kinds = [ovens, lanterns].map((flags, index) => {
        const items = new Map<string, FakeItem>();
        const failed = new Set<string>();
        const expected: string[] = [];
        flags.forEach((fails, i) => {
          const id = `${index}-${i}`;
          items.set(id, orphan);
          if (fails) {
            failed.add(id);
            expectedWarnings.push(`hosted item ${id}: Error: Removal failed`);
          } else expected.push(id);
        });
        return { kind: new FakeKind(items, new Set(), failed), expected };
      });
      const warnings: string[] = [];
      const guard = new HostedItemsGuard(
        kinds.map(({ kind }) => kind),
        {
          warn: (message) => warnings.push(message),
        },
      );
      guard.check();
      for (const { kind, expected } of kinds)
        expect(kind.removed).toEqual(expected);
      expect(warnings).toEqual(expectedWarnings);
    }),
  );
});

it("continues after a failed kind scan and a failed host read", () => {
  const unavailable = kindOf([], new Set());
  unavailable.loaded = () => {
    throw new Error("Scan failed");
  };
  const kind = kindOf([orphan, orphan], new Set());
  kind.host = (id) => {
    if (id === "item0") throw new Error("Read failed");
    return orphan.host;
  };
  const warn = vi.fn();
  new HostedItemsGuard([unavailable, kind], { warn }).check();
  expect(kind.removed).toEqual(["item1"]);
  expect(warn.mock.calls).toEqual([
    ["load hosted items: Error: Scan failed"],
    ["hosted item item0: Error: Read failed"],
  ]);
});
