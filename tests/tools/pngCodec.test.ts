import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import sys
sys.path.insert(0, 'tools')
from png_codec import decode_png, encode_png
`;

const side = fc.integer({ min: 1, max: 8 });
const image = fc.tuple(side, side).chain(([w, h]) => {
  const length = w * h * 4;
  return fc
    .uint8Array({ minLength: length, maxLength: length })
    .map((pixels) => `w, h, rgba = ${w}, ${h}, bytes([${pixels.join(",")}])`);
});

it("round-trips RGBA and restores opaque alpha for RGB", async () => {
  await fc.assert(
    fc.property(image, async (data) => {
      await python.run(`${setup}
${data}
assert decode_png(encode_png(w, h, rgba), "t") == (w, h, rgba)
opaque = bytearray(rgba)
opaque[3::4] = bytes([255]) * (w * h)
assert decode_png(encode_png(w, h, rgba, rgb=True), "t") == (w, h, opaque)
`);
    }),
  );
});

it("matches the bytes written by Outputs at each compression level", async () => {
  await fc.assert(
    fc.property(image, fc.integer({ min: -1, max: 9 }), async (data, level) => {
      await python.run(`${setup}
import tempfile
from pathlib import Path
from texture_io import Outputs
${data}
with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "pixels.png"
    for rgb in (True, False):
        Outputs(False).rgba(path, w, h, rgba, rgb=rgb, compress_level=${level})
        assert path.read_bytes() == encode_png(w, h, rgba, rgb=rgb, compress_level=${level})
`);
    }),
  );
});

it("names the image when IDAT is truncated", async () => {
  await expect(
    python.run(`${setup}
data = encode_png(1, 1, bytes(4))
decode_png(data[:data.index(b"IDAT") + 5], "broken.png")
`),
  ).rejects.toThrow("ValueError: broken.png");
});

it("rejects a 16-bit header", async () => {
  await expect(
    python.run(`${setup}
data = bytearray(encode_png(1, 1, bytes(4)))
data[24] = 16
decode_png(data, "deep.png")
`),
  ).rejects.toThrow("ValueError: deep.png: only 8-bit RGB/RGBA");
});
