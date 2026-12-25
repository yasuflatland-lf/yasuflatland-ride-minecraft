import { expect, it, vi } from "vitest";
import { readFiles } from "../../app/components/packMaker/readFiles";

it("reads only flagged files, preserves metadata on failure and leaves out the rest", async () => {
  const files = ["a", "b", "c", "d"].map((name, index) => {
    const file = new File([new Uint8Array(index + 1)], name);
    const read = vi.spyOn(file, "arrayBuffer");
    if (name === "c") read.mockRejectedValue(new Error("read failed"));
    else read.mockResolvedValue(new Uint8Array([index + 1]).buffer);
    return file;
  });
  expect(await readFiles(files, [true, false, true])).toEqual([
    { fileName: "a", byteLength: 1, bytes: new Uint8Array([1]) },
    { fileName: "b", byteLength: 2, bytes: new Uint8Array() },
    { fileName: "c", byteLength: 3, bytes: new Uint8Array() },
  ]);
  expect(
    files.map((file) => vi.mocked(file.arrayBuffer).mock.calls.length),
  ).toEqual([1, 0, 1, 0]);
});
