BLACK, TRIM, RUBBER = (17, 19, 22), (38, 41, 45), (27, 29, 32)
STEEL, EDGE, RED = (140, 150, 156), (86, 93, 99), (192, 62, 41)
HIDE, PIPING, SHADOW = (73, 76, 80), (112, 114, 116), (49, 52, 56)


class Part:
    def __init__(self, kit, name, assembly=None):
        self.name = name
        self.kit = kit.assembly(assembly or "interior_" + name)

    def solid(self, color):
        return self.kit.region(f"interior_{self.name}.solid." + "_".join(map(str, color)))

    def panel(self, key, points, ink, res=3):
        paint = ink if callable(ink) else lambda p: ink
        self.kit.flat(points, paint, margin=0, region=f"interior.{self.name}.{key}", res=res)

    def shell(self, key, x0, x1, profile, inks, cap):
        a, b = ([(x, y, z) for z, y in profile] for x in (x0, x1))
        self.panel(key + "L", a, cap)
        if x1 != 0:  # The bench halves meet without a centre cap.
            self.panel(key + "R", b, cap)
        for i, ink in enumerate(inks):
            if ink is None:  # The tunnel already closes the lid.
                continue
            j = (i + 1) % len(a)
            self.panel(key + str(i), [a[i], b[i], b[j], a[j]], ink)
