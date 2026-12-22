import { expect, it, vi } from "vitest";
import { ReceiveStructureAnnouncement } from "../../../src/application/build/receiveStructureAnnouncement";
import { InMemoryAnnouncedStructures } from "../../../src/infrastructure/build/persistence/inMemoryAnnouncedStructures";

it("silently ignores rejected messages and stores accepted names", () => {
  const announced = new InMemoryAnnouncedStructures();
  const warn = vi.fn();
  const receive = new ReceiveStructureAnnouncement(announced, { warn });
  receive.execute('{"v":2,"ids":["bad"]}');
  expect(announced.names()).toEqual([]);
  expect(warn).not.toHaveBeenCalled();
  receive.execute('{"v":1,"ids":["a","b"]}');
  expect(announced.names()).toEqual(["a", "b"]);
  expect(warn).not.toHaveBeenCalled();
});

it("keeps the first 400 names and warns once across three batches of 300", () => {
  const announced = new InMemoryAnnouncedStructures();
  const warn = vi.fn();
  const receive = new ReceiveStructureAnnouncement(announced, { warn });
  const sent: string[] = [];
  for (let batch = 0; batch < 3; batch++) {
    const ids = Array.from({ length: 300 }, (_, i) => `pack:${batch}_${i}`);
    sent.push(...ids);
    receive.execute(JSON.stringify({ v: 1, ids }));
    expect(announced.names()).toEqual(sent.slice(0, 400));
    expect(warn).toHaveBeenCalledTimes(batch === 0 ? 0 : 1);
  }
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("400"));
});
