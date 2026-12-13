"""Named SUV plate colours (sRGB 0-255).

Paint surfaces (body-colour fender and door skin) use only the greys in PAINT_SHADES: the export multiplies
them by the dye tint (one tinted atlas for fifteen dyes) and bakes the khaki atlas as KHAKI * shade / 255.
Every other surface uses a fixed colour below. Paint functions return one of these with alpha 255, or None
for a cut-out texel, so alpha is always 0 or 255 except for GLASS.
"""

# Greys for the paint pass, lightest first. 240 is the lit top of a panel, 140 the darkest shut line; a dye
# multiplied by 140 still reads as the same colour, only darker.
PAINT_SHADES = tuple((value, value, value) for value in (240, 226, 212, 196, 178, 160, 140))
PAINT = {
    "top": PAINT_SHADES[0],  # decks and other faces that look up
    "roll": PAINT_SHADES[1],  # rolled edges between a top and a side
    "side": PAINT_SHADES[2],  # vertical body sides
    "lower": PAINT_SHADES[3],  # lower half of a side, under the shoulder
    "shadow": PAINT_SHADES[4],  # faces turned down or away
    "crease": PAINT_SHADES[5],  # pressed lines
    "seam": PAINT_SHADES[6],  # shut lines and panel gaps
}
KHAKI = (142, 128, 88)

TYRE = (58, 58, 60)
TYRE_DEEP = (28, 28, 30)  # grooves between tread blocks
TYRE_HI = (82, 82, 84)  # rim protector ridge
RIM = (146, 132, 112)  # machined bronze spoke faces
RIM_HI = (190, 174, 150)
RIM_DARK = (48, 48, 50)  # painted gunmetal of the wheel
RIM_DEEP = (20, 20, 22)  # pockets and the barrel behind the spokes
BEADLOCK = (22, 22, 24)
BOLT = (120, 120, 122)
HUB = (70, 70, 72)
FLARE_BLACK = (34, 35, 37)  # flare lip and other black plastic
LINER = (22, 23, 25)  # wheel well liner
HOUSING = (54, 56, 58)  # lamp housing under the fender nose
VENT = (26, 27, 29)
VENT_MESH = (44, 45, 47)
VENT_TRIM = (176, 152, 112)  # bronze outline of the fender vent
DOOR_CARD = (58, 60, 62)
DOOR_CARD_DARK = (38, 40, 42)
DOOR_CARD_HI = (92, 94, 96)
SEAL = (20, 20, 22)
HINGE = (44, 46, 48)
HANDLE = (28, 29, 31)
MIRROR = (30, 31, 33)
MIRROR_GLASS = (150, 170, 185)
CHROME = (196, 200, 204)
CHROME_DARK = (110, 114, 118)
LAMP_BUCKET = (30, 32, 34)

# Lit pass (lamp lenses).
LED = (246, 248, 250)
LED_DIM = (176, 184, 192)
LENS_CLEAR = (210, 218, 226)
LENS_DARK = (70, 76, 84)
AMBER = (236, 124, 34)
AMBER_DIM = (178, 86, 24)

# Door window glass: translucent, the only colour with partial alpha. It goes in the "glass" pass.
GLASS = (52, 62, 72, 100)
