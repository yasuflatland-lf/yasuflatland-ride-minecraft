"""Source swatches for the SUV mode gear."""

from tool_loader import load_tool

palette = load_tool("suv_palette")
ATLAS = load_tool("swatch_atlas").Atlas(
    palette.NAMES, cell=4, inset=1, width=512, height=256, fill=(0, 0, 0, 255))


def uv(color):
    return {face: ATLAS.face(color) for face in ("north", "south", "east", "west", "up", "down")}
