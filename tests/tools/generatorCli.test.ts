import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, input?: unknown) =>
  python.run(
    `import json, sys
from pathlib import Path
from tool_loader import load_tool
cli = load_tool("generator_cli")
${script}`,
    JSON.stringify(input),
  );

it("parses pack and preview paths in either flag order", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.string().filter((path) => !path.startsWith("-")),
      fc.boolean(),
      fc.option(fc.string()),
      async (pack, check, preview) => {
        await run(
          `pack, check, preview = json.load(sys.stdin)
expected = cli.GeneratorArgs(Path(pack), check, Path(preview) if preview is not None else None)
flags = ["--check"] if check else []
item = [] if preview is None else ["--item-preview", preview]
if preview and preview.startswith("-"):
    item = ["--item-preview=" + preview]
for argv in ([pack, *flags, *item], [pack, *item, *flags]):
    assert cli.parse_args(argv) == expected, argv`,
          [pack, check, preview],
        );
      },
    ),
  );
});

it("scales each icon pixel to a four by four square only for a requested preview", async () => {
  const coordinate = fc.integer({ min: 0, max: 63 });
  await fc.assert(
    fc.asyncProperty(coordinate, coordinate, async (x, y) => {
      await run(
        `from unittest.mock import Mock
x, y = json.load(sys.stdin)
outputs = Mock()
args = cli.GeneratorArgs(Path("pack"), False, None)
def icon(u, v):
    assert 0 <= u < 16 and 0 <= v < 16
    return (u, v, 0, 255)
cli.write_item_preview(outputs, args, icon)
outputs.png.assert_not_called()
preview = Path("preview.png")
cli.write_item_preview(outputs, args._replace(item_preview=preview), icon)
outputs.png.assert_called_once()
path, width, height, pixel = outputs.png.call_args.args
assert (path, width, height) == (preview, 64, 64)
assert pixel(x, y) == icon(x // 4, y // 4)`,
        [x, y],
      );
    }),
  );
});

it("exits with status 2 for a missing preview path", async () => {
  await expect(
    run(`import contextlib, io
with contextlib.redirect_stderr(io.StringIO()):
    cli.parse_args(["pack", "--item-preview"])`),
  ).rejects.toThrow("SystemExit: 2");
});
