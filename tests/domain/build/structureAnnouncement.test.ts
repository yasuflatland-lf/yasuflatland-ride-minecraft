import * as fc from "fast-check";
import { expect, it } from "vitest";
import { parseStructureAnnouncement } from "../../../src/domain/build/placer/announcement";

it("keeps trimmed names in order and skips invalid entries independently", () => {
  expect(
    parseStructureAnnouncement(
      '{"v":1,"ids":["house_pack:cabin","house_pack:barn"]}',
    ),
  ).toEqual(["house_pack:cabin", "house_pack:barn"]);
  expect(parseStructureAnnouncement('{"v":1,"ids":[]}')).toEqual([]);
  expect(
    parseStructureAnnouncement(
      '{"v":1,"ids":[" a ",7,null,"","  ",["x"],{"y":1},"b"],"extra":true}',
    ),
  ).toEqual(["a", "b"]);
  const name = "x".repeat(128);
  expect(
    parseStructureAnnouncement(
      JSON.stringify({ v: 1, ids: [name, `${name}x`, ` ${name} `] }),
    ),
  ).toEqual([name, name]);
});

it.each([
  "",
  "not json",
  "null",
  "[]",
  '"x"',
  "1",
  '{"ids":["a"]}',
  '{"v":2,"ids":["a"]}',
  '{"v":"1","ids":["a"]}',
  '{"v":1,"ids":"a"}',
  '{"v":1}',
])("rejects %j", (message) => {
  expect(parseStructureAnnouncement(message)).toBeUndefined();
});

it("never throws for arbitrary messages", async () => {
  await fc.assert(
    fc.property(fc.string(), (message) => {
      expect(() => parseStructureAnnouncement(message)).not.toThrow();
    }),
  );
});

it("preserves generated structure ids", async () => {
  const id = fc.stringMatching(/^[a-z][a-z0-9_]{0,31}:[a-z0-9_-]{1,64}$/);
  await fc.assert(
    fc.property(fc.array(id), (ids) => {
      expect(parseStructureAnnouncement(JSON.stringify({ v: 1, ids }))).toEqual(
        ids,
      );
    }),
  );
});

it("parses all 10,000 names before the memory limit applies", () => {
  const ids = Array.from({ length: 10000 }, (_, i) => `pack:s${i}`);
  expect(parseStructureAnnouncement(JSON.stringify({ v: 1, ids }))).toEqual(
    ids,
  );
});
