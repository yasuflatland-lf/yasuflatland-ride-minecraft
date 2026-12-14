"""Right-hand-drive dashboard, pedals and door cards (ADRs 0069 and 0106)."""

from functools import cache

from plate_kit import Kit
from tool_loader import load_tool

kit = load_tool("camper_kit")
dash = load_tool("camper_dash")
camper_plates = load_tool("camper_plates")
Material = camper_plates.camper_regions.Material
region_atlas = load_tool("region_atlas")

AREA = "cab"
ALLOCATION = 250
ASSEMBLIES = {"cab_firewall": 2}


@cache
def _pieces() -> tuple[camper_plates.Piece, ...]:
    pieces = []

    def add(material, draw, *args, assembly=None):
        k = Kit()
        draw(k, *args)
        for cube in k.cubes:
            bone = "body_cutout" if 0 in cube.tex.rgba[3::4] else "body"
            pieces.append(camper_plates.Piece(cube, bone, material, assembly))

    images = dash.instrument_images()
    add(Material.DARK_VINYL, dash.shell)
    add(Material.DARK_VINYL, dash.firewall, assembly="cab_firewall")
    add(Material.VINYL, dash.shelf)
    add(Material.VINYL, dash.end_caps)
    add(Material.VINYL, dash.fascia, images)
    add(Material.WOOD, dash.glove_box)
    for x, size, name in ((18.8, 2.85, "QUAD"), (12.7, 3.05, "SPEED")):
        add(Material.GLASS_COAT, dash.instrument, name, images[name], x, 1.95-size/2, size, size, .03)
    add(Material.METAL, dash.instrument, "RADIO", images["RADIO"], -5.8, 1.125, 7.6, 1.65, .03)
    add(Material.GLASS_COAT, dash.instrument, "SMALL", images["SMALL"], dash.BUTTON_X, 0, 5.4, 2.18, 0)
    return tuple(pieces)


def register_regions(registry: region_atlas.RegionRegistry) -> None:
    registry.register(region_atlas.Region("cab DARK19", 1, 1, Material.DARK_LACQUER,
                                          lambda x, y: dash.DARK_LACQUER_PIXEL))
    camper_plates.register(registry, AREA, _pieces())


def build() -> kit.AreaCubes:
    kit.prepare_layout()
    area = camper_plates.emit(kit.REGISTRY, AREA, _pieces())
    body = area["body"]
    body.extend(dash.shelf_edges(kit.box))
    body.extend(dash.end_edges(kit.box))
    # The spine backs the tip of the V. kit.box normally rounds to three decimals.
    core = kit.box(-1, 34.7, dash.windshield_v(1) + .05, 1, dash.CORE_TOP_Y, dash.TOP_Z, "dark_dash")
    core["size"][1] = dash.CORE_TOP_Y - core["origin"][1]
    body.append(core)
    # The column runs in a recessed channel along the chin to the firewall.
    x, y, z = dash.DASH_GEOMETRY.column_entry
    body.append(kit.box(x-.56, y-11, z-.7, x+.56, y, z-.35, "dark_dash", [-30, 0, 0], [x,y,z]))
    for mount in (dash.BUTTON_X - 2.35, dash.BUTTON_X + 2.35):
        body.append(kit.box(mount-.12, y-.12, z-.25, mount+.12, y+.12, z+.3, "chrome"))
    floor = kit.FLOOR
    face = kit.FRONT + 8
    body.append(kit.box(12.5, floor+1, face+.5, 15, floor+3.5, face+1, "black",
                        [-25, 0, 0], [0, floor+1, face+1]))
    body.append(kit.box(8.5, floor+.5, face+1, 10.5, floor+5, face+1.4, "black",
                        [-30, 0, 0], [0, floor+.5, face+1.2]))
    # The arch carve trims the bottom of a single solid-colour plate per door.
    # Keep its narrow faces closed and seat the armrest on the cabin side.
    for side in (-1, 1):
        inner = side * 22.5
        body.append(kit.box(side*22.8, floor, -53, inner, 27, -41, "ivory"))
        body.append(kit.box(inner, 22, -51, side*21.2, 23.4, -43, "ivory"))
    return area
