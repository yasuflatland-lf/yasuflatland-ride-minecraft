"""Shared command line for vehicle and toolbox generators."""

import argparse
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import NamedTuple


class GeneratorArgs(NamedTuple):
    resource_pack: Path
    check: bool
    item_preview: Path | None


def parse_args(argv: Sequence[str], description: str | None = None) -> GeneratorArgs:
    parser = argparse.ArgumentParser(description=description, allow_abbrev=False)
    parser.add_argument("resource_pack", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--item-preview", type=Path, metavar="PATH")
    args = parser.parse_args(argv)
    return GeneratorArgs(args.resource_pack, args.check, args.item_preview)


def write_item_preview(outputs, args: GeneratorArgs, icon: Callable[[int, int], tuple]) -> None:
    if args.item_preview is not None:
        outputs.png(args.item_preview, 64, 64, lambda x, y: icon(x // 4, y // 4))
