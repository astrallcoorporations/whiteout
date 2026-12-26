"""Resort pieces: one 1024 atlas and the meshes that use it.

  blender -b --factory-startup -P tools/bake/props.py -- [atlas] [resort] or one piece by name

Colour in the game = atlas rgb x vertex colour. Vertex colour is a tint times baked occlusion. Atlas alpha = roughness.
  resort: cabin, cabin_glow, cabin_far, banner, gate, arch      lifts: lift_tower, gondola, balloon      still to make: alpine_ski
"""
import sys, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector

N = 1024
# cell: x, y from the top left, width, height in pixels, and the metres it stands for
CELLS = dict(
    ski=(0, 0, 112, 1024, .13, 1.80), banner=(112, 0, 128, 640, .9, 4.0), door=(112, 640, 128, 192, 1.2, 2.1), glow=(112, 832, 128, 192, 1.1, 1.5),
    logs=(240, 0, 512, 256, 6.4, 2.4), stone=(752, 0, 272, 256, 2.6, 2.45), word=(240, 256, 784, 112, 7, 1), planks=(240, 368, 256, 256, 2.4, 2.4),
    car=(496, 368, 256, 256, 2.2, 2.2), steel=(752, 368, 272, 256, 3, 2.8), snow=(240, 624, 200, 200, 5, 5), wicker=(440, 624, 200, 200, 1.4, 1.4),
    panel=(640, 624, 192, 192, 1, 1), plain=(832, 624, 192, 192, 1, 1), fabric=(240, 824, 200, 200, 3, 3), dark=(440, 824, 200, 200, 1, 1),
    concrete=(640, 824, 384, 200, 3.8, 2),
)

# ------------------------------------------------------------------ the name and the peak (same shapes as src/ui/Wordmark.tsx)
PEAK = ('M635 58L960 448L884 522L622 190L628 152L606 190L388 424L346 368Q250 450 218 508L212 478L40 532L186 458L332 300L410 356Z'
        'M957 348L1104 452L1210 538L1104 534L990 430L960 428L930 382Z'
        'M668 274C650 306 616 326 613 360Q612 388 620 410C638 380 676 372 680 342L696 304Z')
_A, _L = 'M0 100L29 0H57L86 100H59L43.5 31L27 100Z', 'M0 0H26V79H63V100H0Z'
WORD = [('M0 0H78V21H52V100H26V21H0Z', 0), (_A, 123), (_L, 263),
        ('M28 0H52A28 28 0 0 1 80 28V72A28 28 0 0 1 52 100H28A28 28 0 0 1 0 72V28A28 28 0 0 1 28 0Z'
         'M34 21A8 8 0 0 0 26 29V71A8 8 0 0 0 34 79H46A8 8 0 0 0 54 71V29A8 8 0 0 0 46 21Z', 377),
        ('M0 0H25L48 58V0H72V100H48L25 42V100H0Z', 515), ('M0 0H63V21H26V41H55V61H26V100H0Z', 653), (_A, 764), (_L, 905), (_L, 1022)]


def loops(d):
    """Path data to closed polylines."""
    out, cur, p = [], [], np.zeros(2)
    for c, a in re.findall(r'([MLHVQCAZ])([^MLHVQCAZ]*)', d):
        a = [float(q) for q in re.findall(r'-?[\d.]+', a)]
        t = np.linspace(0, 1, 13)[1:, None]
        if c == 'M':
            cur = [np.array(a)]
        elif c in 'LHV':
            cur.append(np.array(a if c == 'L' else [a[0], p[1]] if c == 'H' else [p[0], a[0]]))
        elif c == 'Q':
            q, e = np.array(a[:2]), np.array(a[2:])
            cur += list((1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * e)
        elif c == 'C':
            q, w, e = np.array(a[:2]), np.array(a[2:4]), np.array(a[4:])
            cur += list((1 - t) ** 3 * p + 3 * t * (1 - t) ** 2 * q + 3 * t * t * (1 - t) * w + t ** 3 * e)
        elif c == 'A':                                   # all of them are quarter circles
            e = np.array(a[5:])
            h = (e - p) / 2
            o = (p + e) / 2 + np.array([-h[1], h[0]]) * (1 if a[4] else -1)
            s, k = p - o, (1 if a[4] else -1)
            an = t * math.pi / 2 * k
            cur += list(o + s * np.cos(an) + np.array([-s[1], s[0]]) * np.sin(an))
        elif c == 'Z':
            out.append(np.array(cur))
        p = cur[-1]
    return out


def fill(w, h, polys, ss=4):
    """Coverage of polygons in pixels, y down. Every item is a list of loops that cut each other out."""
    y, x = np.meshgrid((np.arange(h * ss) + .5) / ss, (np.arange(w * ss) + .5) / ss, indexing='ij')
    all_ = np.zeros(x.shape, bool)
    for group in polys:
        inside = np.zeros(x.shape, bool)
        for g in group:
            for a, b in zip(g, np.roll(g, -1, 0)):
                if a[1] != b[1]:
                    inside ^= ((a[1] > y) != (b[1] > y)) & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
        all_ |= inside
    return all_.reshape(h, ss, w, ss).mean((1, 3)).astype(np.float32)


def peak(cx, cy, width):
    """The peak centred on cx, cy."""
    k = width / 1170
    return [[(g - [625, 297]) * k + [cx, cy]] for g in loops(PEAK)]


def word(x, y, height, squeeze=1.0):
    """The name, its top left at x, y. Slanted like the logo. It is 11.1 x its height wide."""
    k = height / 100
    out = []
    for d, at in WORD:
        out.append([np.stack([(g[:, 0] + at + .22 * (100 - g[:, 1])) * k * squeeze + x, g[:, 1] * k + y], -1) for g in loops(d)])
    return out


# ------------------------------------------------------------------ atlas
def atlas():
    rgb, rough = np.zeros((N, N, 3), np.float32), np.full((N, N), .8, np.float32)
    lin = lambda *c: to_linear(np.array(c, np.float32) / 255)
    mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]

    def put(name, c, r):
        x, y, w, h = CELLS[name][:4]
        rgb[y:y + h, x:x + w] = np.clip(c, 0, 1)
        rough[y:y + h, x:x + w] = r

    def grid(name):
        w, h = CELLS[name][2:4]
        y, x = np.meshgrid(np.arange(h) + .5, np.arange(w) + .5, indexing='ij')
        return w, h, y, x

    r = np.random.default_rng(3)
    # logs: eight of them, each round, with grain, checks and dark gaps
    w, h, y, x = grid('logs')
    k = (y // 32).astype(int)
    f = (y % 32) / 32
    grain = band_noise((h, w), 1.5, 5, 1, stretch=[1, 26]) * .5 + band_noise((h, w), 4, 14, 2, stretch=[1, 12]) * .5
    tone = r.uniform(.68, 1.22, 8)[k] * (1 + .10 * band_noise((h, w), 60, 160, 4, stretch=[2, 1]))
    c = mix(lin(96, 60, 36)[None, None], lin(168, 112, 66)[None, None], .5 + .32 * grain) * tone[..., None]
    c *= (.30 + .95 * np.sqrt(np.clip(1 - (2 * f - .92) ** 2, 0, 1)))[..., None]
    c *= (1 - .55 * (band_noise((h, w), 1.5, 4, 5, stretch=[1, 40]) > 2.0))[..., None]
    gap = smooth(.90, .985, f) + smooth(.05, .0, f)
    c = mix(c, lin(26, 18, 13)[None, None], gap * .95)
    c = mix(c, lin(222, 226, 236)[None, None], smooth(.22, .08, f) * smooth(.5, 1.6, band_noise((h, w), 12, 50, 6, stretch=[1, 3])) * .8)
    put('logs', c, .82)
    # rubble masonry
    w, h, y, x = grid('stone')
    f1, f2, who = worley(272, 8, 9)
    f1, f2, who = f1[:h], f2[:h], who[:h]
    tone = r.uniform(.5, 1.25, 64)[who]
    hue = r.random(64)[who]
    nz = band_noise((272, 272), 2, 9, 10)[:h] * .5 + band_noise((272, 272), 8, 40, 11)[:h] * .5
    c = mix(lin(98, 92, 86)[None, None], lin(126, 108, 88)[None, None], hue) * (tone * (1 + .22 * nz))[..., None]
    c *= (.45 + .55 * smooth(.02, .30, f2 - f1))[..., None]
    c = mix(lin(60, 56, 52)[None, None] + 0 * c, c, smooth(.03, .10, f2 - f1))
    put('stone', c, .9)
    # boards
    w, h, y, x = grid('planks')
    k, f = (x // 32).astype(int), (x % 32) / 32
    grain = band_noise((h, w), 1.5, 5, 21, stretch=[26, 1]) * .5 + band_noise((h, w), 4, 14, 22, stretch=[10, 1]) * .5
    c = mix(lin(74, 46, 28)[None, None], lin(128, 82, 48)[None, None], .5 + .33 * grain) * r.uniform(.7, 1.2, 8)[k][..., None]
    c *= (.18 + .82 * smooth(.0, .07, f) * smooth(1, .93, f))[..., None]
    put('planks', c, .8)
    # a lit window: a warm room, curtains, glazing bars
    w, h, y, x = grid('glow')
    u, v = x / w, y / h
    lamp = np.exp(-((u - .56) ** 2 / .10 + (v - .34) ** 2 / .13))
    c = lin(255, 150, 54)[None, None] * (.30 + .55 * (1 - v))[..., None] + lin(255, 214, 140)[None, None] * (lamp * .85)[..., None]
    room = band_noise((h, w), 14, 60, 31)
    c *= (1 - .35 * smooth(.55, .8, v) * smooth(-.2, .6, room))[..., None]
    cur = smooth(.30 + .10 * v, .20 + .10 * v, u) + smooth(.70 - .10 * v, .80 - .10 * v, u)
    c = mix(c, lin(255, 186, 104)[None, None] * (.42 + .16 * np.sin(u * 95 + v * 2))[..., None], cur * .85)
    bar = np.maximum(smooth(.030, .018, np.abs(u - .5)), np.maximum(smooth(.020, .012, np.abs(v - .335)), smooth(.020, .012, np.abs(v - .67))))
    edge = np.maximum(smooth(.055, .035, np.minimum(u, 1 - u)), smooth(.036, .022, np.minimum(v, 1 - v)))
    c = mix(c, lin(52, 32, 20)[None, None], np.maximum(bar, edge))
    put('glow', c, np.where(np.maximum(bar, edge) > .5, .7, .15))
    # front door
    w, h, y, x = grid('door')
    k, f = (x // 21.4).astype(int), (x % 21.4) / 21.4
    grain = band_noise((h, w), 1.5, 5, 41, stretch=[24, 1])
    c = mix(lin(84, 44, 24)[None, None], lin(132, 74, 40)[None, None], .5 + .3 * grain) * (.3 + .7 * smooth(0, .12, f) * smooth(1, .88, f))[..., None]
    fr = np.maximum(smooth(10, 8, np.minimum(x, w - x)), smooth(10, 8, y))
    c = mix(c, lin(60, 38, 24)[None, None] * (1 + .2 * grain[..., None]), fr)
    lite = smooth(26, 28, x) * smooth(102, 100, x) * smooth(30, 32, y) * smooth(84, 82, y) * (np.abs(x - 64) > 2) * (np.abs(y - 57) > 2)
    c = mix(c, lin(255, 178, 86)[None, None] * (1.05 - .3 * np.abs(y / 57 - 1))[..., None], lite)
    c = mix(c, lin(196, 178, 140)[None, None], smooth(4, 2.6, np.hypot(x - 104, y - 112)))
    put('door', c, .7)
    # flag
    w, h, y, x = grid('banner')
    weave = band_noise((h, w), 1.2, 3, 51) * .02 + band_noise((h, w), 30, 120, 52) * .05
    c = mix(lin(14, 28, 62)[None, None], lin(30, 58, 112)[None, None], .25 + .5 * smooth(h * .5, h, y + 20 * weave)) * (1 + weave)[..., None]
    ridge = lambda base, amp, seed: base - amp * np.maximum(np.interp(np.arange(w), np.linspace(0, w, 9), np.random.default_rng(seed).random(9)), 0)
    c = mix(c, lin(52, 92, 156)[None, None], smooth(0, 1.5, y - ridge(604, 60, 2)[None] - 3 * band_noise((h, w), 3, 12, 53)))
    c = mix(c, lin(226, 232, 242)[None, None], smooth(0, 1.5, y - ridge(632, 40, 5)[None] - 3 * band_noise((h, w), 3, 12, 54)))
    ink = fill(w, h, peak(64, 142, 90))
    # the name runs up the flag
    t = fill(h, w, word(0, 0, 31))[:, :h]
    t = np.rot90(np.roll(np.roll(t, 47, 0), 98, 1))[:h, :w]
    ink = np.maximum(ink, t)
    put('banner', mix(c, lin(240, 243, 248)[None, None], ink), .72)
    # beam of the arch
    w, h, y, x = grid('word')
    sh = band_noise((h, w), 2, 5, 61) * .015 + band_noise((h, w), 20, 90, 62) * .05
    c = lin(196, 24, 26)[None, None] * (1 + sh)[..., None]
    ink = np.maximum(fill(w, h, peak(92, 54, 120)), fill(w, h, word(178, 34, 46)))
    ink = np.maximum(ink, fill(w, h, peak(736, 54, 84)))
    put('word', mix(c, lin(244, 244, 246)[None, None], ink), .5)
    # gondola: one side of the car, 2.2 m
    w, h, y, x = grid('car')
    u, v = x / w, y / h
    c = lin(190, 22, 24)[None, None] * (1.05 - .25 * v + .02 * band_noise((h, w), 20, 80, 71))[..., None]
    box = lambda x0, y0, x1, y1, q: smooth(1.2, -1.2, np.hypot(np.maximum(np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + q, 0), np.maximum(np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + q, 0)) - q)
    glass = np.maximum(box(18, 26, 123, 150, 14), box(133, 26, 238, 150, 14))
    seal = np.maximum(box(13, 21, 126, 155, 17), box(130, 21, 243, 155, 17))
    sky = mix(lin(22, 34, 52)[None, None], lin(120, 154, 196)[None, None], smooth(.62, .08, v + .22 * u) * .8)
    sky = mix(sky, lin(235, 214, 190)[None, None], smooth(.03, .0, np.abs((u * 1.0 + v * .8) % .55 - .30) - .035) * .22)
    c = mix(c, lin(18, 18, 20)[None, None], seal)
    c = mix(c, sky, glass)
    c = mix(c, lin(40, 8, 8)[None, None], smooth(1.6, .8, np.abs(x - 128)) * (1 - seal))
    c = mix(c, lin(28, 28, 30)[None, None], smooth(232, 234, y) + smooth(9, 7, y))
    c = mix(c, lin(226, 228, 232)[None, None], smooth(3.2, 2.2, np.abs(y - 222)))
    c = mix(c, lin(244, 244, 246)[None, None], fill(w, h, peak(66, 188, 74)) + fill(w, h, word(136, 182, 9.6)))
    put('car', c, np.where(glass > .5, .08, np.where(seal > .5, .6, .32)))
    # galvanised steel, streaked
    w, h, y, x = grid('steel')
    sp = band_noise((h, w), 4, 16, 81) * .05 + band_noise((h, w), 2, 9, 82, stretch=[14, 1]) * .05 + band_noise((h, w), 40, 160, 83) * .06
    put('steel', lin(150, 155, 162)[None, None] * (1 + sp)[..., None], np.clip(.48 - sp, .3, .7))
    # snow, barely marked, tint it blue in the shade with the light
    w, h, y, x = grid('snow')
    put('snow', lin(236, 240, 247)[None, None] * (1 + .018 * band_noise((h, w), 2, 6, 91) + .022 * band_noise((h, w), 16, 70, 92))[..., None], .82)
    # wicker
    w, h, y, x = grid('wicker')
    i, j = (x // 10).astype(int), (y // 5).astype(int)
    over = (i + j) % 2
    c = lin(146, 96, 50)[None, None] * (.35 + .75 * np.sin((y % 5) / 5 * math.pi) * (.45 + .55 * np.where(over, np.sin((x % 10) / 10 * math.pi), .4)))[..., None]
    put('wicker', c * (1 + .12 * band_noise((h, w), 3, 30, 95))[..., None], .75)
    # gate panel
    w, h, y, x = grid('panel')
    c = lin(204, 26, 28)[None, None] * (1 + .04 * band_noise((h, w), 20, 90, 101))[..., None]
    c = mix(c, lin(244, 244, 246)[None, None], fill(w, h, peak(96, 88, 140)) + smooth(172, 174, y) + smooth(12, 10, y))
    put('panel', c, .6)
    put('plain', np.ones((192, 192, 3)) * .9 * (1 + .02 * band_noise((192, 192), 2, 40, 111))[..., None], .42)
    # cloth with seams and soft creases
    w, h, y, x = grid('fabric')
    cr = band_noise((h, w), 10, 50, 121, stretch=[1, 3])
    c = np.ones((h, w, 3)) * .88 * (1 + .05 * cr + .02 * band_noise((h, w), 1.5, 3, 122))[..., None]
    c *= (1 - .22 * smooth(1.6, .6, np.abs(y % 100 - 50)))[..., None]
    put('fabric', c, .5)
    put('dark', lin(38, 38, 41)[None, None] * (1 + .12 * band_noise((200, 200), 2, 20, 131))[..., None], .62)
    w, h, y, x = grid('concrete')
    c = lin(142, 138, 132)[None, None] * (1 + .10 * band_noise((h, w), 3, 14, 141) + .12 * band_noise((h, w), 30, 150, 142))[..., None]
    put('concrete', c, .92)
    # top of the ski, tip at the top: blue, a white range, blue under the boot, white tail
    w, h, y, x = grid('ski')
    n1, n2 = band_noise((h, w), 2, 7, 151), band_noise((h, w), 10, 60, 152)
    c = mix(lin(18, 38, 88)[None, None], lin(44, 88, 160)[None, None], .45 + .06 * n1 + .22 * n2)
    def jag(knots, seed):
        a = np.interp(np.arange(w), np.linspace(0, w, len(knots)), knots)
        q = np.random.default_rng(seed)
        for m, amp in ((9, 16), (19, 8), (40, 4)):
            a = a + np.interp(np.arange(w), np.linspace(0, w, m), q.normal(0, amp, m))
        return a[None]
    white, blue = lin(232, 236, 244)[None, None], lin(70, 116, 182)[None, None]
    snow1 = smooth(-1, 1, y - jag([300, 262, 176, 214, 158], 1)) * smooth(1, -1, y - jag([392, 402, 340, 378, 330], 2))
    snow2 = smooth(-1, 1, y - jag([700, 742, 690, 724, 664], 3))
    for s_, seed in ((snow1, 11), (snow2, 12)):
        c = mix(c, white, s_)
        rock = smooth(.35, .75, band_noise((h, w), 6, 30, seed, stretch=[.55, 1]) + .12 * n1) * s_
        c = mix(c, blue * (1 + .1 * n1)[..., None], rock * .62)
    c = mix(c, blue, smooth(1.1, 1.7, .5 * n1 + n2) * smooth(880, 990, y) * .8)
    c = mix(c, white, fill(w, h, peak(56, 112, 78)))
    c = mix(c, lin(14, 20, 38)[None, None], smooth(5, 3.4, np.minimum(x, w - x)))
    put('ski', c, .24)
    save_png(os.path.join(ASSETS, 'alpine_props_color.png'), np.concatenate([to_srgb(rgb), rough[..., None]], -1))
    print('  alpine_props_color', N)


# ------------------------------------------------------------------ mesh kit (Z up, front at -Y)
V = lambda *a: np.array(a, np.float64)


class Kit:
    def __init__(self, name):
        self.name, self.p, self.n, self.u, self.c = name, [], [], [], []

    def uv(self, cell, s, t):
        """Metres from the lower left of a cell to atlas uv, kept half a pixel inside."""
        x, y, w, h, mw, mh = CELLS[cell]
        a = np.clip(np.asarray(s, float) / mw, 0, 1) * (w - 2) + x + 1
        b = np.clip(np.asarray(t, float) / mh, 0, 1) * (h - 2) + (N - y - h) + 1
        return np.stack([a, b], -1) / N

    def tris(self, p, uv, col=(1, 1, 1), n=None):
        """p, uv: M x 3 corners."""
        p = np.asarray(p, float).reshape(-1, 3, 3)
        if n is None:
            f = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
            n = np.repeat(f[:, None], 3, 1)
        self.p.append(p), self.n.append(np.asarray(n).reshape(-1, 3, 3)), self.u.append(np.asarray(uv).reshape(-1, 3, 2))
        self.c.append(np.broadcast_to(np.asarray(col, float).reshape(-1, 1, 3) if np.ndim(col) < 3 else col, p.shape).copy())

    def poly(self, p, uv, col=(1, 1, 1)):
        i = [q for k in range(1, len(p) - 1) for q in (0, k, k + 1)]
        self.tris(np.asarray(p)[i], np.asarray(uv)[i], col)

    def panel(self, o, a, b, w, h, cell, col=(1, 1, 1), clip=(), at=(0, 0), fit=False):
        """A flat wall w along a, h along b, tiled with a cell. clip: (nx, ny, d) keeps nx s + ny t <= d."""
        o, a, b = V(*o), V(*a), V(*b)
        mw, mh = CELLS[cell][4:]
        if fit:
            self.poly([o, o + a * w, o + a * w + b * h, o + b * h], self.uv(cell, [0, mw, mw, 0], [0, 0, mh, mh]), col)
            return
        cuts = lambda l, m, z: np.unique(np.concatenate([[0, l], np.arange(1, 40) * m - z]).clip(0, l))
        S, T = cuts(w, mw, at[0]), cuts(h, mh, at[1])
        for s0, s1 in zip(S, S[1:]):
            for t0, t1 in zip(T, T[1:]):
                q = [V(s0, t0), V(s1, t0), V(s1, t1), V(s0, t1)]
                for nx, ny, d in clip:
                    e = [nx * z[0] + ny * z[1] - d for z in q]
                    z = []
                    for i in range(len(q)):
                        j = (i + 1) % len(q)
                        if e[i] <= 1e-9:
                            z.append(q[i])
                        if (e[i] < -1e-9) != (e[j] < -1e-9) and abs(e[i] - e[j]) > 1e-9 and e[i] * e[j] < 0:
                            z.append(q[i] + (q[j] - q[i]) * e[i] / (e[i] - e[j]))
                    q = z
                    if len(q) < 3:
                        break
                if len(q) < 3:
                    continue
                q = np.array(q)
                bs, bt = np.floor((s0 + at[0]) / mw + 1e-6) * mw - at[0], np.floor((t0 + at[1]) / mh + 1e-6) * mh - at[1]
                self.poly([o + a * z[0] + b * z[1] for z in q], self.uv(cell, q[:, 0] - bs, q[:, 1] - bt), col)

    def box(self, c, size, cell, col=(1, 1, 1), skip='', basis=None, along=0):
        """A box round c. skip: any of xXyYzZ. along: the axis the grain runs on. A side longer than the cell is squeezed into it."""
        B = np.eye(3) if basis is None else np.array(basis, float)
        c, s = V(*c), np.array(size, float) / 2
        mw, mh = CELLS[cell][4:]
        for ax in range(3):
            for sg, nm in ((-1, 'xyz'[ax]), (1, 'XYZ'[ax])):
                if nm in skip:
                    continue
                i, j = (ax + 1) % 3, (ax + 2) % 3
                if sg < 0:
                    i, j = j, i
                d = [np.zeros(3) for _ in range(4)]
                for q, (a, b) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
                    d[q][ax], d[q][i], d[q][j] = sg * s[ax], a * s[i], b * s[j]
                l = [(0, 0), (2 * s[i], 0), (2 * s[i], 2 * s[j]), (0, 2 * s[j])]
                if j == along and cell != 'planks' or i == along and cell == 'planks':
                    l = [(b, a) for a, b in l]
                self.poly([c + B.T @ q for q in d], self.uv(cell, [min(a, mw) for a, b in l], [min(b, mh) for a, b in l]), col)

    def sheet(self, P, cell, S=None, T=None, col=(1, 1, 1), loop=False, ends=(False, False), flip=False, uv=None, crease=None):
        """A smooth surface through rows of points. loop: the last column joins the first. ends: close the first or last row."""
        P = np.asarray(P, float)
        r, k = P.shape[:2]
        if loop:
            P = np.concatenate([P, P[:, :1]], 1)
        m = P.shape[1]
        if uv is None:
            mw, mh = CELLS[cell][4:]
            S = np.linspace(0, mw, m) if S is None else S
            T = np.linspace(0, mh, r) if T is None else T
            uv = self.uv(cell, np.broadcast_to(np.asarray(S), (r, m)), np.broadcast_to(np.asarray(T)[:, None] if np.ndim(T) == 1 else T, (r, m)))
        i, j = np.meshgrid(np.arange(r - 1), np.arange(m - 1), indexing='ij')
        i, j = i.ravel(), j.ravel()
        q = np.stack([i * m + j, i * m + j + 1, (i + 1) * m + j + 1, i * m + j, (i + 1) * m + j + 1, (i + 1) * m + j], -1).reshape(-1, 3)
        if flip:
            q = q[:, ::-1]
        X = P.reshape(-1, 3)
        fn = np.cross(X[q[:, 1]] - X[q[:, 0]], X[q[:, 2]] - X[q[:, 0]])
        q, fn = q[np.linalg.norm(fn, axis=1) > 1e-10], fn[np.linalg.norm(fn, axis=1) > 1e-10]
        _, w = np.unique(np.round(X, 5), axis=0, return_inverse=True)
        w = w.ravel()
        n = np.zeros((w.max() + 1, 3))
        for a in range(3):
            np.add.at(n, w[q[:, a]], fn)
        n = unit(n)[w]
        cc = np.asarray(col, float)
        self.tris(X[q], uv.reshape(-1, 2)[q], cc.reshape(-1, 3)[q] if cc.ndim == 3 else cc, n[q])
        for e, row, up in ((ends[0], P[0], False), (ends[1], P[-1], True)):
            if e:
                p = row[:k] if up != flip else row[:k][::-1]
                l = p - p.mean(0)
                a = unit(l[0])
                b = np.cross(unit(np.cross(p[1] - p[0], p[2] - p[0]) + 1e-12), a)
                self.poly(p, self.uv(cell, l @ a + .5, l @ b + .5), cc if cc.ndim == 1 else cc.reshape(-1, 3)[0])

    def tube(self, path, rad, sides, cell, col=(1, 1, 1), ends=(False, False), T=None, squash=None, spin=0):
        """A round bar along a path."""
        path = np.asarray(path, float)
        rad = np.broadcast_to(rad, len(path))
        t = unit(np.gradient(path, axis=0))
        ref = V(0, 0, 1) if abs(t[:, 2]).max() < .9 else V(0, 1, 0) if abs(t[:, 1]).max() < .9 else V(1, 0, 0)
        a = unit(np.cross(t, ref))
        b = np.cross(t, a)
        an = np.arange(sides) / sides * 2 * math.pi + spin
        P = path[:, None] + rad[:, None, None] * (a[:, None] * np.cos(an)[None, :, None] + b[:, None] * np.sin(an)[None, :, None])
        if T is None:
            T = np.minimum(np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]), CELLS[cell][5])
        self.sheet(P, cell, T=T, col=col, loop=True, ends=ends)

    def count(self):
        return sum(len(p) for p in self.p)

    def write(self, ao=1.0, reach=3.0, ground=True, most=None):
        p, n, u, c = [np.concatenate(a) for a in (self.p, self.n, self.u, self.c)]
        if ao:
            c = c * (1 - ao * (1 - occlusion(p, n, reach, ground)))[..., None]
        s = lambda a: a.reshape(-1, a.shape[-1])
        write_glb(os.path.join(ASSETS, self.name + '.glb'), self.name, *weld(s(p), s(n), s(u), s(c), 3))
        if most and len(p) > most:
            print('  OVER BUDGET', self.name, len(p), '>', most)


def occlusion(p, n, reach, ground, rays=72):
    """How much sky each corner sees, looked at a little inside its triangle so that big walls are not judged by their joints."""
    v = [Vector(q) for q in p.reshape(-1, 3)]
    f = [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(p))]
    if ground:
        k = len(v)
        v += [Vector(q) for q in ((-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0))]
        f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    tree = BVHTree.FromPolygons(v, f, all_triangles=True)
    r = np.random.default_rng(1)
    z = r.random(rays) ** .5
    an = np.arange(rays) * 2.39996
    s = np.sqrt(1 - z * z)
    dirs = np.stack([s * np.cos(an), s * np.sin(an), z], -1)
    mid = p.mean(1, keepdims=True)
    d = mid - p
    l = np.linalg.norm(d, axis=-1, keepdims=True)
    q = p + d * np.minimum(.30, .35 / np.maximum(l, 1e-6)) + n * .012
    key = np.concatenate([np.round(p, 3), np.round(n, 2)], -1).reshape(-1, 6)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    q, n = q.reshape(-1, 3), n.reshape(-1, 3)
    out = np.zeros(len(q))
    for i in range(len(q)):
        w = n[i]
        a = unit(np.cross(w, V(0, 0, 1) if abs(w[2]) < .9 else V(1, 0, 0)))
        D = dirs @ np.stack([a, np.cross(w, a), w])
        o = Vector(q[i])
        for k in D:
            h = tree.ray_cast(o, Vector(k), reach)[3]
            out[i] += 1 if h is None else (h / reach) ** .7
    out /= rays
    inv = inv.ravel()
    out = (np.bincount(inv, out) / np.bincount(inv))[inv]
    return np.clip(out, .12, 1).reshape(p.shape[:2])


def rough_line(n, amp, seed, step=3):
    """Smooth random numbers."""
    k = max(2, n // step + 1)
    a = np.random.default_rng(seed).normal(0, amp, k + 3)
    x = np.linspace(0, k, n)
    i = x.astype(int)
    f = smooth(0, 1, x - i)
    return a[i] * (1 - f) + a[i + 1] * f



# ------------------------------------------------------------------ the pieces
WOOD, TRIM = (1, 1, 1), (.62, .58, .55)


def cabin():
    """A log chalet: 9.6 x 8 m of logs on a stone base, the gable and the balcony to the front."""
    k, g = Kit('cabin'), Kit('cabin_glow')
    hw, hd, z0, ze, zr = 4.8, 4.0, 1.15, 4.9, 8.5
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
    slope = (zr - ze) / hw
    # stone base, a little wider, going into the ground
    for o, a, w in (((-hw - .28, -hd - .28, -.6), X, 2 * hw + .56), ((hw + .28, -hd - .28, -.6), Y, 2 * hd + .56),
                    ((hw + .28, hd + .28, -.6), -X, 2 * hw + .56), ((-hw - .28, hd + .28, -.6), -Y, 2 * hd + .56)):
        k.panel(o, a, Z, w, z0 + .6, 'stone')
    k.panel((-hw - .28, -hd - .28, z0), X, Y, 2 * hw + .56, 2 * hd + .56, 'snow', fit=True)
    # log walls
    roof = [(-slope, 1, ze - z0), (slope, 1, ze - z0 + slope * 2 * hw)]
    for o, a in (((-hw, -hd, z0), X), ((hw, hd, z0), -X)):
        k.panel(o, a, Z, 2 * hw, zr - z0, 'logs', clip=roof, at=(.7, 0))
    for o, a in (((hw, -hd, z0), Y), ((-hw, hd, z0), -Y)):
        k.panel(o, a, Z, 2 * hd, ze - z0, 'logs', at=(1.9, .15))
    # crossed log ends at the corners
    for sx in (-1, 1):
        for sy in (-1, 1):
            for z, h in ((z0 + 1.2, 2.4), (z0 + 3.05, 1.3)):
                k.box((sx * (hw + .19), sy * (hd - .14), z), (.40, .27, h), 'logs', (.92, .9, .88), skip='zZx' if sx > 0 else 'zZX')
                k.box((sx * (hw - .14), sy * (hd + .19), z), (.27, .40, h), 'logs', (.92, .9, .88), skip='zZy' if sy > 0 else 'zZY', along=1)
    # roof boards, and the boards along its edges
    ox, y0, y1, th = 1.15, -hd - 2.1, hd + 1.0, .16
    xe, zee = hw + ox, ze - ox * slope
    L = math.hypot(xe, zr - zee)
    for sx in (-1, 1):
        up = V(-sx * xe, 0, zr - zee) / L
        nn = V(sx * (zr - zee), 0, xe) / L
        lo = V(sx * xe, 0, zee)
        k.panel(lo + Y * (y1 if sx > 0 else y0), -Y * sx, up, y1 - y0, L, 'planks', (.55, .5, .47), fit=True)          # underside
        for yy, f in ((y0, -1), (y1, 1)):
            o = lo + Y * yy - nn * .10
            a, b = (up, nn)
            q = [o, o + a * L, o + a * L + b * .42, o + b * .42]
            if sx * f < 0:
                q = q[::-1]
            k.poly(q, k.uv('planks', [0, 0, .3, .3] if sx * f > 0 else [.3, .3, 0, 0], [0, 2.4, 2.4, 0] if sx * f > 0 else [0, 2.4, 2.4, 0]), TRIM)
        o = lo + nn * -.10
        q = [o + Y * y0, o + Y * y1, o + Y * y1 + nn * .3, o + Y * y0 + nn * .3]
        k.poly(q if sx > 0 else q[::-1], k.uv('planks', [0, 0, .3, .3], [0, 2.4, 2.4, 0]), TRIM)
    for x in (-hw, -hw / 2, 0, hw / 2, hw):                                                                             # beams that carry it
        z = zr - abs(x) * slope - .26
        k.box((x, -hd - .95, z), (.24, 1.9, .26), 'planks', TRIM, skip='YZ')
    # the snow on it: thick, round at the edges, a little uneven
    prof = [(-xe + .02, .02, 0), (-xe - .16, .16, 0), (-xe - .12, .40, 0), (-xe + .14, .58, 1)]
    prof += [(x, .60, 1) for x in (-4.4, -3.0, -1.6, -.55)] + [(0, .44, 1)]
    prof += [(-x, z, q) for x, z, q in prof[-2::-1]]
    ys = [(y0 + .04, .05, .02), (y0 - .16, .35, .0), (y0 - .10, .82, .1), (y0 + .28, 1.05, 1)] + [(y, 1, 1) for y in np.linspace(y0 + 1.9, y1 - 1.9, 3)]
    ys += [(y1 - .28, 1.03, 1), (y1 + .10, .82, .1), (y1 + .16, .35, 0), (y1 - .04, .05, .02)]
    P = np.zeros((len(ys), len(prof), 3))
    wob = band_noise((len(ys), len(prof)), 2, 6, 7) * .055
    droop = rough_line(len(ys), .07, 4)
    for i, (y, f, q) in enumerate(ys):
        for j, (x, t, inner) in enumerate(prof):
            zz = zr - abs(x) * slope
            nx, nz = np.sign(x) * (zr - zee) / L, xe / L
            t = t * f + wob[i, j] * inner * min(f, 1)
            edge = 1 - inner
            P[i, j] = (x + nx * t * .35 + np.sign(x) * droop[i] * edge, y, zz + t * (1.12 if inner else 1) - abs(droop[i]) * edge * .8)
    k.sheet(P, 'snow', S=np.linspace(0, 5, len(prof)), T=np.linspace(0, 5, len(ys)))
    # chimneys
    for x, y, s, h in ((-2.3, 1.2, 1.05, 1.5), (2.7, -1.0, .85, 1.1)):
        zb = zr - abs(x) * slope
        ht = zr + h - zb + .3
        k.box((x, y, zb - .3 + ht / 2), (s, s, ht), 'stone', skip='zZ', along=0)
        k.box((x, y, zr + h + .06), (s + .22, s + .22, .16), 'concrete', (.8, .8, .8), skip='')
        ring = lambda r, z: [(x + r * math.cos(a) * 1.18, y + r * math.sin(a) * 1.18, z) for a in np.arange(8) / 8 * 2 * math.pi + math.pi / 8]
        k.sheet([ring(s * .55, zr + h + .12), ring(s * .60, zr + h + .26), ring(s * .46, zr + h + .40), ring(.02, zr + h + .44)], 'snow', loop=True, S=np.linspace(0, 3, 9), T=[0, .3, .8, 1.4])

    def window(o, a, w, h, shut=False, sill=True):
        """o: the lower middle on the wall, a: along the wall."""
        o, a = V(*o), V(*a)
        nn = np.cross(a, Z)
        g.poly([o - a * w / 2 + nn * .05, o + a * w / 2 + nn * .05, o + a * w / 2 + Z * h + nn * .05, o - a * w / 2 + Z * h + nn * .05],
               g.uv('glow', [0, 1.1, 1.1, 0], [0, 0, 1.5, 1.5]))
        B = [a, nn, Z]
        for d in (-1, 1):
            k.box(o + a * d * (w / 2 + .06) + Z * h / 2 + nn * .07, (.13, .18, h + .02), 'planks', TRIM, skip='yzZ' + ('x' if d > 0 else 'X'), basis=B, along=2)
        k.box(o + Z * (h + .07) + nn * .08, (w + .34, .22, .15), 'planks', TRIM, skip='yZ', basis=B)
        k.box(o + Z * -.06 + nn * .10, (w + .34, .26, .11), 'planks', TRIM, skip='yZxX', basis=B)
        if sill:
            q = [o + a * s * (w / 2 + .15) + nn * m + Z * z for s, m, z in ((-1, .02, .0), (1, .02, .0), (1, .25, .0), (-1, .25, .0), (-.93, .02, .13), (.93, .02, .13), (.93, .19, .10), (-.93, .19, .10))]
            for i in ((3, 2, 6, 7), (7, 6, 5, 4), (2, 1, 5, 6), (0, 3, 7, 4)):
                k.poly([q[z] for z in i], k.uv('snow', [0, 1, 1, 0], [0, 0, 1, 1]))
        if shut:
            for d in (-1, 1):
                k.box(o + a * d * (w / 2 + .40) + Z * h / 2 + nn * .05, (.50, .07, h), 'planks', (.95, .55, .42), skip='yzZ' + ('x' if d > 0 else 'X'), basis=B, along=2)

    F, R, Lf, Bk = (1, 0, 0), (0, 1, 0), (0, -1, 0), (-1, 0, 0)
    window((-2.9, -hd, 1.75), F, 1.25, 1.35, True)
    window((2.9, -hd, 1.75), F, 1.25, 1.35, True)
    window((-2.55, -hd, 4.35), F, 1.1, 1.5)
    window((2.55, -hd, 4.35), F, 1.1, 1.5)
    window((0, -hd, 4.12), F, 1.7, 1.95, sill=False)
    window((0, -hd, 6.6), F, .95, .9)
    for y in (-2.1, .3, 2.6):
        window((hw, y, 1.9), R, 1.05, 1.4, y == .3)
        window((-hw, y, 1.9), Lf, 1.05, 1.4, y == .3)
    window((-1.8, hd, 1.9), Bk, 1.1, 1.4)
    window((1.8, hd, 4.6), Bk, 1.1, 1.4)
    k.poly([V(-.62, -hd - .06, z0), V(.62, -hd - .06, z0), V(.62, -hd - .06, z0 + 2.15), V(-.62, -hd - .06, z0 + 2.15)], k.uv('door', [0, 1.2, 1.2, 0], [0, 0, 2.1, 2.1]))
    k.box((0, -hd - .08, z0 + 2.22), (1.6, .2, .16), 'planks', TRIM, skip='Y')
    # balcony
    zb, yb, bw = 3.95, -hd - 1.55, 8.6
    k.box((0, (yb - hd) / 2, zb - .1), (bw, 1.55, .2), 'planks', (.8, .76, .72), skip='YZ', along=0)
    k.panel((-bw / 2, yb, zb), X, Y, bw, 1.55, 'snow', fit=True)
    for x in (-bw / 2 + .12, -1.45, 1.45, bw / 2 - .12):
        k.box((x, yb + .12, (zb - .2 - .3) / 2), (.22, .22, zb - .2 + .3), 'planks', TRIM, skip='zZ', along=2)
        k.box((x, yb + .10, zb + .55), (.15, .15, 1.1), 'planks', TRIM, skip='z', along=2)
    for z, t in ((zb + 1.02, .12), (zb + .16, .09)):
        k.box((0, yb + .08, z), (bw, .12, t), 'planks', TRIM, skip='xX', along=0)
        for x in (-1, 1):
            k.box((x * (bw / 2 - .06), (yb - hd) / 2, z), (.12, 1.5, t), 'planks', TRIM, skip='yY', along=1)
    for x in np.linspace(-bw / 2 + .55, bw / 2 - .55, 15):
        k.box((x, yb + .08, zb + .58), (.17, .05, .8), 'planks', (.95, .88, .8), skip='xXzZ', along=2)
    rail = rough_line(9, .025, 8)
    xs = np.linspace(-bw / 2, bw / 2, 9)
    k.sheet([[(x, yb + .0, zb + 1.07) for x in xs], [(x, yb + .01, zb + 1.17 + a) for x, a in zip(xs, rail)], [(x, yb + .15, zb + 1.17 + a) for x, a in zip(xs, rail)], [(x, yb + .16, zb + 1.07) for x in xs]], 'snow', T=[0, .3, .6, .9])
    # steps up to the door
    for i in range(3):
        k.box((0, -hd - .55 - .38 * i, (z0 - .36 * i) / 2 - .1), (2.4, .4, z0 - .36 * i + .2), 'concrete', skip='zYZ')
        k.box((0, -hd - .55 - .38 * i, z0 - .36 * i + .04), (2.45, .42, .09), 'snow', skip='zY')
    # drifts against the walls, open in front of the steps
    m = 26
    an = np.linspace(-math.pi / 2 + .30, 1.5 * math.pi - .30, m)
    P = np.zeros((3, m, 3))
    hh = .72 + rough_line(m, .20, 15, 3)
    for j, a in enumerate(an):
        c, s = math.cos(a), math.sin(a)
        q = min((hw + .28) / max(abs(c), 1e-6), (hd + .28) / max(abs(s), 1e-6))
        for i, (add, z) in enumerate(((-.05, hh[j]), (.75, hh[j] * .55), (2.1, -.25))):
            P[i, j] = (c * q + math.copysign(min(abs(c) * 1.4, 1), c) * add, s * q + math.copysign(min(abs(s) * 1.4, 1), s) * add, z)
    k.sheet(P, 'snow', T=[0, 1.2, 3], flip=True)
    k.write(ao=.9, most=1500)
    g.write(ao=0)


def cabin_far():
    k = Kit('cabin_far')
    hw, hd, ze, zr = 4.8, 4.0, 4.9, 8.5
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
    for o, a, w in (((-hw, -hd, -.4), X, 2 * hw), ((hw, -hd, -.4), Y, 2 * hd), ((hw, hd, -.4), -X, 2 * hw), ((-hw, hd, -.4), -Y, 2 * hd)):
        k.panel(o, a, Z, w, 1.55, 'stone', fit=True)
        k.panel(V(*o) + Z * 1.55, a, Z, w, ze - 1.15, 'logs', fit=True)
    for f in (-1, 1):
        q = [V(f * -hw, f * hd, ze), V(f * hw, f * hd, ze), V(0, f * hd, zr)]
        k.poly(q if f < 0 else [V(hw, hd, ze), V(-hw, hd, ze), V(0, hd, zr)], k.uv('logs', [0, 6.4, 3.2], [0, 0, 2.4]))
    xe, sl = 6.0, .75
    for sx in (-1, 1):
        a = [V(sx * xe, y, zr - xe * sl + dz) for y, dz in ((-6.2, 0), (5.1, 0), (5.1, .55), (-6.2, .55))]
        r = [V(0, -6.2, zr + .6), V(0, 5.1, zr + .6)]
        b = [V(0, -6.2, zr - .1), V(0, 5.1, zr - .1)]
        for q, cell in (([a[0], a[1], a[2], a[3]], 'snow'), ([a[3], a[2], r[1], r[0]], 'snow'), ([a[1], a[0], b[0], b[1]], 'planks'),
                        ([a[3], r[0], b[0], a[0]], 'snow'), ([a[1], b[1], r[1], a[2]], 'snow')):
            k.poly(q if sx > 0 else q[::-1], k.uv(cell, [0, 2, 2, 0], [0, 0, 2, 2]), (.5, .46, .42) if cell == 'planks' else (1, 1, 1))
    k.box((-2.3, 1.2, 8.4), (1.05, 1.05, 3.2), 'stone', skip='zZ')
    k.box((-2.3, 1.2, 10.1), (1.2, 1.2, .3), 'snow', skip='z')
    k.box((0, -hd - .8, 4.4), (8.6, 1.6, 1.1), 'planks', skip='Y')
    for x, z, w, h in ((-2.9, 1.75, 1.3, 1.4), (2.9, 1.75, 1.3, 1.4), (-2.55, 5.0, 1.1, 1), (2.55, 5.0, 1.1, 1), (0, 6.4, 1.2, 1.1)):
        k.poly([V(x - w / 2, -hd - .06, z), V(x + w / 2, -hd - .06, z), V(x + w / 2, -hd - .06, z + h), V(x - w / 2, -hd - .06, z + h)], k.uv('glow', [0, 1.1, 1.1, 0], [0, 0, 1.5, 1.5]))
    for s in (-1, 1):
        for y in (-1.8, 1.8):
            q = [V(s * (hw + .06), y - .6, 1.9), V(s * (hw + .06), y + .6, 1.9), V(s * (hw + .06), y + .6, 3.3), V(s * (hw + .06), y - .6, 3.3)]
            k.poly(q if s > 0 else [q[1], q[0], q[3], q[2]], k.uv('glow', [0, 1.1, 1.1, 0], [0, 0, 1.5, 1.5]))
    k.write(ao=.8, most=90)


def banner():
    """A feather flag, 4.3 m. The cloth is one sheet: draw it from both sides."""
    k = Kit('banner')
    n = 11
    t = np.linspace(0, 1, n)
    lead = np.stack([-.42 + .50 * np.clip((t - .80) / .20, 0, 1) ** 2, 0 * t, .55 + 3.75 * t - .10 * np.clip((t - .8) / .2, 0, 1) ** 2], -1)
    wide = .84 * np.sqrt(np.clip(1 - (np.clip((t - .82) / .182, 0, 1)) ** 2, 0, 1)) * (1 - .06 * (1 - t)) - .50 * np.clip((t - .80) / .20, 0, 1) ** 2 * .8
    wide = np.maximum(wide, .03)
    P = np.zeros((n, 3, 3))
    U = np.zeros((n, 3, 2))
    for i in range(n):
        for j, f in enumerate((0, .5, 1)):
            x = lead[i, 0] + wide[i] * f
            P[i, j] = (x, .10 * math.sin(2.2 * t[i] * 3 + f * 2.4) * f + .10 * f * f, lead[i, 2] - .05 * f)
            U[i, j] = k.uv('banner', [(x + .42) / .86 * .9], [t[i] * 4.0])[0]
    k.sheet(P, 'banner', uv=U)
    pole = np.concatenate([[[-.42, 0, -.5]], lead[[0, 8, 10]]])
    k.tube(pole, [.028, .024, .018, .010], 3, 'dark', (.8, .8, .85))
    k.write(ao=.5, most=66)


def gate():
    """Two poles with a panel between them, 1.9 m."""
    k = Kit('gate')
    for x in (-.40, .40):
        k.tube([(x, 0, -.5), (x, 0, .95), (x, 0, 1.92)], [.020, .020, .017], 5, 'plain', (.80, .045, .045), ends=(False, True))
    s = np.linspace(-.40, .40, 4)
    y = -.022 - .035 * np.cos(s / .4 * math.pi / 2)
    for f in (1, -1):
        P = [[(x, q + (.012 if f < 0 else 0), z) for x, q in zip(s, y)] for z in (.92, 1.62)]
        k.sheet(P, 'panel', S=np.linspace(0, 1, 4) if f > 0 else np.linspace(1, 0, 4), T=[0, 1], flip=f < 0)
    k.write(ao=.4, reach=.5, most=60)


def arch():
    """The inflatable start arch: 10.4 m wide, opening 8 x 4.4 m."""
    k = Kit('arch')
    r = .56
    path, rad = [], []
    def add(x, z, q):
        path.append((x, 0, z)), rad.append(q)
    left = [(-4.6, -.12, 1.0), (-4.6, 1.9, 1.05), (-4.6, 3.35, 1.0), (-4.55, 3.62, .93), (-4.36, 4.28, 1.03), (-3.98, 4.74, 1.03), (-3.42, 4.96, .93)]
    for x, z, q in left:
        add(x, z, q)
    add(-1.6, 5.0, 1.04), add(1.6, 5.0, 1.04)
    for x, z, q in left[::-1]:
        add(-x, z, q)
    path, rad = np.array(path), np.array(rad) * r
    cols = np.ones((len(path), 9, 3)) * V(.86, .035, .040)
    k.tube(path, rad, 8, 'fabric', cols, spin=math.pi / 8)
    for f in (-1, 1):                                    # the name, front and back, on a flat band laced to the beam
        P = [[(x, f * (r * 1.04 * math.cos(a) + .06), 5.0 + r * 1.04 * math.sin(a)) for x in (-3.3, 3.3)] for a in (-.95, -.32, .32, .95)]
        P = np.array(P)
        P[..., 0] *= -f
        k.sheet(P, 'word', S=[0, 7], T=[0, .33, .67, 1])
    for x in (-4.6, 4.6):                                # snow kicked up round the feet
        ring = lambda q, z: [(x + q * math.cos(a), q * math.sin(a), z) for a in np.arange(8) / 8 * 2 * math.pi]
        k.sheet([ring(1.25, -.12), ring(.52, .20)], 'snow', loop=True, S=np.linspace(0, 4, 9), T=[0, 1])
    k.write(ao=.75, most=300)


def lift_tower():
    """A lift tower, 12.6 m, the arm across x with a cable resting at 2.6 m on either side."""
    k = Kit('lift_tower')
    grey, dark = (.86, .90, .98), (.75, .77, .84)
    k.sheet([[(q * math.cos(a), q * math.sin(a), z) for a in np.arange(8) / 8 * 2 * math.pi] for q, z in ((1.05, -1.6), (.95, .50), (.80, .62))], 'concrete', loop=True, S=np.linspace(0, 3.8, 9), T=[0, 1.7, 1.95], ends=(False, True))
    k.tube([(0, 0, .5), (0, 0, 4.2), (0, 0, 8.2), (0, 0, 11.7)], [.44, .38, .32, .27], 8, 'steel', grey, ends=(False, True), T=[0, .95, 1.9, 2.8])
    for x in (-1, 1):                                    # the arm: two beams leaning in to the mast, and a brace under each
        k.box((x * 1.5, 0, 11.74), (3.0, .34, .40), 'steel', grey, along=0)
        k.tube([(x * .22, 0, 10.35), (x * 1.75, 0, 11.60)], [.09, .09], 5, 'steel', grey)
        k.box((x * 2.6, 0, 11.98), (.20, 3.10, .22), 'steel', dark, along=1)
        for y in (-1.30, -.44, .44, 1.30):               # the wheels the cable runs over
            ring = lambda e, q: [(x * 2.6 + e, y + q * math.cos(a), 12.12 + q * math.sin(a)) for a in np.arange(8) / 8 * 2 * math.pi]
            k.sheet([ring(-.09, .17), ring(.09, .17)], 'dark', loop=True, S=np.linspace(0, 1, 9), T=[0, .2], ends=(True, True))
        k.box((x * 1.55, 0, 11.99), (2.0, .40, .12), 'snow', skip='z')
    k.box((0, 0, 12.06), (.95, .72, .30), 'steel', dark)
    k.box((0, 0, 12.27), (1.02, .80, .14), 'snow', skip='z')
    for y in (-.20, .20):                                # the ladder up the back
        k.tube([(-.52, y, .7), (-.36, y, 11.6)], [.022, .022], 3, 'dark')
    for i in range(18):
        z = 1.0 + i * .60
        x = -.52 + .16 * (z - .7) / 10.9
        k.poly([(x, -.20, z), (x, .20, z), (x, .20, z + .05), (x, -.20, z + .05)], k.uv('dark', [0, .4, .4, 0], [0, 0, .05, .05]))
        k.poly([(x, .20, z), (x, -.20, z), (x, -.20, z + .05), (x, .20, z + .05)], k.uv('dark', [0, .4, .4, 0], [0, 0, .05, .05]))
    k.write(ao=.8, reach=1.6, most=460)


def gondola():
    """An eight-seat car hanging from the cable: the grip is at 0, and it travels along y."""
    k = Kit('gondola')
    k.box((0, 0, -.02), (.22, .95, .26), 'steel', (.8, .82, .9), along=1)
    k.tube([(0, 0, -.1), (.30, 0, -.45), (.34, 0, -1.25), (0, 0, -1.92)], [.055, .06, .06, .07], 5, 'dark')
    rows = [(-4.12, .84), (-3.90, .97), (-3.05, 1.04), (-2.35, .97), (-2.02, .80)]
    cut = .24
    def ring(q, z):
        a, b = q * .92, q * 1.05                         # half the width and half the length
        c = cut * q
        return [(a, -b + c, z), (a, b - c, z), (a - c, b, z), (-a + c, b, z), (-a, b - c, z), (-a, -b + c, z), (-a + c, -b, z), (a - c, -b, z)]
    R = [ring(q, z) for z, q in rows]
    v = [0, .22, 1.07, 1.77, 2.2]
    for i in range(len(rows) - 1):
        for j in range(8):
            n = (j + 1) % 8
            q = [R[i][j], R[i][n], R[i + 1][n], R[i + 1][j]]
            if j % 2 == 0:
                k.poly(q, k.uv('car', [0, 2.2, 2.2, 0], [v[i], v[i], v[i + 1], v[i + 1]]))
            else:
                k.poly(q, k.uv('plain', [0, .3, .3, 0], [v[i] % 1, v[i] % 1, v[i] % 1 + .3, v[i] % 1 + .3]), (.60, .030, .032))
    k.poly(R[-1], k.uv('plain', [.5] * 8, [.5] * 8), (.60, .030, .032))
    k.poly(R[0][::-1], k.uv('dark', [.5] * 8, [.5] * 8))
    top = lambda q, z: ring(q, z)
    k.sheet([top(.80, -2.02), top(.74, -1.90), top(.42, -1.84)], 'snow', loop=True, S=np.linspace(0, 4, 9), T=[0, .5, 1], ends=(False, True))
    for s_ in (-1, 1):                                   # the racks skis stand in, by the doors
        k.box((s_ * 1.02, 0, -3.55), (.12, .90, .34), 'dark')
    k.write(ao=.6, reach=1.2, ground=False, most=230)


def balloon():
    """A hot-air balloon, 21 m. The basket's floor is at 0."""
    k = Kit('balloon')
    n = 16
    prof = [(1.15, 4.3), (2.6, 6.0), (5.0, 8.8), (6.9, 12.0), (7.3, 14.6), (6.5, 17.6), (4.4, 19.9), (1.9, 21.0), (.02, 21.25)]
    navy, white, orange = (.030, .055, .16), (.90, .92, .96), (.86, .20, .035)
    band = [navy, navy, white, orange, orange, white, navy, navy]
    for j in range(n):
        a0, a1 = j / n * 2 * math.pi, (j + 1) / n * 2 * math.pi
        for i in range(len(prof) - 1):
            am = (a0 + a1) / 2
            P = []
            for q, z in (prof[i], prof[i + 1]):          # every gore bellies out between its seams
                P.append([(q * math.cos(a0), q * math.sin(a0), z), (q * 1.035 * math.cos(am), q * 1.035 * math.sin(am), z), (q * math.cos(a1), q * math.sin(a1), z)])
            c = band[i] if (i not in (3, 4) or j % 2) else white
            k.sheet(P, 'fabric', S=[0, 1.5, 3], T=[(i % 2) * 1.5, (i % 2) * 1.5 + 1.5], col=c)
    ring = lambda q, z: [(q * math.cos(a), q * math.sin(a), z) for a in np.arange(n) / n * 2 * math.pi]
    k.sheet([ring(1.15, 4.3), ring(1.0, 3.7)], 'fabric', loop=True, S=np.linspace(0, 3, n + 1), T=[0, .6], col=orange, flip=True)
    k.box((0, 0, .58), (1.5, 1.15, 1.16), 'wicker', skip='Z')
    k.box((0, 0, 1.16), (1.62, 1.27, .10), 'dark', (1.4, .7, .4))
    for x in (-.70, .70):
        for y in (-.53, .53):
            k.tube([(x, y, 1.1), (x * 1.12, y * 1.35, 3.8)], [.02, .02], 3, 'dark')
    k.box((0, 0, 2.5), (.45, .30, .20), 'steel')
    k.write(ao=.45, reach=6, ground=False, most=1000)


def lifts():
    for f in (lift_tower, gondola, balloon):
        f()
    check('lift_tower', 'gondola', 'balloon')


def resort():
    for f in (cabin, cabin_far, banner, gate, arch):
        f()
    check('cabin', 'banner', 'gate', 'arch', 'cabin_far')


def check(*names):
    """The finished files, read back and lit like the game."""
    names = names or [a for a in argv() if os.path.exists(os.path.join(ASSETS, a + '.glb'))]
    s = reset()
    m = bpy.data.materials.new('props')
    m.use_nodes = True
    nt = m.node_tree
    b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED')
    im = nt.nodes.new('ShaderNodeTexImage')
    im.image = bpy.data.images.load(os.path.join(ASSETS, 'alpine_props_color.png'))
    im.image.alpha_mode = 'CHANNEL_PACKED'
    at, mul = nt.nodes.new('ShaderNodeVertexColor'), nt.nodes.new('ShaderNodeMixRGB')
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1
    nt.links.new(im.outputs[0], mul.inputs[1]), nt.links.new(at.outputs[0], mul.inputs[2])
    nt.links.new(mul.outputs[0], b.inputs['Base Color']), nt.links.new(im.outputs[1], b.inputs['Roughness'])
    glow = m.copy()
    q = next(z for z in glow.node_tree.nodes if z.type == 'BSDF_PRINCIPLED')
    glow.node_tree.links.new(next(z for z in glow.node_tree.nodes if z.type == 'MIX_RGB').outputs[0], q.inputs['Emission Color'])
    q.inputs['Emission Strength'].default_value = 1.6
    def load(f, loc, turn=0, scale=1):
        bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, f + '.glb'))
        ob = bpy.context.selected_objects[0]
        ob.rotation_mode = 'XYZ'
        ob.location, ob.rotation_euler, ob.scale = loc, (0, 0, math.radians(turn)), (scale,) * 3
        at.layer_name = ob.data.color_attributes[0].name
        ob.data.materials.clear()
        ob.data.materials.append(glow if f.endswith('glow') else m)
    snow = bpy.data.materials.new('snow')
    snow.use_nodes = True
    next(z for z in snow.node_tree.nodes if z.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.82, .85, .92, 1)
    make_mesh('ground', np.array([[-300, -300, 0], [300, -300, 0], [300, 300, 0], [-300, 300, 0]]), [[0, 1, 2], [0, 2, 3]], mat=snow)
    golden(sun=3.4, sky=.85, elev=17, azim=-48)
    s.view_settings.exposure = .1
    if 'cabin' in names:
        load('cabin', (0, 0, 0), -24), load('cabin_glow', (0, 0, 0), -24)
        load('banner', (7.4, -7.5, 0), 8), load('gate', (3.3, -11.5, 0), 5), load('banner', (9.0, -7.0, 0), 200)
        load('arch', (17, -2, 0), -12), load('cabin_far', (15, 26, 0), 25)
        persp((6.5, -27, 3.6), (7.2, 0, 3.5), 52)
        render_png(os.path.join(SCRATCH, 'resort_check.png'), 1800, 850, 56)
    if 'lift_tower' in names:
        load('lift_tower', (0, 0, 0), -30), load('gondola', (6.2, -7, 5.4), -28), load('balloon', (21, 22, 3.5), 20)
        persp((6, -23, 3), (7.5, 0, 6.6), 58)
        render_png(os.path.join(SCRATCH, 'lift_check.png'), 1500, 1100, 56)
    if 'alpine_ski' in names:
        load('alpine_ski', (0, 0, .02), 0), load('alpine_ski', (.42, 0, .02), -62)
        persp((-.75, -1.05, .95), (.18, -.02, .0), 50)
        render_png(os.path.join(SCRATCH, 'ski_check.png'), 1500, 1000, 64)



if __name__ == '__main__':
    want = argv() or ['atlas', 'resort']
    for w in want:
        globals()[w]()
