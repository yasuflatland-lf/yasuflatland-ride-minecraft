import * as fc from "fast-check";
import { expect, it } from "vitest";
import { decodeCampHost } from "../../../src/application/camp/hostedKind";
import { asFirePitId, type FirePitId } from "../../../src/domain/camp/firePit";
import { TABLE_SPOTS } from "../../../src/domain/camp/spec";
import { asTableId, type TableId } from "../../../src/domain/camp/table";
import {
  decodeHost as decodeSharedHost,
  encodeHost,
  type Host,
} from "../../../src/domain/shared/hosted";
import { asVehicleId, type VehicleId } from "../../../src/domain/shared/ids";
import type { LocalPoint } from "../../../src/domain/shared/tableTop";
import { blockCoordinate, WORLD_EDGE } from "../../support/arbitraries";

const ids = fc.oneof(
  fc.string({ minLength: 1 }),
  fc.tuple(fc.string(), fc.string()).map(([a, b]) => `${a}:\n${b}`),
);
// The saved marker must round-trip exact hundredths at the world edge.
const hundredths = blockCoordinate(WORLD_EDGE * 100).map(
  (value) => value / 100,
);
const hosts: fc.Arbitrary<Host> = fc.oneof(
  fc.constant({ kind: "ground" } as const),
  fc.record({
    kind: fc.constant("vehicle" as const),
    id: ids.map(asVehicleId),
  }),
  fc.record({
    kind: fc.constant("spot" as const),
    hostType: fc.constant("fire_pit" as const),
    id: ids.map(asFirePitId),
    spot: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
  }),
  fc.record({
    kind: fc.constant("top" as const),
    hostType: fc.constant("camp_table" as const),
    id: ids.map(asTableId),
    at: fc.record({ x: hundredths, z: hundredths }),
  }),
);

it("preserves the exact saved marker strings for every current host", () => {
  const golden: [Host, string][] = [
    [{ kind: "ground" }, ""],
    [{ kind: "vehicle", id: asVehicleId("a:b") }, "vehicle:a:b"],
    [
      { kind: "spot", hostType: "fire_pit", id: "a:b", spot: 0 },
      "fire_pit:a:b:0",
    ],
    [
      {
        kind: "top",
        hostType: "camp_table",
        id: "a:b",
        at: { x: -2.346, z: -0 },
      },
      "camp_table:a:b:@-2.35,0",
    ],
    [
      { kind: "top", hostType: "beach_chair", id: "c", at: { x: 0, z: 1.5 } },
      "beach_chair:c:@0,1.5",
    ],
    [
      { kind: "top", hostType: "dining_table", id: "d", at: { x: 3, z: -4 } },
      "dining_table:d:@3,-4",
    ],
  ];
  for (const [host, marker] of golden) expect(encodeHost(host)).toBe(marker);
});

it("round-trips hosts with hundredth coordinates and non-empty ids", async () => {
  await fc.assert(
    fc.property(hosts, (host) => {
      expect(decodeCampHost(encodeHost(host))).toEqual(host);
    }),
  );
  expect(encodeHost({ kind: "ground" })).toBe("");
  expect(decodeCampHost("")).toEqual({ kind: "ground" });
});

it("reserves integer markers only for the supplied spot host types", async () => {
  await fc.assert(
    fc.property(
      fc.stringMatching(/^[a-z_]+$/).filter((type) => type !== "vehicle"),
      ids,
      fc.nat(),
      (hostType, id, spot) => {
        const host: Host = { kind: "spot", hostType, id, spot };
        const marker = `${hostType}:${id}:${spot}`;
        const point = `${hostType}:${id}:@1,2`;
        const options = { spotHostTypes: new Set([hostType]) };
        expect(encodeHost(host)).toBe(marker);
        expect(decodeSharedHost(marker, options)).toEqual(host);
        expect(decodeSharedHost(point, options)).toEqual({ kind: "ground" });
        expect(decodeSharedHost(marker)).toEqual({ kind: "ground" });
        expect(decodeSharedHost(point)).toEqual({
          kind: "top",
          hostType,
          id,
          at: { x: 1, z: 2 },
        });
      },
    ),
  );
});

it("migrates only existing legacy table spots into fresh points", async () => {
  await fc.assert(
    fc.property(
      ids,
      fc.oneof(fc.constantFrom(0, 1, 2, -1), fc.integer()),
      (id, spot) => {
        const host = decodeCampHost(`camp_table:${id}:${spot}`);
        const at = TABLE_SPOTS[spot];
        expect(host).toEqual(
          at
            ? { kind: "top", hostType: "camp_table", id, at }
            : { kind: "ground" },
        );
        if (host.kind === "top" && host.hostType === "camp_table")
          expect(host.at).not.toBe(at);
      },
    ),
  );
});

it("accepts only complete valid markers and never throws for arbitrary strings", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(
        fc.string(),
        fc
          .tuple(fc.constantFrom("camp_table", "fire_pit"), ids, fc.string())
          .map(([kind, id, suffix]) => `${kind}:${id}:${suffix}`),
      ),
      (text) => {
        const host = decodeCampHost(text);
        const separator = text.lastIndexOf(":");
        const prefix = text.slice(0, text.indexOf(":"));
        const id = text.slice(text.indexOf(":") + 1, separator);
        const suffix = text.slice(separator + 1);
        const integer = /^(0|[1-9][0-9]*)$/.exec(suffix);
        const decimal =
          /^@(-?[0-9]+(?:\.[0-9]+)?),(-?[0-9]+(?:\.[0-9]+)?)$/.exec(suffix);
        const validSpot =
          integer?.[0] === suffix && Number.isSafeInteger(Number(suffix));
        const validPoint =
          decimal?.[0] === suffix &&
          Number.isFinite(Number(decimal?.[1])) &&
          Number.isFinite(Number(decimal?.[2]));
        const valid =
          id.length > 0 &&
          ((prefix === "fire_pit" && validSpot) ||
            (prefix !== "fire_pit" && /^[a-z_]+$/.test(prefix) && validPoint) ||
            (prefix === "camp_table" &&
              validSpot &&
              TABLE_SPOTS[Number(suffix)] !== undefined));
        const validVehicle = text.startsWith("vehicle:") && text.length > 8;
        expect(host.kind !== "ground").toBe(Boolean(valid || validVehicle));
      },
    ),
  );
  for (const text of [
    "vehicle:",
    "vehicle",
    "vehicles:a",
    " vehicle:a",
    "camp_table:a:@NaN,1",
    "camp_table:a:@Infinity,0",
    "camp_table::@1,2",
    "camp_table:a:@1",
    "camp_table:a:@1,2\n",
    "camp_table:a:@1e2,0",
    `camp_table:a:@${"9".repeat(400)},0`,
    "fire_pit:a:-1",
    "fire_pit:a:1.5",
    "fire_pit::0",
    "fire_pit:a:0\n",
    "fire_pit:a:9007199254740992",
  ])
    expect(decodeCampHost(text)).toEqual({ kind: "ground" });
});

it("writes finite doubles as decimal coordinates rounded to at most two places", async () => {
  const finite = fc.oneof(
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    fc.constantFrom(-0, -0.001, 1e21, -1e21, Number.MAX_VALUE),
  );
  await fc.assert(
    fc.property(finite, finite, (x, z) => {
      const encoded = encodeHost({
        kind: "top",
        hostType: "camp_table",
        id: asTableId("a"),
        at: { x, z },
      });
      expect(encoded).toMatch(
        /^camp_table:a:@-?[0-9]+(?:\.[0-9]{1,2})?,-?[0-9]+(?:\.[0-9]{1,2})?$/,
      );
      const rounded = (value: number) => Number(value.toFixed(2)) || 0;
      expect(decodeCampHost(encoded)).toEqual({
        kind: "top",
        hostType: "camp_table",
        id: asTableId("a"),
        at: { x: rounded(x), z: rounded(z) },
      });
      expect(encodeHost(decodeCampHost(encoded))).toBe(encoded);
    }),
  );
});

it("preserves all characters after the vehicle prefix", async () => {
  await fc.assert(
    fc.property(ids, (id) => {
      expect(encodeHost({ kind: "vehicle", id: asVehicleId(id) })).toBe(
        `vehicle:${id}`,
      );
      expect(decodeCampHost(`vehicle:${id}`)).toEqual({
        kind: "vehicle",
        id: asVehicleId(id),
      });
    }),
  );
  expect(decodeCampHost("vehicle:a:b\nc")).toEqual({
    kind: "vehicle",
    id: asVehicleId("a:b\nc"),
  });
});

// Frozen pre-refactor codec: saved-marker compatibility must not follow the new implementation.
type OldHost =
  | { readonly kind: "ground" }
  | { readonly kind: "vehicle"; readonly id: VehicleId }
  | { readonly kind: "fire_pit"; readonly id: FirePitId; readonly spot: number }
  | {
      readonly kind: "camp_table";
      readonly id: TableId;
      readonly at: LocalPoint;
    };

// The `s` flag lets `.+` cross newlines, so an id may hold any character and
// the last colon always separates it from the position.
const TABLE_POINT_MARKER =
  /^camp_table:(.+):@(-?[0-9]+(?:\.[0-9]+)?),(-?[0-9]+(?:\.[0-9]+)?)$/s;
const SPOT_MARKER = /^(fire_pit|camp_table):(.+):(0|[1-9][0-9]*)$/s;

// Number#toString switches to exponent notation from 1e21, which the decoder
// does not accept, so the exponent is expanded back into plain digits.
function encodeCoordinate(value: number): string {
  const rounded = Number(value.toFixed(2)).toString();
  const [coefficient, exponent] = rounded.split("e+");
  if (coefficient === undefined || exponent === undefined) return rounded;
  const [whole, fraction = ""] = coefficient.split(".");
  return `${whole}${fraction}${"0".repeat(Number(exponent) - fraction.length)}`;
}

function withoutNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function oldEncodeHost(host: OldHost): string {
  switch (host.kind) {
    case "ground":
      return "";
    case "vehicle":
      return `vehicle:${host.id}`;
    case "fire_pit":
      return `fire_pit:${host.id}:${host.spot}`;
    case "camp_table":
      return `camp_table:${host.id}:@${encodeCoordinate(host.at.x)},${encodeCoordinate(host.at.z)}`;
  }
}

function oldDecodeHost(text: string): OldHost {
  if (text.startsWith("vehicle:") && text.length > "vehicle:".length)
    return { kind: "vehicle", id: asVehicleId(text.slice("vehicle:".length)) };

  const point = TABLE_POINT_MARKER.exec(text);
  if (point) {
    const [, id, rawX, rawZ] = point;
    const x = Number(rawX);
    const z = Number(rawZ);
    if (!id || !Number.isFinite(x) || !Number.isFinite(z))
      return { kind: "ground" };
    return {
      kind: "camp_table",
      id: asTableId(id),
      at: { x: withoutNegativeZero(x), z: withoutNegativeZero(z) },
    };
  }

  const marker = SPOT_MARKER.exec(text);
  if (!marker) return { kind: "ground" };
  const [, kind, id, rawSpot] = marker;
  const spot = Number(rawSpot);
  if (!id || !Number.isSafeInteger(spot)) return { kind: "ground" };
  if (kind === "fire_pit") return { kind, id: asFirePitId(id), spot };
  // A legacy table marker stores an index into TABLE_SPOTS instead of a point.
  const at = TABLE_SPOTS[spot];
  return at
    ? { kind: "camp_table", id: asTableId(id), at: { ...at } }
    : { kind: "ground" };
}

function sharedMeaning(host: OldHost): Host {
  switch (host.kind) {
    case "camp_table":
      return { kind: "top", hostType: "camp_table", id: host.id, at: host.at };
    case "fire_pit":
      return {
        kind: "spot",
        hostType: "fire_pit",
        id: host.id,
        spot: host.spot,
      };
    default:
      return host;
  }
}

it("preserves the meaning and exact bytes of markers written by the old codec", async () => {
  const finite = fc.oneof(
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    fc.constantFrom(-0, -0.001, 1e21, -1e21, Number.MAX_VALUE),
  );
  const oldHosts: fc.Arbitrary<OldHost> = fc.oneof(
    fc.record({
      kind: fc.constant("camp_table" as const),
      id: ids.map(asTableId),
      at: fc.record({ x: finite, z: finite }),
    }),
    fc.record({
      kind: fc.constant("fire_pit" as const),
      id: ids.map(asFirePitId),
      spot: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
    }),
    fc.record({
      kind: fc.constant("vehicle" as const),
      id: ids.map(asVehicleId),
    }),
  );
  await fc.assert(
    fc.property(oldHosts, (host) => {
      const marker = oldEncodeHost(host);
      const decoded = decodeCampHost(marker);
      expect(decoded).toEqual(sharedMeaning(oldDecodeHost(marker)));
      expect(encodeHost(decoded)).toBe(marker);
    }),
  );
});

it("migrates legacy table markers with the same meaning and canonical bytes as the old codec", async () => {
  await fc.assert(
    fc.property(
      ids,
      fc.oneof(fc.constantFrom(0, 1, 2, -1), fc.integer()),
      (id, spot) => {
        const marker = `camp_table:${id}:${spot}`;
        const old = oldDecodeHost(marker);
        const decoded = decodeCampHost(marker);
        expect(decoded).toEqual(sharedMeaning(old));
        expect(encodeHost(decoded)).toBe(oldEncodeHost(old));
      },
    ),
  );
});

it("round-trips top host types without a camp dependency or a legacy resolver", async () => {
  await fc.assert(
    fc.property(
      fc.stringMatching(/^[a-z_]+$/).filter((type) => type !== "vehicle"),
      ids,
      hundredths,
      hundredths,
      (hostType, id, x, z) => {
        const host: Host = { kind: "top", hostType, id, at: { x, z } };
        expect(decodeSharedHost(encodeHost(host))).toEqual(host);
      },
    ),
  );
});

it("rejects invalid top host type prefixes and reserved fire pit point markers", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("top1", "Top", "top-host", "top host", "fire_pit"),
      ids,
      hundredths,
      hundredths,
      (hostType, id, x, z) => {
        expect(decodeCampHost(`${hostType}:${id}:@${x},${z}`)).toEqual({
          kind: "ground",
        });
      },
    ),
  );
});
