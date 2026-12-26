"""Everything that stands beside a race: one 1024 sheet, the meshes that use it, and the people in the stand.

  blender -b --factory-startup -P tools/bake/race.py -- [sheet] [kit] [crowd] [check], or one piece by name

Same rules as props.py: colour = sheet x vertex colour, vertex colour = tint x baked occlusion, sheet alpha = roughness.
Fronts look at -Y here, which is +Z in the game.
  kit: groomer, ski_rack, snowman, trail_sign, feather_flags, race_gate_red, race_gate_blue, marker_pole, felled_log, start_hut, ice_hut, grandstand
  crowd -> assets/alpine_crowd.png: eight people, alpha = where they are
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import props
from props import *

C = dict(
    bark=(0, 0, 384, 256, 6, 3.2), rings=(384, 0, 128, 128, 1, 1), knit=(384, 128, 128, 128, .5, .5), red=(512, 0, 256, 192, 2.6, 2),
    catside=(0, 256, 512, 224, 5.2, 2.3), catfront=(512, 192, 224, 224, 2.2, 2.2), tread=(768, 0, 256, 128, 1.2, 1.2), wheel=(768, 128, 96, 96, 1, 1),
    felt=(864, 128, 80, 96, 1, 1), coal=(944, 128, 80, 96, 1, 1), blade=(736, 224, 288, 144, 4.8, 1.3),
    skis=(0, 480, 256, 512, 1, 1), timber=(256, 480, 256, 256, 2.4, 2.4), packed=(256, 736, 256, 160, 2, 2), corner=(256, 896, 256, 96, 1, 1),
    signs=(512, 416, 256, 224, 1, 1), flags=(768, 368, 256, 400, 1, 1), panels=(512, 640, 256, 256, 1, 1), pole=(768, 768, 64, 256, 1, 2.2),
    board=(832, 768, 192, 128, 1, 1), metal=(832, 896, 96, 128, 1, 1), white=(928, 896, 96, 64, 1, 1), rubber=(928, 960, 96, 64, 1, 1),
    start=(512, 896, 256, 64, 1, 1), chequer=(512, 960, 256, 64, 1, 1),
)
props.CELLS.clear()
props.CELLS.update(C)
CELLS = props.CELLS
FONT = os.path.join(ROOT, 'node_modules/@fontsource/dinish/files/dinish-latin-%s.woff')
_fonts = {}


def text(s, x, y, tall, weight='800-normal', centre=False):
    """The outline of a line of text in pixels, cap height `tall`, its top left at x, y."""
    f = _fonts.setdefault(weight, bpy.data.fonts.load(FONT % weight))
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.font = s, f
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.to_curve(bpy.context.evaluated_depsgraph_get(), apply_modifiers=False) if False else None
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target='CURVE')
    out = []
    for sp in ob.data.splines:
        pts = sp.bezier_points
        n = len(pts)
        cur = []
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]
            p = [np.array(q[:2]) for q in (a.co, a.handle_right, b.handle_left, b.co)]
            t = np.linspace(0, 1, 5)[:-1, None]
            cur.append((1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t ** 3 * p[3])
        if cur:
            out.append(np.concatenate(cur))
    bpy.data.objects.remove(ob)
    if not out:
        return []
    k = tall / .70                                       # a capital is about 0.70 of the size
    al = np.concatenate(out)
    x0, x1 = al[:, 0].min(), al[:, 0].max()
    off = (x - (x1 - x0) * k / 2) if centre else x
    return [[np.stack([(g[:, 0] - x0) * k + off, y + tall - g[:, 1] * k], -1) for g in out]]


# ------------------------------------------------------------------ the sheet
def sheet():
    rgb, rough = np.full((N, N, 3), .5, np.float32), np.full((N, N), .8, np.float32)
    lin = lambda *c: to_linear(np.array(c, np.float32) / 255)[None, None]
    mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]
    white, black = lin(238, 240, 244), lin(16, 17, 20)
    red, navy, blue, green, orange = lin(186, 18, 24), lin(16, 30, 66), lin(22, 78, 158), lin(24, 112, 62), lin(232, 96, 22)

    def put(name, c, r):
        x, y, w, h = CELLS[name][:4]
        rgb[y:y + h, x:x + w] = np.clip(c, 0, 1)
        rough[y:y + h, x:x + w] = r

    def grid(name=None, w=0, h=0):
        w, h = CELLS[name][2:4] if name else (w, h)
        y, x = np.meshgrid(np.arange(h) + .5, np.arange(w) + .5, indexing='ij')
        return w, h, y, x

    def box(x, y, x0, y0, x1, y1, q=3):
        d = np.hypot(np.maximum(np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + q, 0), np.maximum(np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + q, 0)) - q
        return smooth(.8, -.8, d)

    def rime(h, w, seed, much=1.0, stretch=None):
        """Frost and blown snow: a few soft drifts, none of it finer than a hand."""
        n = .80 * band_noise((h, w), 16, 70, seed, stretch=stretch) + .42 * band_noise((h, w), 6, 16, seed + 50, stretch=stretch) + .12 * band_noise((h, w), 2, 5, seed + 90)
        return smooth(1.75 - .7 * much, 2.7 - .7 * much, n)

    def worn(c, h, w, seed, much=1.0, low=True):
        """Road salt, snow melt and dirt: streaks running down, more of it near the bottom."""
        y = np.linspace(0, 1, h)[:, None]
        g = band_noise((h, w), 5, 22, seed, stretch=[7, 1]) * .32 + band_noise((h, w), 24, 100, seed + 1) * .6
        t = smooth(.1, 2.2, g + (y * 1.7 - .8 if low else 0)) * .42 * much
        return mix(c, lin(128, 124, 120), t)

    def cloth(h, w, seed, deep=.16):
        a = band_noise((h, w), 26, 110, seed, stretch=[2.4, 1])
        return 1 + deep * a + .018 * band_noise((h, w), 1.2, 3, seed + 1)

    r = np.random.default_rng(7)
    # bark: plates split along the trunk, the cracks between them nearly black, frost in the lee
    w, h, y, x = grid('bark')
    f1, f2, who = worley(384, 22, 4)
    yy = np.clip((y * 1.45).astype(int), 0, 383)
    xx = np.clip((x * .34 + 22 * band_noise((h, w), 20, 70, 5, stretch=[1, 2])).astype(int) % 384, 0, 383)
    d, tone = (f2 - f1)[yy, xx], r.uniform(.62, 1.25, 2000)[who[yy, xx] % 2000]
    fine = band_noise((h, w), 1.5, 5, 6, stretch=[1, 7])
    c = mix(lin(64, 46, 36), lin(122, 92, 70), .5 + .22 * fine + .16 * band_noise((h, w), 8, 40, 7)) * tone[..., None]
    c = mix(lin(20, 14, 11), c, smooth(.0, .16, d))
    c = mix(c, lin(118, 122, 104), smooth(.9, 1.8, band_noise((h, w), 6, 34, 8)) * .5)
    c = mix(c, lin(226, 232, 242), rime(h, w, 9, .8, [1, 2]) * .75)
    put('bark', c, .95)
    # sawn end
    w, h, y, x = grid('rings')
    u, v = (x - 60) / 64, (y - 66) / 64
    q = np.hypot(u, v)
    q = q + .035 * band_noise((h, w), 14, 60, 11)
    a = np.arctan2(v, u)
    c = mix(lin(196, 148, 92), lin(150, 98, 54), .5 + .5 * np.sin(q * 62 + 2 * np.sin(q * 9)))
    c = mix(c, lin(128, 78, 42), smooth(.42, .30, q) * .55)
    c *= (1 + .07 * band_noise((h, w), 1.5, 4, 12, stretch=[1, 14]))[..., None]
    for an, l in ((.6, .85), (2.9, .6), (4.4, .75)):
        c = mix(c, lin(48, 28, 16), smooth(.035, .01, np.abs((a - an + math.pi) % (2 * math.pi) - math.pi) * q) * smooth(l, l - .2, q) * smooth(.02, .12, q))
    c = mix(c, lin(52, 38, 30), smooth(.90, .95, q))
    put('rings', c, .85)
    # knitted scarf, red with white bands
    w, h, y, x = grid('knit')
    c = mix(red * .9, white * .86, ((y // 16).astype(int) % 4 == 1).astype(float))
    st = np.abs(((x / 8) % 1) - .5) * 2
    row = ((y / 6.4 + st * .55) % 1)
    c *= (.42 + .72 * np.sin(row * math.pi) * (.55 + .45 * np.sin(st * math.pi)))[..., None]
    put('knit', c * (1 + .1 * band_noise((h, w), 4, 30, 14))[..., None], .95)
    # red paint
    w, h, y, x = grid('red')
    c = red * (1 + .05 * band_noise((h, w), 30, 120, 16))[..., None]
    c = worn(c, h, w, 17, .8)
    put('red', c, np.clip(.34 + .12 * band_noise((h, w), 5, 40, 18), .22, .7))
    # groomer from the side: the cab in front (left), the engine deck behind. 5.2 x 2.3 m, base at the bottom
    w, h, y, x = grid('catside')
    m = w / 5.2
    X, Z = x / m, (h - y) / m                            # metres from the nose, metres above the deck
    c = red * (1.04 - .06 * band_noise((h, w), 40, 160, 21))[..., None]
    c = mix(c, black, smooth(.30, .27, Z))
    c = mix(c, white * .95, smooth(.012, .0, np.abs(Z - .56 - .10 * np.clip(X - 2.2, 0, 9)) - .035))
    c = mix(c, white * .95, smooth(.012, .0, np.abs(Z - .45 - .10 * np.clip(X - 2.2, 0, 9)) - .012))
    lean = lambda p: X - p + (Z - .7) * -.36              # the windscreen's rake
    side = box(x, y, 0, h - 1.72 * m, 2.22 * m, h - .72 * m, 7) * smooth(-.01, .02, lean(.36))
    seal = box(x, y, 0, h - 1.78 * m, 2.28 * m, h - .66 * m, 9) * smooth(-.01, .02, lean(.28))
    sky = mix(lin(12, 18, 28), lin(108, 138, 176), smooth(.95, 1.75, Z + .16 * X))
    sky = mix(sky, lin(206, 216, 232), smooth(.05, .0, np.abs((X * .9 + Z * .55) % 1.15 - .62) - .06) * .32)
    sky = mix(sky, lin(9, 10, 13), smooth(.0, .3, .98 - Z + .1 * band_noise((h, w), 20, 60, 22)) * .8)
    c = mix(c, black, seal)
    c = mix(c, sky, side)
    c = mix(c, black, (np.abs(X - 1.34) < .035) * seal)
    gap = lambda x0, z0, x1, z1: box(x, y, x0 * m, h - z1 * m, x1 * m, h - z0 * m, 6) - box(x, y, x0 * m + 2, h - z1 * m + 2, x1 * m - 2, h - z0 * m - 2, 5)
    c = mix(c, lin(44, 5, 7), gap(1.36, .34, 2.30, 1.82) * .9)
    c = mix(c, black, box(x, y, 1.44 * m, h - .66 * m, 1.62 * m, h - .60 * m, 2))
    for k in range(9):                                   # louvres
        z = .74 + k * .062
        c = mix(c, black, box(x, y, 3.55 * m, h - (z + .036) * m, 4.75 * m, h - z * m, 1.5))
        c = mix(c, lin(214, 60, 60), box(x, y, 3.55 * m, h - (z + .046) * m, 4.75 * m, h - (z + .036) * m, .6) * .6)
    c = mix(c, lin(44, 5, 7), gap(3.40, .36, 4.92, 1.40) * .9)
    c = mix(c, white, fill(w, h, word(2.42 * m, h - 1.22 * m, .088 * m * 1.15, .9), 3) + fill(w, h, peak(2.88 * m, h - 1.42 * m, .55 * m), 3))
    c = worn(c, h, w, 23, .9)
    glass = side * (np.abs(X - 1.34) > .035)
    put('catside', mix(c, sky, glass * .92), np.where(glass > .5, .07, np.where(seal > .5, .6, .36)))
    # groomer from the front, 2.2 x 2.2 m
    w, h, y, x = grid('catfront')
    m = w / 2.2
    X, Z = np.abs(x / m - 1.1), (h - y) / m
    c = red * (1 + .04 * band_noise((h, w), 30, 120, 31))[..., None]
    seal = box(x, y, .10 * m, h - 2.12 * m, 2.10 * m, h - .84 * m, 14)
    glass = box(x, y, .15 * m, h - 2.06 * m, 2.05 * m, h - .90 * m, 11)
    sky = mix(lin(12, 18, 28), lin(120, 150, 190), smooth(1.0, 2.1, Z))
    sky = mix(sky, lin(214, 222, 236), smooth(.05, .0, np.abs((x / m * .7 + Z * .9) % 1.5 - .5) - .10) * .3)
    sky = mix(sky, lin(9, 10, 13), smooth(1.42, 1.18, Z + .07 * band_noise((h, w), 14, 50, 32)) * .85)
    for sx in (.62, 1.58):                               # the seats
        sky = mix(sky, lin(6, 7, 9), box(x, y, (sx - .19) * m, h - 1.66 * m, (sx + .19) * m, h - 1.0 * m, 12) * .7)
    c = mix(mix(c, black, seal), sky, glass)
    for x0, tilt in ((.55, .5), (1.30, .5)):             # wipers
        l = np.abs((x / m - x0) - (Z - .95) * tilt) / math.hypot(1, tilt)
        c = mix(c, lin(5, 5, 6), smooth(.022, .010, l) * (Z > .92) * (Z < 1.66))
    c = mix(c, black, box(x, y, .30 * m, h - .60 * m, 1.90 * m, h - .30 * m, 6))
    for k in range(5):
        c = mix(c, lin(70, 74, 80), box(x, y, .62 * m, h - (.345 + k * .052 + .016) * m, 1.58 * m, h - (.345 + k * .052) * m, 1))
    for sx in (.45, 1.75):                               # lamps
        q = np.hypot(x / m - sx, Z - .45)
        c = mix(c, lin(150, 154, 160), smooth(.135, .125, q))
        c = mix(c, lin(255, 250, 232), smooth(.112, .09, q))
    c = mix(c, white, fill(w, h, peak(1.1 * m, h - .73 * m, .5 * m), 3))
    c = worn(c, h, w, 33, .7)
    put('catfront', mix(c, sky, glass * .9 * (np.abs(Z - 1.3) < .8)), np.where(glass > .5, .07, .36))
    # belt of the track: ribbed rubber, a steel bar every hand's breadth, snow packed between
    w, h, y, x = grid('tread')
    f = (x / 32) % 1
    bar = smooth(.16, .10, np.abs(f - .5))
    c = lin(24, 25, 28) * (1 + .25 * band_noise((h, w), 2, 9, 41))[..., None]
    c = mix(c, lin(214, 220, 232), smooth(-.2, 1.6, band_noise((h, w), 12, 44, 42) + .25) * (1 - bar) * .7)
    c = mix(c, lin(134, 140, 148) * (1 + .2 * band_noise((h, w), 2, 12, 43))[..., None], bar)
    c = mix(c, lin(20, 21, 24), smooth(4, 2, np.minimum(np.abs(y - 40), np.abs(y - 88))) * (1 - bar))
    put('tread', c, np.where(bar > .5, .42, .85))
    # road wheel
    w, h, y, x = grid('wheel')
    q, a = np.hypot(x - 48, y - 48) / 48, np.arctan2(y - 48, x - 48)
    c = lin(22, 23, 26) * (1 + .15 * band_noise((h, w), 2, 9, 44))[..., None]
    c = mix(c, lin(176, 180, 188) * (.75 + .35 * np.cos(q * 9))[..., None], smooth(.66, .63, q))
    c = mix(c, lin(26, 27, 30), smooth(.60, .57, q) * smooth(.30, .33, q) * smooth(.15, .30, np.cos(a * 5)) * .9)
    c = mix(c, lin(120, 124, 132), smooth(.24, .22, q))
    c = mix(c, lin(40, 42, 46), smooth(.030, .02, np.hypot(q - .17, ((a / (2 * math.pi) * 6) % 1 - .5) * .17)))
    c = mix(c, lin(222, 228, 238), smooth(.4, 1.8, band_noise((h, w), 12, 40, 45) + (y / 48 - 1) * 1.1) * .6)
    put('wheel', c, .55)
    w, h, y, x = grid('felt')
    put('felt', lin(24, 24, 28) * (1 + .22 * band_noise((h, w), 1.3, 4, 46) + .2 * band_noise((h, w), 10, 50, 47))[..., None], .96)
    w, h, y, x = grid('coal')
    f1, f2, who = worley(96, 7, 48)
    put('coal', lin(26, 26, 30) * (r.uniform(.4, 1.9, 200)[who[:h, :w] % 200])[..., None], .4)
    # blade: red over steel, the paint gone where the snow runs, a bright cutting edge
    w, h, y, x = grid('blade')
    v = y / h
    c = red * (1 + .05 * band_noise((h, w), 20, 90, 51))[..., None]
    c = mix(c, white, fill(w, h, word(w / 2 - 11.1 * 7.2 * .5 * 2, 44, 14.4), 3) * .95)
    bare = smooth(.4, 1.5, band_noise((h, w), 6, 30, 52, stretch=[6, 1]) * .5 + (v - .60) * 4.4)
    steel = lin(150, 156, 164) * (1 + .16 * band_noise((h, w), 1.5, 9, 53, stretch=[14, 1]))[..., None]
    c = mix(c, steel, bare)
    c = mix(c, lin(206, 212, 220), smooth(.885, .90, v))
    c = mix(c, lin(18, 18, 20), smooth(.012, .004, np.abs(v - .885)))
    c = mix(c, lin(230, 162, 24), smooth(.085, .07, v))
    c = mix(c, black, smooth(.085, .07, v) * (((x + y * 1.4) / 18 % 2) < 1))
    put('blade', c, np.clip(.42 - .1 * bare, .2, .6))
    # eight ski tops side by side, tips up
    x0, y0, w0, h0 = CELLS['skis'][:4]
    tops = [(navy, orange), (red, white), (black, lin(236, 190, 24)), (white, blue), (green, white), (lin(236, 236, 240), red), (orange, black), (blue, lin(180, 226, 246))]
    for k, (a, b) in enumerate(tops):
        w, h, y, x = grid(None, 32, 512)
        c = a * np.ones((h, w, 1), np.float32)
        s_ = k * 1.7
        if k % 4 == 0:
            t = smooth(-1, 1, y - 300 - 60 * np.sin(x / 32 * 3 + s_)) * smooth(1, -1, y - 420 - 40 * np.cos(x / 32 * 4 + s_))
        elif k % 4 == 1:
            t = smooth(.5, -.5, np.abs((y * .5 + x * 1.6 + 30 * k) % 64 - 32) - 9) * smooth(60, 90, y) * smooth(470, 430, y)
        elif k % 4 == 2:
            t = smooth(.8, -.8, np.abs(x - 16) - 3.2) * smooth(70, 72, y) + smooth(1, -1, np.abs(y - 390) - 34)
        else:
            t = smooth(.0, .5, band_noise((h, w), 10, 40, 60 + k, stretch=[2, 1])) * smooth(120, 200, y)
        c = mix(c, b, t)
        nm = fill(h, w, word(0, 9, 12.5), 3)
        c = mix(c, black if k in (3, 5) else white, np.rot90(np.roll(nm, 236, 1))[:h, :w])
        c = mix(c, white if k not in (3, 5) else black, fill(w, h, peak(16, 50, 26), 4))
        c = mix(c, lin(150, 154, 162), smooth(1.6, .8, np.minimum(x, w - x)))
        c = mix(c, lin(232, 236, 244), rime(h, w, 70 + k, .5) * .7)
        rgb[y0:y0 + h, x0 + k * 32:x0 + k * 32 + 32] = np.clip(c, 0, 1)
        rough[y0:y0 + h, x0 + k * 32:x0 + k * 32 + 32] = .22
    # timber: sawn beams left outside for years. Grain runs up and down
    w, h, y, x = grid('timber')
    k, f = (x // 42.67).astype(int), (x % 42.67) / 42.67
    g = band_noise((h, w), 1.4, 5, 81, stretch=[30, 1]) * .5 + band_noise((h, w), 5, 16, 82, stretch=[12, 1]) * .5
    c = mix(lin(84, 58, 40), lin(158, 116, 80), .5 + .30 * g) * r.uniform(.78, 1.16, 7)[k][..., None]
    for _ in range(9):                                   # knots
        kx, ky = r.uniform(0, w), r.uniform(0, h)
        q = np.hypot((x - kx) * 1.0, (y - ky) * .45)
        c = mix(c, lin(48, 28, 18), smooth(5, 2.4, q) * .85)
    c = mix(c, lin(136, 134, 132), smooth(.2, 1.6, band_noise((h, w), 14, 70, 83, stretch=[3, 1])) * .35)
    c *= (.22 + .78 * smooth(.0, .06, f) * smooth(1, .94, f))[..., None]
    put('timber', c, .86)
    # snow that has been pushed together by hand
    w, h, y, x = grid('packed')
    n = band_noise((h, w), 7, 26, 91) * .55 + band_noise((h, w), 26, 90, 92) * .5 + band_noise((h, w), 1.4, 4, 93) * .18
    c = mix(lin(226, 234, 247), lin(249, 250, 253), smooth(-1.6, 1.2, n))
    put('packed', c, .82)
    # arrow cloth for the outside of a hairpin, pointing right
    w, h, y, x = grid('corner')
    c = red * cloth(h, w, 149, .06)[..., None]
    c = mix(c, white * .96, smooth(.9, -.9, np.abs((x + np.abs(y - 48) * .8 + 6) % 64 - 32) - 11))
    c = mix(c, red * .7, smooth(5, 3.5, np.minimum(np.minimum(x, w - x), np.minimum(y, h - y))))
    put('corner', mix(c, lin(236, 240, 248), rime(h, w, 150, .3) * .5), .66)
    # the boards of the trail sign: name, colour and arrow
    x0, y0, w0, h0 = CELLS['signs'][:4]
    for k, (nm, base) in enumerate((('FIRST LIGHT', green), ('TIMBERLINE', blue), ("EAGLE'S NEST", black))):
        w, h, y, x = grid(None, 256, 64)
        c = base * (1 + .06 * band_noise((h, w), 8, 50, 100 + k))[..., None]
        ink = smooth(1, 0, np.abs(np.minimum(np.minimum(x, w - x), np.minimum(y, h - y)) - 5) - .9)
        ink = np.maximum(ink, fill(w, h, text(nm, 58, 22, 21), 3))
        if k == 0:
            ink = np.maximum(ink, smooth(15, 14, np.hypot(x - 32, y - 32)))
        elif k == 1:
            ink = np.maximum(ink, (np.maximum(np.abs(x - 32), np.abs(y - 32)) < 13).astype(float))
        else:
            ink = np.maximum(ink, (np.abs(x - 32) + np.abs(y - 32) < 18).astype(float))
        c = mix(c, white, ink)
        c = mix(c, lin(236, 240, 248), np.maximum(rime(h, w, 104 + k, .2), smooth(.0, 1.0, band_noise((h, w), 8, 40, 204 + k) * .5 + (y / h - .93) * 9)) * .85)
        rgb[y0 + k * 64:y0 + k * 64 + h, x0:x0 + w] = np.clip(c, 0, 1)
        rough[y0 + k * 64:y0 + k * 64 + h, x0:x0 + w] = .5
    w, h, y, x = grid(None, 256, 32)
    c = red * (1 + .04 * band_noise((h, w), 8, 40, 108))[..., None]
    rgb[y0 + 192:y0 + 224, x0:x0 + w] = np.clip(mix(c, white, np.maximum(fill(w, h, word(74, 9, 14), 3), fill(w, h, peak(38, 16, 46), 3))), 0, 1)
    rough[y0 + 192:y0 + 224, x0:x0 + w] = .45
    # three tall flags, 85 px each: red, white, navy
    x0, y0, w0, h0 = CELLS['flags'][:4]
    for k, (base, ink_) in enumerate(((red, white), (lin(236, 238, 242), navy), (navy, white))):
        w, h, y, x = grid(None, 84, 400)
        c = base * cloth(h, w, 110 + k * 3, .07)[..., None]
        ridge = lambda b, amp, sd: b - amp * np.interp(np.arange(w), np.linspace(0, w, 8), np.random.default_rng(sd).random(8))
        c = mix(c, (red * 1.1 if k == 1 else white * .9 if k == 0 else blue), smooth(0, 1.5, y - ridge(372, 40, k + 2)[None]))
        c = mix(c, ink_ * .96, fill(w, h, peak(42, 92, 60), 3))
        t = fill(h, w, word(0, 0, 21), 3)
        c = mix(c, ink_ * .96, np.rot90(np.roll(np.roll(t, 32, 0), 52, 1))[:h, :w])
        c *= (1 - .3 * smooth(3, 1.5, x))[..., None]
        rgb[y0:y0 + h, x0 + k * 85:x0 + k * 85 + w] = np.clip(c, 0, 1)
        rough[y0:y0 + h, x0 + k * 85:x0 + k * 85 + w] = .75
    # gate panels, red over blue, 256 x 128 each
    x0, y0, w0, h0 = CELLS['panels'][:4]
    for k, base in enumerate((red, lin(20, 74, 172))):
        w, h, y, x = grid(None, 256, 128)
        c = base * cloth(h, w, 120 + k * 3, .06)[..., None]
        c = mix(c, white * .97, smooth(.7, -.7, np.abs(np.abs(y - 64) - 56) - 4.5))
        c = mix(c, white * .97, fill(w, h, peak(128, 46, 96), 3) + fill(w, h, word(128 - 11.1 * 7.2 * .5 * 2.2, 78, 15.8), 3))
        c *= (1 - .45 * smooth(9, 5, np.minimum(x, w - x)) * smooth(2.5, 5, np.minimum(x, w - x)))[..., None]
        c = mix(c, lin(236, 240, 248), rime(h, w, 126 + k, .3) * .5)
        rgb[y0 + k * 128:y0 + k * 128 + h, x0:x0 + w] = np.clip(c, 0, 1)
        rough[y0 + k * 128:y0 + k * 128 + h, x0:x0 + w] = .66
    # marker pole: orange and white, scuffed, with a mirror band near the top
    w, h, y, x = grid('pole')
    c = mix(lin(238, 84, 20), white * .94, ((y // 48).astype(int) % 2 == 1).astype(float))
    c *= (1 + .06 * band_noise((h, w), 3, 20, 131))[..., None]
    c = mix(c, lin(96, 90, 86), smooth(1.0, 1.9, band_noise((h, w), 2, 14, 132, stretch=[5, 1])) * .5)
    c = mix(c, lin(206, 214, 224), smooth(1, -1, np.abs(y - 22) - 9))
    c = mix(c, lin(232, 238, 247), smooth(.2, 1.4, band_noise((h, w), 9, 34, 133) * .8 + (y / h - .84) * 8))
    put('pole', c, np.where(np.abs(y - 22) < 9, .15, .5))
    # timing board
    w, h, y, x = grid('board')
    c = lin(8, 10, 14) * np.ones((h, w, 1), np.float32)
    c = mix(c, red, (y < 25).astype(float))
    c = mix(c, white, np.maximum(fill(w, h, word(40, 8, 10), 3), fill(w, h, peak(22, 13, 26), 3)))
    amber, pale = lin(255, 176, 40), lin(226, 236, 250)
    for k, (nm, tm) in enumerate((('MOOSE', '1:11.97'), ('YUKI', '1:19.26'), ('BJORN', '1:25.72'), ('YOU', '-:--.--'))):
        c = mix(c, pale, fill(w, h, text(str(k + 1) + '  ' + nm, 10, 34 + k * 23, 12, '700-normal'), 3))
        c = mix(c, amber, fill(w, h, text(tm, 118, 34 + k * 23, 12, '700-normal'), 3))
    c *= (.80 + .2 * ((x % 2 < 1.2) & (y % 2 < 1.2)))[..., None]
    put('board', c, .3)
    w, h, y, x = grid('metal')
    put('metal', lin(156, 161, 168) * (1 + .06 * band_noise((h, w), 4, 16, 141) + .07 * band_noise((h, w), 2, 9, 142, stretch=[12, 1]))[..., None], .4)
    w, h, y, x = grid('white')
    put('white', np.ones((h, w, 3)) * .88 * (1 + .02 * band_noise((h, w), 2, 30, 143))[..., None], .5)
    w, h, y, x = grid('rubber')
    put('rubber', lin(30, 31, 34) * (1 + .16 * band_noise((h, w), 2, 16, 144))[..., None], .7)
    w, h, y, x = grid('start')
    c = red * (1 + .05 * band_noise((h, w), 10, 60, 145))[..., None]
    put('start', mix(c, white, np.maximum(fill(w, h, text('START', 122, 18, 28, '800-italic', True), 3), fill(w, h, peak(216, 32, 60), 3) + fill(w, h, peak(34, 32, 60), 3))), .45)
    w, h, y, x = grid('chequer')
    c = mix(black, white * .95, (((x // 16) + (y // 16)) % 2)) * cloth(h, w, 147, .09)[..., None]
    put('chequer', c, .75)
    save_png(os.path.join(ASSETS, 'alpine_kit_color.png'), np.concatenate([to_srgb(np.clip(rgb, 0, 1)), rough[..., None]], -1))
    print('  alpine_kit_color', N)


# ------------------------------------------------------------------ helpers
def part(k, name, x, y, w, h):
    """uv of a pixel box inside a cell, for s, t in 0..1 from its lower left."""
    X, Y = CELLS[name][:2]
    return lambda s, t: np.stack([(X + x + 1 + np.asarray(s, float) * (w - 2)) / N, 1 - (Y + y + h - 1 - np.asarray(t, float) * (h - 2)) / N], -1)


def lay(k, P, at, col=(1, 1, 1), flip=False):
    """A sheet whose uv come from a function of its row and column shares."""
    P = np.asarray(P, float)
    r, c = P.shape[:2]
    S, T = np.meshgrid(np.linspace(0, 1, c), np.linspace(0, 1, r))
    k.sheet(P, 'white', uv=at(S, T), col=col, flip=flip)


def slab(k, c, size, cell, col=(1, 1, 1), ease=.03, basis=None, along=0):
    """A box whose top edges are rounded over: snow, seats, housings."""
    B = np.eye(3) if basis is None else np.array(basis, float)
    sx, sy, sz = np.array(size, float) / 2
    e = min(ease, sx * .9, sy * .9, sz * 1.8)
    ring = lambda q, z: [(sx - q, -sy + q, z), (sx - q, sy - q, z), (-sx + q, sy - q, z), (-sx + q, -sy + q, z)]
    rows = [ring(0, -sz), ring(0, sz - e), ring(e * .3, sz - e * .3), ring(e, sz)]
    P = np.array([[V(*c) + B.T @ V(*p) for p in row] for row in rows])
    mw, mh = CELLS[cell][4:]
    k.sheet(P, cell, loop=True, S=np.minimum(np.array([0, 2 * sy, 2 * (sx + sy), 2 * (2 * sy + sx), 4 * (sx + sy)]) % (mw * 1.0001), mw), T=np.minimum([0, 2 * sz - e, 2 * sz, 2 * sz + e], mh), col=col)
    top = P[-1]
    k.poly(top, k.uv(cell, [0, min(2 * sy, mw), min(2 * sy, mw), 0], [0, 0, min(2 * sx, mh), min(2 * sx, mh)]), col)


def ball(k, c, q, cell, col=(1, 1, 1), n=14, m=9, lump=0.0, seed=1, squash=1.0, low=-1.0):
    """A lumpy ball. low: where it is cut off underneath, -1 for whole."""
    r = np.random.default_rng(seed)
    ph = np.linspace(math.asin(max(-1, low)), math.pi / 2, m)
    an = np.arange(n) / n * 2 * math.pi
    d = np.stack([np.cos(ph)[:, None] * np.cos(an), np.cos(ph)[:, None] * np.sin(an), np.repeat(np.sin(ph)[:, None], n, 1)], -1)
    s = np.zeros(d.shape[:2])
    for _ in range(9):
        w = unit(r.normal(0, 1, 3)) * r.uniform(2.2, 6.5)
        s += np.sin(d @ w + r.uniform(0, 6)) / 9
    P = V(*c) + d * (q * (1 + lump * s))[..., None] * V(1, 1, squash)
    k.sheet(P, cell, loop=True, col=col)


# ------------------------------------------------------------------ the pieces
RED = (1, 1, 1)


def groomer():
    """A piste machine, 4.8 x 7.6 x 3.2 m: raked cab forward, engine deck behind, blade in front, tiller at the back."""
    k = Kit('groomer')
    y0, z0 = -2.35, 1.0                                  # the nose and the deck
    # The body from the side: forward metres from the nose, metres above the deck.
    line = [(0.02, 0), (0, .62), (.10, .80), (.62, 1.98), (.80, 2.12), (2.18, 2.14), (2.34, 2.02), (2.42, 1.28), (2.6, 1.18), (4.85, 1.06), (5.10, .86), (5.14, 0)]
    half, e = 1.06, .10
    mid = np.mean(line, 0)
    ins = np.array([[p[0] + np.sign(mid[0] - p[0]) * min(e, abs(mid[0] - p[0])), p[1] + (np.sign(mid[1] - p[1]) * min(e, abs(mid[1] - p[1])) if p[1] > 0 else 0)] for p in line])
    line = np.array(line)
    side = part(k, 'catside', 0, 0, 512, 224)
    at = lambda p: (p[0], p[1])
    def flank(sg):
        rim = np.array([(sg * half, y0 + a, z0 + b) for a, b in ins])
        uv = np.array([side(a / 5.2, b / 2.3) for a, b in ins])
        # fan over convex pieces: the cab, and the deck behind it
        for idx in ([0, 1, 2, 3, 4, 5, 6, 7], [0, 7, 8, 9, 10, 11]):
            q = idx if sg < 0 else idx[::-1]
            k.poly(rim[q][::-1] if False else rim[q], uv[q], RED)
    flank(1), flank(-1)
    # round the edge, then across: nose and screen, roof, back of the cab, engine lid, tail
    front = part(k, 'catfront', 0, 0, 224, 224)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    for i in range(len(line) - 1):
        a, b, ia, ib = line[i], line[i + 1], ins[i], ins[i + 1]
        n = unit(np.array([0, -(b[1] - a[1]), (b[0] - a[0])]))     # out of the body
        n = n if i else np.array([0, -1.0, 0])
        for sg in (-1, 1):
            P = [(sg * half, y0 + ia[0], z0 + ia[1]), (sg * (half - e), y0 + a[0], z0 + a[1]), (sg * (half - e), y0 + b[0], z0 + b[1]), (sg * half, y0 + ib[0], z0 + ib[1])]
            uv = [side(q[0] / 5.2, q[1] / 2.3) for q in (ia, a, b, ib)]
            k.poly(P if sg < 0 else P[::-1], np.array(uv if sg < 0 else uv[::-1]), RED)
        w = half - e
        P = [(-w, y0 + a[0], z0 + a[1]), (w, y0 + a[0], z0 + a[1]), (w, y0 + b[0], z0 + b[1]), (-w, y0 + b[0], z0 + b[1])]
        if i <= 3:
            t0, t1 = a[1] / 2.2, b[1] / 2.2
            k.poly(P, np.array([front(.03, t0), front(.97, t0), front(.97, t1), front(.03, t1)]), RED)
        elif i in (4, 5):
            k.poly(P, k.uv('packed', [0, 2, 2, 0], [0, 0, 1.4, 1.4]))
        elif i == 6 or i == 7:
            k.poly(P, k.uv('rubber', [0, 1, 1, 0], [0, 0, 1, 1]), (.8, .8, .9))
        else:
            k.poly(P, k.uv('red', [0, 2, 2, 0], [.8, .8, 1.9, 1.9]), RED)
    slab(k, (0, y0 + 1.42, z0 + 2.17), (1.86, 1.42, .12), 'packed', ease=.09)
    slab(k, (.25, y0 + 3.5, z0 + 1.20), (1.2, 1.5, .13), 'packed', ease=.10)
    k.box((0, .15, .74), (1.75, 5.1, .56), 'rubber', (.75, .75, .8), skip='Z')
    # tracks: an eased belt with steel bars standing proud of it, wheels inside
    pts = []
    for (cy, cz, q, a0, a1) in ((2.28, .53, .51, -90, 80), (-2.24, .52, .50, 100, 270)):
        for a in np.linspace(a0, a1, 7):
            pts.append((cy + q * math.cos(math.radians(a)), cz + q * math.sin(math.radians(a))))
    pts = np.array(pts)
    loop = np.concatenate([pts, pts[:1]])
    ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))])
    for sx in (-1, 1):
        x0, x1 = (sx * 1.02, sx * 2.12) if sx > 0 else (sx * 2.12, sx * 1.02)
        for i in range(len(loop) - 1):
            n = max(1, int(round((ln[i + 1] - ln[i]) / 1.2)))
            for j in range(n):
                p, q = loop[i] + (loop[i + 1] - loop[i]) * j / n, loop[i] + (loop[i + 1] - loop[i]) * (j + 1) / n
                l = np.linalg.norm(q - p)
                k.poly([(x0, p[0], p[1]), (x1, p[0], p[1]), (x1, q[0], q[1]), (x0, q[0], q[1])][::-1], k.uv('tread', [0, 0, l, l], [0, 1.2, 1.2, 0])[::-1])
        total, at_ = ln[-1], 0
        m = int(total / .27)
        for j in range(m):
            d = (j + .5) / m * total
            i = min(np.searchsorted(ln, d) - 1, len(loop) - 2)
            f = (d - ln[i]) / (ln[i + 1] - ln[i])
            p, t = loop[i] + (loop[i + 1] - loop[i]) * f, unit(loop[i + 1] - loop[i])
            o = np.array([t[1], -t[0]])                  # out of the belt
            if o @ (p - [0, .52]) < 0:
                o = -o
            k.box((sx * 1.57, p[0] + o[0] * .03, p[1] + o[1] * .03), (1.14, .055, .075), 'metal', (.8, .82, .88), basis=[(1, 0, 0), (0, t[0], t[1]), (0, -t[1], t[0])], skip='z')
        # the side of the belt, closed with a dark web, and five wheels on it
        for xx, nx in ((sx * 2.12, sx), (sx * 1.02, -sx)):
            c = pts.mean(0)
            for i in range(len(loop) - 1):
                p, q = loop[i], loop[i + 1]
                P = [(xx, c[0], c[1]), (xx, p[0], p[1]), (xx, q[0], q[1])]
                k.poly(P if nx > 0 else P[::-1], k.uv('rubber', [.5, .2, .8], [.5, .1, .1]), (.55, .55, .6))
        for y, q in ((-2.24, .41), (-1.3, .36), (-.42, .36), (.46, .36), (1.34, .36), (2.28, .42)):
            z = .52 if abs(y) > 2 else .41
            an = np.arange(12) / 12 * 2 * math.pi
            R = lambda xx, s: [(xx, y + q * s * math.cos(a), z + q * s * math.sin(a)) for a in an]
            k.sheet([R(sx * 2.12, 1), R(sx * 2.19, .97)], 'rubber', loop=True, S=np.linspace(0, 1, 13), T=[0, .1], flip=sx < 0)
            f = R(sx * 2.19, .97)
            u = np.array([part(k, 'wheel', 0, 0, 96, 96)(.5 + .5 * math.cos(a), .5 + .5 * math.sin(a)) for a in an])
            k.poly(f if sx > 0 else f[::-1], u if sx > 0 else u[::-1])
        slab(k, (sx * 1.60, .05, 1.30), (1.16, 4.3, .10), 'red', RED, .04)
        slab(k, (sx * 1.62, .5, 1.40), (1.0, 2.9, .12), 'packed', ease=.10)
        k.box((sx * 1.60, -2.12, 1.20), (1.16, .10, .30), 'rubber')
        # step, mirror, grab rail, work lamps
        k.box((sx * 1.30, -1.0, 1.42), (.42, .55, .05), 'metal', (.6, .62, .68))
        k.tube([(sx * 1.05, -1.85, 2.70), (sx * 1.36, -2.12, 2.78), (sx * 1.44, -2.12, 2.50)], .022, 4, 'rubber')
        slab(k, (sx * 1.46, -2.12, 2.42), (.24, .07, .44), 'rubber', ease=.03)
        k.tube([(sx * 1.10, .12, 1.5), (sx * 1.14, .12, 2.6)], .022, 4, 'metal', (.4, .4, .44))
        for x in (.35, .78):
            slab(k, (sx * x, y0 + .72, z0 + 2.24), (.26, .16, .17), 'rubber', ease=.03)
            k.panel((sx * x - .10, y0 + .635, z0 + 2.17), (1, 0, 0), (0, 0, 1), .20, .13, 'white', (1.1, 1.05, .92), fit=True)
    k.tube([(-.9, y0 + .76, z0 + 2.15), (.9, y0 + .76, z0 + 2.15)], .025, 4, 'rubber')
    an = np.arange(8) / 8 * 2 * math.pi
    R = lambda q, z: [(.62 + q * math.cos(a), y0 + 1.75 + q * math.sin(a), z) for a in an]
    k.sheet([R(.09, z0 + 2.2), R(.085, z0 + 2.38), R(.05, z0 + 2.42)], 'white', loop=True, S=np.linspace(0, 1, 9), T=[0, .5, 1], ends=(False, True), col=(1.1, .42, .04))
    k.tube([(-.78, y0 + 2.75, z0 + 1.1), (-.78, y0 + 2.75, z0 + 2.05), (-.78, y0 + 2.90, z0 + 2.2)], [.07, .07, .075], 7, 'metal', (.75, .72, .7), ends=(False, True))
    for sx in (-1, 1):
        k.tube([(sx * .92, y0 + 2.7, z0 + 1.12), (sx * .92, y0 + 2.7, z0 + 1.62), (sx * .92, y0 + 4.7, z0 + 1.55), (sx * .92, y0 + 4.7, z0 + 1.0)], .024, 4, 'rubber')
    # blade: hollow, wings turned in, held by two arms and a ram
    prof = [(-.10, .06), (.06, .30), (.13, .60), (.10, .90), (-.04, 1.18), (-.12, 1.28)]
    xs = [(-2.45, -.42), (-1.62, 0), (0, .02), (1.62, 0), (2.45, -.42)]
    ub = part(k, 'blade', 0, 0, 288, 144)
    for f in (0, .06):
        P = np.array([[(x, -3.42 + d + a + f, z) for x, d in xs] for a, z in prof])
        S, T = np.meshgrid([(x + 2.45) / 4.9 for x, _ in xs], np.linspace(0, 1, len(prof)))
        k.sheet(P, 'blade', uv=ub(S, T), col=(1, 1, 1) if not f else (.5, .5, .55), flip=bool(f))
    for sx in (-1, 1):
        k.tube([(sx * .62, -2.2, .62), (sx * .95, -3.25, .50)], .085, 6, 'rubber')
        k.tube([(sx * .40, -2.3, 1.10), (sx * .55, -3.28, .86)], [.05, .035], 6, 'metal')
    k.box((0, -3.22, .62), (2.6, .12, .34), 'rubber')
    # tiller: a hood over the drum, then the comb that leaves the corduroy
    for sx in (-1, 1):
        k.tube([(sx * .55, 2.4, .95), (sx * .75, 3.15, .72)], .08, 6, 'rubber')
    hood = [(2.86, .30), (2.90, .66), (3.10, .82), (3.42, .80), (3.62, .52)]
    k.sheet([[(x, y, z) for x in (2.32, 0, -2.32)] for y, z in hood], 'red', S=[0, 1.3, 2.6], T=[0, .4, .8, 1.2, 1.6])
    for sx in (-1, 1):
        P = [(sx * 2.32, y, z) for y, z in hood]
        k.poly(P if sx < 0 else P[::-1], k.uv('red', [0, .3, .5, .7, .9], [0, .4, .5, .5, .3]))
    k.tube([(-2.28, 3.24, .36), (2.28, 3.24, .36)], .27, 9, 'metal', (.45, .45, .5))
    k.sheet([[(x, y, z) for x in (2.3, 0, -2.3)] for y, z in ((3.60, .52), (3.86, .14), (4.22, .05))], 'rubber', S=[0, .5, 1], T=[0, .5, 1])
    k.write(ao=.85, reach=1.6, most=3400)


def ski(k, which, foot, up, face, long=1.72, tint=(1, 1, 1)):
    """One ski standing on its tail. foot: tail end. up: along it. face: the way its top looks."""
    up, face = unit(V(*up)), V(*face)
    face = unit(face - up * (face @ up))
    side = np.cross(up, face)
    top = part(k, 'skis', which * 32, 0, 32, 512)
    n = [(0, .038, 0), (.10, .050, 0), (.5, .034, .006), (.86, .056, 0), (.94, .046, .03), (1, .012, .085)]
    P = np.array([[V(*foot) + up * t * long + side * s * w + face * (lift + .012) for s in (-1, 1)] for t, w, lift in n])
    uv = np.array([[top(.5 + .5 * s * w / .056, t) for s in (-1, 1)] for t, w, _ in n])
    k.sheet(P, 'skis', uv=uv, col=tint, flip=True)
    B = P - face * .022
    k.sheet(B, 'rubber', S=[0, 1], T=np.linspace(0, 1, 6), col=(.7, .7, .75))
    for j, fl in ((0, False), (1, True)):
        k.sheet(np.stack([B[:, j], P[:, j]], 1), 'metal', S=[0, .1], T=np.linspace(0, 1, 6), flip=not fl)
    mid = V(*foot) + up * long * .46
    B3 = [side, up, face]
    k.box(mid + up * .16 + face * .045, (.06, .10, .06), 'rubber', basis=B3)
    k.box(mid - up * .15 + face * .055, (.065, .13, .08), 'rubber', (1.3, .5, .4), basis=B3)


def ski_rack():
    """A timber rail with skis and poles leaning on it, 3 m."""
    k = Kit('ski_rack')
    for x in (-1.36, 1.36):
        k.box((x, 0, .52), (.13, .13, 1.16), 'timber', along=2)
        k.box((x, .30, .45), (.10, .74, .10), 'timber', basis=[(1, 0, 0), (0, .62, .78), (0, -.78, .62)], along=1)
        k.box((x, .28, .02), (.12, 1.0, .10), 'timber', along=1)
    for z, y in ((1.10, 0), (.42, -.02)):
        k.box((0, y, z), (3.05, .10, .13), 'timber', along=0)
    x = np.linspace(-1.5, 1.5, 9)
    wob = rough_line(9, .02, 5, 1)
    P = [[(q, y, z + w * (y == 0)) for q, w in zip(x, wob)] for y, z in ((-.075, 1.165), (-.06, 1.225), (0, 1.255), (.06, 1.22), (.075, 1.165))]
    k.sheet(P, 'packed', S=np.linspace(0, 2, 9), T=np.linspace(0, .5, 5), flip=False)
    r = np.random.default_rng(3)
    for j, (px, which) in enumerate(zip((-1.10, -.66, -.20, .28, .72, 1.12), (0, 1, 2, 3, 6, 7))):
        lean = r.uniform(-.05, .05)
        for d in (-.062, .062):
            foot = (px + d, -.52 + r.uniform(-.02, .02), .02)
            ski(k, which, foot, (lean, .40, 1.02), (0, -1, .35), 1.62 + .05 * (j % 3))
        if j % 2 == 0:
            for d in (.17, .21):
                a, b = V(px + d, -.40, .04), V(px + d + lean, -.03, 1.20)
                k.tube([a, b], [.009, .010], 4, 'metal', ((.9, .2, .15), (.2, .35, .9), (.25, .25, .28))[j // 2])
                k.tube([b, b + (b - a) * .10], [.017, .018], 5, 'rubber', ends=(False, True))
                an = np.arange(6) / 6 * 2 * math.pi
                c = a + (b - a) * .06
                k.poly([c + V(.05 * math.cos(q), .05 * math.sin(q), 0) for q in an], k.uv('rubber', [.5] * 6, [.5] * 6))
    # snow trodden up along the foot of it
    P = [[(q, y, z + .5 * w * (0 < i < 3)) for q, w in zip(np.linspace(-1.75, 1.75, 9), wob)] for i, (y, z) in enumerate(((-.85, -.06), (-.5, .07), (.1, .10), (.75, -.06)))]
    k.sheet(P, 'packed', S=np.linspace(0, 2, 9), T=np.linspace(0, 1, 4))
    k.write(ao=.8, reach=1.0, most=1500)


def snowman():
    """Rolled by children: three lumpy balls, a bent hat, a real scarf."""
    k = Kit('snowman')
    an = np.arange(14) / 14 * 2 * math.pi
    ball(k, (0, 0, .58), .74, 'packed', n=16, m=9, lump=.10, seed=4, squash=.88, low=-.8)
    ball(k, (.05, -.02, 1.47), .52, 'packed', n=14, m=8, lump=.09, seed=9, squash=.92)
    ball(k, (.02, -.06, 2.14), .36, 'packed', n=14, m=8, lump=.07, seed=2, squash=.96)
    ring = lambda q, z, s: [(q * (1 + .12 * math.sin(3 * a + s)) * math.cos(a), q * (1 + .12 * math.sin(3 * a + s)) * math.sin(a), z) for a in an]
    k.sheet([ring(1.18, -.08, 0), ring(.86, .10, 1), ring(.62, .24, 2)], 'packed', loop=True, S=np.linspace(0, 2, 15), T=[0, .4, .7])
    # coal, turned every way
    r = np.random.default_rng(8)
    def lump(c, q):
        ball(k, c, q, 'coal', n=5, m=4, lump=.45, seed=int(r.integers(99)))
    for sx in (-1, 1):
        lump((.02 + sx * .125, -.375, 2.24), .042)
    for i in range(5):
        a = (i - 2) * .30
        lump((.02 + .19 * math.sin(a), -.06 - .335 * math.cos(a * .9), 2.045 - .05 * math.cos(a * 1.5)), .024)
    for z, y in ((1.70, -.475), (1.50, -.53), (1.28, -.505)):
        lump((.05, y, z), .045)
    nose = np.array([(.02, -.36, 2.15), (.03, -.52, 2.145), (.05, -.68, 2.12), (.06, -.80, 2.085)])
    k.tube(nose, [.062, .048, .030, .008], 7, 'white', (.92, .30, .05))
    # scarf: a thick soft loop and two tails, one blown back
    a = np.linspace(0, 2 * math.pi, 15)[:-1]
    P = []
    for z, q in ((1.79, .30), (1.77, .40), (1.84, .455), (1.93, .43), (1.98, .33)):
        P.append([(.04 + q * (1 + .05 * math.sin(5 * t)) * math.cos(t), -.04 + q * (1 + .05 * math.sin(5 * t)) * math.sin(t), z + .035 * math.sin(2 * t + 1)) for t in a])
    k.sheet(P, 'knit', loop=True, S=np.linspace(0, .5, 15), T=[0, .12, .25, .37, .5])
    for x0, out, l, sw in ((-.16, -.46, .62, -.10), (.02, -.50, .50, .16)):
        rows = [[(x0 + w + sw * t * t, out - .10 * math.sin(t * 2.2) + (.02 if w else 0), 1.86 - l * t) for w in (-.085, 0, .085)] for t in np.linspace(0, 1, 6)]
        k.sheet(rows, 'knit', S=[0, .1, .2], T=np.linspace(0, .5, 6))
        rows = [[(p[0], p[1] + .03, p[2]) for p in row] for row in rows]
        k.sheet(rows, 'knit', S=[0, .1, .2], T=np.linspace(0, .5, 6), flip=True)
    # felt hat, a little crushed, snow in the brim
    c, ti = V(.02, -.05, 2.44), .13
    def hat(q, z, d=0.0):
        return [c + V(q * math.cos(t) + (z + .0) * ti * 1.0 + d, q * math.sin(t) * .97, z + q * math.cos(t) * -ti) for t in an]
    k.sheet([hat(.24, .02), hat(.42, -.01), hat(.425, .02), hat(.255, .05), hat(.245, .22), hat(.262, .43, .02), hat(.235, .46, .02)], 'felt', loop=True, S=np.linspace(0, 1, 15), T=[0, .15, .2, .35, .6, .9, 1], ends=(False, True))
    k.sheet([hat(.262, .06), hat(.256, .14)], 'knit', loop=True, S=np.linspace(0, .5, 15), T=[.0, .06], col=(.8, .8, .8))
    k.sheet([hat(.40, .025), hat(.36, .055), hat(.262, .062)], 'packed', loop=True, S=np.linspace(0, 2, 15), T=[0, .1, .2])
    k.sheet([hat(.24, .462, .02), hat(.17, .50, .02), hat(.03, .515, .02)], 'packed', loop=True, S=np.linspace(0, 2, 15), T=[0, .2, .4], ends=(False, True))
    # twig arms
    for sx, up in ((-1, .55), (1, .18)):
        a = V(.05 + sx * .42, -.05, 1.62)
        e = a + V(sx * .40, -.10, .16 + up * .2)
        h = e + V(sx * .30, -.06, .10 + up * .5)
        k.tube([a, e, h], [.030, .024, .015], 5, 'bark', (1.1, 1, .95))
        for dx, dz in ((.10, .17), (.17, .04), (.02, .20)):
            k.tube([e + (h - e) * .75, h + V(sx * dx, -.04, dz)], [.013, .006], 3, 'bark')
        k.tube([e, e + V(sx * .04, .05, .22)], [.013, .006], 3, 'bark')
    k.write(ao=.75, reach=1.0, most=1700)


def trail_sign():
    """A peeled post with three painted boards and the resort's plate, 3 m."""
    k = Kit('trail_sign')
    r = np.random.default_rng(5)
    zs = np.linspace(-.3, 2.95, 7)
    k.tube([(.012 * math.sin(z * 3), .010 * math.cos(z * 2), z) for z in zs], [.105, .10, .095, .092, .090, .088, .085], 9, 'timber', (.92, .9, .9), ends=(False, True), T=np.linspace(0, 2.4, 7))
    an = np.arange(10) / 10 * 2 * math.pi
    cap = lambda q, z: [(q * math.cos(a), q * math.sin(a), z + .012 * math.sin(3 * a)) for a in an]
    k.sheet([cap(.10, 2.94), cap(.135, 2.98), cap(.12, 3.07), cap(.04, 3.12)], 'packed', loop=True, S=np.linspace(0, 1, 11), T=[0, .2, .4, .6], ends=(True, True))
    k.sheet([[(q * math.cos(a), q * math.sin(a), z) for a in an] for q, z in ((.62, -.06), (.30, .10), (.10, .17))], 'packed', loop=True, S=np.linspace(0, 2, 11), T=[0, .4, .7])
    for i, (z, sg, turn) in enumerate(((2.42, 1, -.10), (1.98, -1, .12), (1.54, 1, .05))):
        c, s = math.cos(turn), math.sin(turn)
        w, h, t = 1.62, .36, .05
        roll = r.uniform(-.025, .025)
        def place(u, v, d):                              # u along the board, v up, d out of it toward the reader
            return V(u * c - d * s * -1 * 0 + 0, u * s, 0) * 1.0 + V(s * d, -c * d, 0) + V(0, 0, z + v + u * roll)
        x0, x1 = (-.34, w - .34) if sg > 0 else (-(w - .34), .34)
        tip = .17
        o = [(x0, -h / 2), (x1 - tip, -h / 2), (x1, 0), (x1 - tip, h / 2), (x0, h / 2)] if sg > 0 else [(x0 + tip, -h / 2), (x1, -h / 2), (x1, h / 2), (x0 + tip, h / 2), (x0, 0)]
        uvf = part(k, 'signs', 0, i * 64, 256, 64)
        U = lambda p, back=False: uvf((x1 - p[0]) / w if back else (p[0] - x0) / w, (p[1] + h / 2) / h)
        F, Bk = [place(*p, .115 + t) for p in o], [place(*p, .115) for p in o]
        k.poly(F, np.array([U(p) for p in o]))
        k.poly(Bk[::-1], k.uv('timber', [1, .8, .4, .2, 0], [0, .4, .4, .4, 0]), (.8, .8, .8))
        for a in range(5):
            b = (a + 1) % 5
            k.poly([F[b], F[a], Bk[a], Bk[b]][::1], k.uv('timber', [0, .3, .3, 0], [0, 0, .05, .05]), (.75, .72, .7))
        us = np.linspace(o[-1][0] if sg > 0 else x0 + tip, x1 - tip if sg > 0 else x1, 7)
        hump = rough_line(7, .012, i + 3, 1)
        P = [[place(u, h / 2 + q + (hump[j] if q > .02 else 0), .115 + d) for j, u in enumerate(us)] for d, q in ((t + .012, -.012), (t + .010, .035), (t * .5, .062), (-.010, .035), (-.012, -.012))]
        k.sheet(P, 'packed', S=np.linspace(0, 1.4, 7), T=np.linspace(0, .2, 5), flip=False)
        for u in (-.05, .05):
            q = place(u, 0, .115 + t + .006)
            k.poly([q + V(.016 * math.cos(a), 0, .016 * math.sin(a)) for a in np.arange(6) / 6 * 2 * math.pi], k.uv('metal', [.5] * 6, [.5] * 6))
    plate = part(k, 'signs', 0, 192, 256, 32)
    k.box((0, -.115, 2.78), (1.30, .04, .20), 'metal', (.4, .4, .44))
    k.poly([(-.64, -.137, 2.69), (.64, -.137, 2.69), (.64, -.137, 2.87), (-.64, -.137, 2.87)], np.array([plate(0, 0), plate(1, 0), plate(1, 1), plate(0, 1)]))
    k.write(ao=.7, reach=.8, most=560)


def feather_flags():
    """Three tall flags in a row, 4.9 m wide, red, white and navy."""
    k = Kit('feather_flags')
    n = 14
    t = np.concatenate([np.linspace(0, .74, 6), .74 + .26 * np.sin(np.linspace(0, 1, 9)[1:] * math.pi / 2)])
    for j, (x0, y0, high, sway) in enumerate(((-1.95, .12, 4.6, .3), (0, -.10, 5.1, 1.4), (1.95, .06, 4.5, 2.6))):
        bow = np.clip((t - .74) / .26, 0, 1)
        over = .80 * (1 - np.sqrt(np.clip(1 - bow ** 2, 0, 1)))
        lead = np.stack([-.42 + over, .06 * bow, .62 + high * t], -1)
        wide = np.maximum(.84 - .05 * (1 - t) - over, .03)
        at = part(k, 'flags', j * 85, 0, 84, 400)
        P, U = np.zeros((n, 5, 3)), np.zeros((n, 5, 2))
        for i in range(n):
            for m, f in enumerate((0, .25, .5, .75, 1)):
                fold = (.085 * math.sin(5.2 * t[i] + f * 3.2 + sway) + .035 * math.sin(13 * t[i] - f * 5 + sway)) * f ** .7
                P[i, m] = (x0 + lead[i, 0] + wide[i] * f, y0 + lead[i, 1] + fold + .06 * f * f, lead[i, 2] - .04 * f - .10 * f * bow[i])
                U[i, m] = at(np.clip((lead[i, 0] + wide[i] * f + .42) / .86, 0, 1), t[i])
        k.sheet(P, 'flags', uv=U)
        # Read the right way round from behind too.
        V2 = U.copy()
        V2[..., 0] = at(1, 0)[0] + at(0, 0)[0] - U[..., 0]
        k.sheet(P + V(0, .012, 0), 'flags', uv=V2, flip=True)
        pole = np.concatenate([[[x0 - .43, y0, -.4]], V(x0, y0, 0) + lead[[0, 5, 8, 11, 13]] - V(.012, 0, 0)])
        k.tube(pole, [.034, .030, .024, .016, .012, .008], 5, 'rubber')
        an = np.arange(8) / 8 * 2 * math.pi
        ring = lambda q, z: [(x0 - .43 + q * math.cos(a), y0 + q * math.sin(a), z + .02 * math.sin(3 * a)) for a in an]
        k.sheet([ring(.42, -.06), ring(.20, .09), ring(.05, .14)], 'packed', loop=True, S=np.linspace(0, 1, 9), T=[0, .3, .5])
    k.write(ao=.45, reach=.9, most=900)


def race_gate(name, row):
    """Two spring poles with the panel laced between them, 1.7 x 1.9 m."""
    k = Kit(name)
    tint = (.80, .045, .05) if row == 0 else (.045, .16, .62)
    an = np.arange(8) / 8 * 2 * math.pi
    for sx in (-1, 1):
        x = sx * .80
        k.tube([(x, 0, .20), (x, 0, 1.0), (x + sx * .012, 0, 1.72), (x + sx * .02, 0, 1.92)], [.0165, .0165, .016, .014], 6, 'white', tint, ends=(False, True))
        k.tube([(x, 0, -.3), (x, 0, .08), (x, 0, .22)], [.028, .028, .022], 6, 'rubber', ends=(False, True))
        ring = lambda q, z: [(x + q * math.cos(a), q * math.sin(a), z + .015 * math.sin(2 * a + sx)) for a in an]
        k.sheet([ring(.34, -.06), ring(.17, .06), ring(.03, .10)], 'packed', loop=True, S=np.linspace(0, 1, 9), T=[0, .3, .5])
    at = part(k, 'panels', 0, row * 128, 256, 128)
    s = np.linspace(-1, 1, 9)
    for f in (1, -1):
        P, U = np.zeros((5, 9, 3)), np.zeros((5, 9, 2))
        for i, v in enumerate(np.linspace(0, 1, 5)):
            for j, u in enumerate(s):
                sag = .045 * (1 - u * u)
                y = -.02 - .05 * (1 - u * u) * (.6 + .4 * math.sin(v * 3)) + .014 * math.sin(u * 9 + v * 4) * (1 - u * u) + (.010 if f < 0 else 0)
                P[i, j] = (u * .785, y, .98 + v * .80 - sag * (v if v > .5 else -.35 * (1 - v)))
                U[i, j] = at((u * f + 1) / 2, v)
        k.sheet(P, 'panels', uv=U, flip=f < 0)
    for sx in (-1, 1):                                   # the ties
        for z in (1.0, 1.26, 1.52, 1.76):
            k.box((sx * .795, 0, z), (.045, .045, .022), 'white', (.9, .9, .95), skip='zZ')
    k.write(ao=.5, reach=.6, most=440)


def race_gate_red():
    race_gate('race_gate_red', 0)


def race_gate_blue():
    race_gate('race_gate_blue', 1)


def marker_pole():
    """The pole at the edge of the run: 2.1 m, scuffed, standing in its own little heap."""
    k = Kit('marker_pole')
    k.tube([(0, 0, -.2), (0, 0, .7), (.006, 0, 1.4), (.012, 0, 2.05)], [.038, .037, .036, .034], 7, 'pole', T=[0, .75, 1.45, 2.2], ends=(False, False))
    k.tube([(.012, 0, 2.05), (.012, 0, 2.10)], [.040, .026], 7, 'rubber', ends=(True, True))
    an = np.arange(7) / 7 * 2 * math.pi
    ring = lambda q, z: [(q * math.cos(a), q * math.sin(a), z) for a in an]
    k.sheet([ring(.30, -.05), ring(.14, .07), ring(.03, .12)], 'packed', loop=True, S=np.linspace(0, 1, 8), T=[0, .3, .5])
    k.write(ao=.5, reach=.5, most=110)


def felled_log():
    """A trunk across the run. One long, one thick: the game stretches it, about seven times along x."""
    k = Kit('felled_log')
    n, m = 18, 9
    r = np.random.default_rng(6)
    an = np.arange(n) / n * 2 * math.pi
    lob = [(int(q), r.uniform(0, 6), r.uniform(.008, .022)) for q in (2, 3, 5, 7, 9)]
    def rad(a, x):
        return .475 * (1 + .03 * x) * (1 + sum(c * math.sin(q * a + p + x * 2.4 * (q % 3)) for q, p, c in lob) + .012 * math.sin(x * 31 + a * 2))
    xs = np.linspace(-.5, .5, m)
    P = np.array([[(x, rad(a, x) * math.cos(a), .47 + rad(a, x) * math.sin(a)) for a in an] for x in xs])
    S = np.linspace(0, 3.2, n + 1)
    U = np.zeros((m, n + 1, 2))
    for i in range(m):
        U[i] = k.uv('bark', np.full(n + 1, (xs[i] + .5) * 6), S)
    k.sheet(P, 'bark', loop=True, uv=U)
    at = part(k, 'rings', 0, 0, 128, 128)
    for x, row, fl in ((-.5, P[0], True), (.5, P[-1], False)):
        q = [at(.5 + (p[1]) / 1.02, .5 + (p[2] - .47) / 1.02) for p in row]
        c = (x + (.006 if x > 0 else -.006), 0, .47)
        cu = at(.5, .5)
        for i in range(n):
            j = (i + 1) % n
            T, UU = [c, row[i], row[j]], [cu, q[i], q[j]]
            k.poly(T[::-1] if fl else T, np.array(UU[::-1] if fl else UU))
    # snow along the top, thick in the middle, its edge wandering
    cols = 11
    w0, w1 = rough_line(cols, .10, 3, 2), rough_line(cols, .10, 8, 2)
    X = np.linspace(-.493, .493, cols)
    rows = []
    for f in np.linspace(0, 1, 7):
        row = []
        for i, x in enumerate(X):
            a = math.radians(38) - w0[i] + f * (math.radians(104) + w0[i] + w1[i])
            lift = .075 * math.sin(f * math.pi) ** .6 * (.75 + .25 * math.sin(i * 1.7))
            end = 1 if 0 < i < cols - 1 else .35
            q = rad(a, x) + .004 + lift * end
            row.append((x, q * math.cos(a), .47 + q * math.sin(a)))
        rows.append(row)
    k.sheet(rows, 'packed', S=np.linspace(0, 2, cols), T=np.linspace(0, .5, 7), flip=True)
    k.write(ao=.6, reach=.7, most=620)


def start_hut():
    """The starter's hut: 5.6 x 4.4 m of timber on a stone footing, a deep roof, a porch over the window that looks at the line."""
    k = Kit('start_hut')
    hx, hd, z0, ze, zr = 2.8, 2.2, .1, 3.25, 5.15
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
    sl = (zr - ze) / hd
    k.box((0, 0, -1.6), (2 * hx + .3, 2 * hd + .3, 3.4), 'metal', (.50, .48, .46), skip='zZ')
    k.box((0, 0, .10), (2 * hx + .36, 2 * hd + .36, .12), 'packed')
    for o, a in (((-hx, -hd, z0), X), ((hx, hd, z0), -X)):
        k.panel(o, a, Z, 2 * hx, ze - z0, 'timber')
    gable = [(-sl, 1, ze - z0), (sl, 1, ze - z0 + sl * 2 * hd)]
    for o, a in (((hx, -hd, z0), Y), ((-hx, hd, z0), -Y)):
        k.panel(o, a, Z, 2 * hd, zr - z0, 'timber', clip=gable)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.box((sx * hx, sy * hd, (z0 + ze) / 2), (.20, .20, ze - z0), 'timber', (.66, .62, .6), along=2)
    # roof: boards, a fascia, then half a metre of snow with a soft lip
    ox, oy = .55, .70
    lead = [(-hd - oy, ze - sl * oy), (0, zr), (hd + oy, ze - sl * oy)]
    n = unit(V(0, -sl, 1))
    for sg in (-1, 1):
        a, b = V(0, sg * (hd + oy), ze - sl * oy), V(0, 0, zr)
        w = hx + ox
        up = V(0, sg * sl, 1) / math.hypot(sl, 1)
        for d, cell, col, fl in ((.02, 'timber', (.55, .52, .5), True), (.14, 'timber', (.6, .56, .54), False)):
            P = [[(x, a[1] + (b[1] - a[1]) * t + up[1] * d, a[2] + (b[2] - a[2]) * t + up[2] * d) for x in (-w, w)] for t in (0, 1)]
            k.sheet(P, cell, S=[0, 2.4], T=[0, 2.4], col=col, flip=(sg > 0) != fl)
        k.box((0, a[1], a[2] + .06), (2 * w + .06, .06, .24), 'timber', (.62, .58, .55), along=0)
        for sx in (-1, 1):
            c = (a + b) / 2 + V(sx * w, 0, 0) + up * .07
            l = np.linalg.norm(b - a)
            d = unit(b - a)
            k.box(c, (.07, l + .1, .26), 'timber', (.62, .58, .55), basis=[(1, 0, 0), d, np.cross(V(1, 0, 0), d)], along=1)
        m = 9
        xs = np.linspace(-w - .04, w + .04, m)
        e1 = rough_line(m, .05, 5 + sg, 1)
        rows = []
        for t, h in ((-.035, -.02), (-.055, .20), (-.02, .36), (.25, .44), (.7, .42), (1.0, .40)):
            rows.append([(x, a[1] + (b[1] - a[1]) * t + up[1] * (h + .13), a[2] + (b[2] - a[2]) * t + up[2] * (h + .13) + (e1[i] if t < .3 and h > 0 else 0) - (.10 if i in (0, m - 1) and h > .2 else 0)) for i, x in enumerate(xs)])
        k.sheet(rows, 'packed', S=np.linspace(0, 2, m), T=np.linspace(0, 2, 6), flip=sg > 0)
        for i, fl in ((0, sg > 0), (m - 1, sg < 0)):     # close the ends of the snow
            q = [row[i] for row in rows] + [tuple(b + up * .13 + V(xs[i], 0, 0)), tuple(a + up * .13 + V(xs[i], 0, 0))]
            k.poly(q if not fl else q[::-1], k.uv('packed', np.linspace(0, 1, 8), [0, .2, .4, .5, .5, .5, 0, 0]))
    # front: a wide window in a heavy frame (the light in it is drawn by the game), a door, the board with the word on it
    f = -hd
    k.panel((-1.55, f - .012, 1.25), X, Z, 2.5, 1.15, 'rubber', (.5, .5, .55), fit=True)
    for x in (-1.60, -.72, .12, 1.0):
        k.box((x, f - .05, 1.82), (.10, .12, 1.34), 'timber', (.62, .58, .55), along=2)
    for z in (1.18, 2.46):
        k.box((-.30, f - .06, z), (2.9, .16, .11), 'timber', (.62, .58, .55), along=0)
    slab(k, (-.30, f - .16, 1.27), (2.8, .22, .09), 'packed', ease=.07)
    k.box((1.85, f - .04, 1.25), (1.02, .10, 2.2), 'timber', (.45, .34, .28), along=2)
    k.box((1.85, f - .10, 1.75), (.5, .04, .6), 'rubber', (.8, 1, 1.4))
    k.tube([(1.48, f - .12, 1.25), (1.48, f - .12, 1.05)], .02, 4, 'metal')
    at = part(k, 'start', 0, 0, 256, 64)
    k.box((0, f - .42, 3.02), (3.6, .10, .86), 'metal', (.4, .4, .44))
    k.poly([(-1.76, f - .475, 2.62), (1.76, f - .475, 2.62), (1.76, f - .475, 3.42), (-1.76, f - .475, 3.42)], np.array([at(0, 0), at(1, 0), at(1, 1), at(0, 1)]))
    slab(k, (0, f - .42, 3.50), (3.66, .20, .12), 'packed', ease=.09)
    # porch step, a bench, a stove pipe
    k.box((.1, f - .62, .12), (4.6, 1.1, .12), 'timber', along=0)
    for x in (-2.1, .1, 2.3):
        k.box((x, f - 1.05, -.6), (.14, .14, 1.4), 'timber', (.6, .56, .54), along=2)
    k.tube([(1.7, .8, 3.9), (1.7, .8, 5.6)], .13, 8, 'metal', (.55, .55, .6))
    k.tube([(1.7, .8, 5.62), (1.7, .8, 5.74)], [.21, .05], 8, 'metal', (.5, .5, .55), ends=(True, True))
    k.write(ao=.8, reach=2.2, most=1100)


def ice_hut():
    """A fisherman's hut on the shore: 2.3 x 2.7 m, tarred boards, a stove going."""
    k = Kit('ice_hut')
    hx, hd, z0, ze, zr = 1.15, 1.35, .12, 2.15, 2.95
    X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
    paint_ = (1.15, .42, .34)
    k.box((0, 0, -.5), (2 * hx - .1, 2 * hd - .1, 1.2), 'rubber', skip='zZ')
    sl = (zr - ze) / hx
    gable = [(-sl, 1, ze - z0), (sl, 1, ze - z0 + sl * 2 * hx)]
    for o, a, w, cl in (((-hx, -hd, z0), X, 2 * hx, gable), ((hx, hd, z0), -X, 2 * hx, gable), ((hx, -hd, z0), Y, 2 * hd, None), ((-hx, hd, z0), -Y, 2 * hd, None)):
        if cl:
            k.panel(o, a, Z, w, zr - z0, 'timber', paint_, clip=cl)
        else:
            k.panel(o, a, Z, w, ze - z0, 'timber', paint_)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.box((sx * hx, sy * hd, (z0 + ze) / 2), (.11, .11, ze - z0), 'white', (.8, .78, .74), along=2)
    m = 7
    ys = np.linspace(-hd - .28, hd + .28, m)
    for sg in (-1, 1):
        a, b = (sg * (hx + .26), ze - sl * .26), (0, zr)
        up = V(sg * sl, 0, 1) / math.hypot(sl, 1)
        P = [[(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t + .02) for y in (ys[0], ys[-1])] for t in (0, 1)]
        k.sheet(P, 'timber', S=[0, 2.4], T=[0, 1.4], col=(.5, .46, .44), flip=sg > 0)
        k.box((a[0], 0, a[1] + .03), (.05, 2 * hd + .6, .12), 'white', (.75, .73, .70), along=1)
        e1 = rough_line(m, .03, 7 + sg, 1)
        rows = [[(a[0] + (b[0] - a[0]) * t + up[0] * h, y, a[1] + (b[1] - a[1]) * t + up[2] * h + (e1[i] if 0 < t < .5 else 0)) for i, y in enumerate(ys)] for t, h in ((-.03, .03), (-.05, .14), (.05, .24), (.5, .27), (1, .24))]
        k.sheet(rows, 'packed', S=np.linspace(0, 2, m), T=np.linspace(0, 1, 5), flip=sg < 0)
        for i, fl in ((0, sg < 0), (m - 1, sg > 0)):
            q = [r_[i] for r_ in rows] + [(b[0], ys[i], b[1] + .03)]
            k.poly(q[::-1] if fl else q, k.uv('packed', [0, .1, .3, .6, .9, .9], [0, .1, .2, .25, .2, 0]))
    k.box((-.25, -hd - .03, 1.02), (.84, .07, 1.78), 'timber', (.5, .40, .34), along=2)
    k.box((.68, -hd - .02, 1.42), (.46, .05, .46), 'rubber', (.6, .8, 1.1))
    for z in (1.17, 1.67):
        k.box((.68, -hd - .05, z), (.58, .06, .06), 'white', (.8, .78, .74))
    for x in (.42, .68, .94):
        k.box((x, -hd - .05, 1.42), (.05, .06, .5), 'white', (.8, .78, .74))
    k.tube([(.55, .45, 2.4), (.55, .45, 3.55)], .075, 7, 'metal', (.4, .4, .44))
    k.tube([(.55, .45, 3.56), (.55, .45, 3.66)], [.14, .03], 7, 'metal', (.4, .4, .44), ends=(True, True))
    k.box((0, -hd - .45, .08), (1.9, .8, .10), 'timber', along=0)
    k.write(ao=.75, reach=1.4, most=420)


def grandstand():
    """Five rows of benches on a steel frame under a canopy, 18 m. The game sits the people in it."""
    k = Kit('grandstand')
    row = lambda r: (.66 + r * .9, -1.6 + r * 1.4)        # bench height and depth, the front row nearest the run
    T = (.75, .77, .82)
    for r in range(5):
        z, y = row(r)
        k.box((0, y, z), (18, 1.36, .07), 'metal', (.62, .64, .68))
        k.box((0, y + .40, z + .42), (18, .34, .06), 'timber', (1, .95, .9), along=0)
        k.box((0, y - .67, z - .22), (18, .04, .46), 'metal', (.36, .38, .42))
        for x in np.linspace(-8.6, 8.6, 7):
            k.box((x, y + .40, z + .2), (.06, .06, .4), 'metal', T, skip='zZ')
    for x in np.linspace(-8.9, 8.9, 5):                   # frames with their braces
        for r in range(5):
            z, y = row(r)
            k.tube([(x, y + .5, -1.5), (x, y + .5, z)], .045, 5, 'metal', T)
        k.tube([(x, -2.1, -.6), (x, 4.5, 4.0)], .04, 4, 'metal', T)
        k.tube([(x, -1.1, -1.2), (x, 4.5, 1.6)], .032, 4, 'metal', T)
    for a, b in ((-8.9, -4.45), (4.45, 8.9)):
        k.tube([(a, 4.5, -.5), (b, 4.5, 3.8)], .032, 4, 'metal', T), k.tube([(b, 4.5, -.5), (a, 4.5, 3.8)], .032, 4, 'metal', T)
    # side walls of cloth, the rail in front
    red = part(k, 'red', 0, 0, 256, 192)
    for sx in (-1, 1):
        P = [(sx * 9.02, -2.3, -1.2), (sx * 9.02, 4.7, -1.2), (sx * 9.02, 4.7, 5.0), (sx * 9.02, -2.3, .9)]
        uv = np.array([red(0, 0), red(1, 0), red(1, 1), red(0, .4)])
        k.poly(P if sx > 0 else P[::-1], uv if sx > 0 else uv[::-1], (.09, .14, .55))
        P = [(p[0] - sx * .02, p[1], p[2]) for p in P]
        k.poly(P[::-1] if sx > 0 else P, uv[::-1] if sx > 0 else uv, (.07, .10, .40))
    for z in (1.0, 1.55):
        k.tube([(-9, -2.42, z), (9, -2.42, z)], .035, 5, 'metal', T)
    # canopy: curved sheet on trusses, snow lying on it
    arc = [(-3.2, 6.35), (-2.0, 6.75), (0, 7.1), (2.2, 7.25), (4.4, 7.2)]
    k.sheet([[(x, y, z) for x in (-9.4, 0, 9.4)] for y, z in arc], 'white', S=[0, .5, 1], T=np.linspace(0, 1, 5), col=(.62, .66, .74), flip=True)
    m = 11
    xs = np.linspace(-9.5, 9.5, m)
    w = rough_line(m, .06, 4, 1)
    P = [[(x, y, z + h * (.35 if i in (0, m - 1) else 1) + (w[i] if h > .2 else 0)) for i, x in enumerate(xs)] for (y, z), h in zip([(-3.28, 6.30), (-3.30, 6.42), (-3.05, 6.45)] + arc[1:] + [(4.55, 7.18)], (0, .14, .30, .36, .38, .38, .34, 0))]
    k.sheet(P, 'packed', S=np.linspace(0, 2, m), T=np.linspace(0, 2, 8))
    for x in np.linspace(-8.9, 8.9, 5):
        k.tube([(x, y, z - .08) for y, z in arc], .05, 5, 'metal', T)
        k.tube([(x, 4.5, -1.5), (x, 4.5, 7.1)], .075, 6, 'metal', T)
        k.tube([(x, 4.5, 5.2), (x, 1.2, 7.1)], .04, 4, 'metal', T)
    # the timing board on its own mast
    k.tube([(-11.2, -.8, -1.5), (-11.2, -.8, 3.4)], .13, 8, 'metal', T)
    k.box((-11.2, -.8, 4.7), (4.6, .36, 3.1), 'rubber', (.8, .8, .85))
    at = part(k, 'board', 0, 0, 192, 128)
    k.poly([(-13.4, -.99, 3.28), (-9.0, -.99, 3.28), (-9.0, -.99, 6.12), (-13.4, -.99, 6.12)], np.array([at(0, 0), at(1, 0), at(1, 1), at(0, 1)]), (1.5, 1.5, 1.5))
    slab(k, (-11.2, -.8, 6.33), (4.7, .46, .18), 'packed', ease=.12)
    k.write(ao=.75, reach=2.6, most=2200)


# ------------------------------------------------------------------ people
def crowd():
    """Eight of them, 128 x 256 each, seen from the front: the game's own rider in other clothes, cheering."""
    s = reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, 'skier.glb'))
    arm = next(o for o in s.objects if o.type == 'ARMATURE')
    body = next(o for o in s.objects if o.type == 'MESH' and o.name.startswith('char'))
    for o in list(s.objects):
        if o.type == 'MESH' and o is not body:
            o.hide_render = True
    tex = [n.image for n in body.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE']
    b = next(n for n in body.data.materials[0].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    img = b.inputs['Base Color'].links[0].from_node
    img = img.image if img.type == 'TEX_IMAGE' else tex[0]
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    mx, mn = px[:, :3].max(1), px[:, :3].min(1)
    lum, sat = px[:, :3] @ np.array([.3, .59, .11], np.float32), (mx - mn) / np.maximum(mx, 1e-4)
    top = (px[:, 2] > px[:, 0] * 1.25) & (sat > .3)      # the jacket is blue
    leg = (px[:, 0] > px[:, 2] * 1.35) & (sat > .4) & (lum < .75)
    Lt, Ll = np.median(lum[top]) if top.any() else .3, np.median(lum[leg]) if leg.any() else .3
    kit = [((.72, .05, .06), (.05, .05, .06)), ((.90, .60, .06), (.08, .10, .16)), ((.08, .42, .20), (.12, .11, .10)), ((.86, .87, .90), (.10, .16, .36)),
           ((.04, .12, .42), (.55, .10, .08)), ((.86, .28, .05), (.06, .06, .07)), ((.32, .10, .42), (.70, .70, .74)), ((.05, .42, .56), (.10, .09, .09))]
    #        left arm (out, elbow), right arm, turn, lean
    pose = [((152, -20), (156, -12), 0, 0), ((14, -95), (160, -15), 14, 3), ((150, -60), (148, -60), -10, 0), ((168, -8), (18, -80), -16, -3),
            ((16, -150), (16, -150), 8, 2), ((150, -45), (165, -5), 0, 0), ((8, -20), (156, -40), 20, 0), ((10, -120), (14, -100), -8, 4)]
    from mathutils import Matrix
    def swing(name, ax, deg):
        pb = arm.pose.bones[name]
        M = pb.matrix.copy()
        p = M.to_translation()
        pb.matrix = Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, ax) @ Matrix.Translation(-p) @ M
        bpy.context.view_layer.update()
    golden(sun=2.6, sky=1.1, elev=34, azim=-30, colour=(1, .92, .82), sky_colour=(.62, .74, 1))
    s.view_settings.view_transform = 'Standard'
    s.render.resolution_x, s.render.resolution_y = 128, 256
    out = np.zeros((256, 1024, 4), np.float32)
    rest = [(q.name, q.matrix_basis.copy()) for q in arm.pose.bones]
    for i in range(8):
        for n, m in rest:
            arm.pose.bones[n].matrix_basis = m
        q = px.copy()
        for mask, L, c in ((top, Lt, kit[i][0]), (leg, Ll, kit[i][1])):
            q[mask, :3] = np.clip(np.array(c, np.float32)[None] ** (1 / 2.2) * (lum[mask] / max(L, .02))[:, None] ** .9, 0, 1)
        img.pixels.foreach_set(q.ravel())
        img.update()
        (la, le), (ra, re_), turn, lean = pose[i]
        bpy.context.view_layer.update()
        swing('Spine01', 'Y', lean), swing('Hips', 'Z', turn)
        # hanging arms are about 40 degrees out: raise them sideways, then fold the elbow in front
        swing('LeftArm', 'Y', -(la - 40)), swing('RightArm', 'Y', ra - 40)
        swing('LeftForeArm', 'X', le * .55), swing('RightForeArm', 'X', re_ * .55)
        swing('Head', 'X', -6), swing('Head', 'Z', -turn * .5)
        ortho((0, -8, .22), (0, 0, .22), 2.55)
        f = os.path.join(SCRATCH, 'person.png')
        render_png(f, 128, 256, 48, transparent=True)
        a = load_img(f)
        out[:, i * 128:i * 128 + 128] = a if a.shape[-1] == 4 else np.concatenate([a, np.ones(a.shape[:2] + (1,))], -1)
    al = np.clip(out[..., 3], 0, 1)
    rgb = bleed(out[..., :3], al)
    save_png(os.path.join(ASSETS, 'alpine_crowd.png'), np.concatenate([np.clip(rgb, 0, 1), al[..., None]], -1))
    print('  alpine_crowd', out.shape)


# ------------------------------------------------------------------
KIT = ('groomer', 'ski_rack', 'snowman', 'trail_sign', 'feather_flags', 'race_gate_red', 'race_gate_blue', 'marker_pole', 'felled_log', 'start_hut', 'ice_hut', 'grandstand')


def kit():
    for f in KIT:
        globals()[f]()


def look():
    """The finished files, read back and lit like the game: two pictures in $ALPINE_SCRATCH."""
    s = reset()
    m = bpy.data.materials.new('kit')
    m.use_nodes = True
    nt = m.node_tree
    b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED')
    im = nt.nodes.new('ShaderNodeTexImage')
    im.image = bpy.data.images.load(os.path.join(ASSETS, 'alpine_kit_color.png'))
    im.image.alpha_mode = 'CHANNEL_PACKED'
    at, mul = nt.nodes.new('ShaderNodeVertexColor'), nt.nodes.new('ShaderNodeMixRGB')
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 1
    nt.links.new(im.outputs[0], mul.inputs[1]), nt.links.new(at.outputs[0], mul.inputs[2])
    nt.links.new(mul.outputs[0], b.inputs['Base Color']), nt.links.new(im.outputs[1], b.inputs['Roughness'])
    def load(f, loc, turn=0, scale=(1, 1, 1)):
        bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, f + '.glb'))
        ob = bpy.context.selected_objects[0]
        ob.rotation_mode = 'XYZ'
        ob.location, ob.rotation_euler, ob.scale = loc, (0, 0, math.radians(turn)), scale
        at.layer_name = ob.data.color_attributes[0].name
        ob.data.materials.clear()
        ob.data.materials.append(m)
    snow = bpy.data.materials.new('snow')
    snow.use_nodes = True
    next(z for z in snow.node_tree.nodes if z.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.82, .85, .92, 1)
    make_mesh('ground', np.array([[-300, -300, 0], [300, -300, 0], [300, 300, 0], [-300, 300, 0]]), [[0, 1, 2], [0, 2, 3]], mat=snow)
    golden(sun=3.2, sky=.9, elev=26, azim=-40)
    s.view_settings.exposure = .1
    load('groomer', (-5.2, 1, 0), 38), load('ski_rack', (.6, -2.2, 0), -8), load('snowman', (3.6, -1.6, 0), -12), load('trail_sign', (5.8, -1.2, 0), 6)
    load('race_gate_red', (-1.4, -4.3, 0), 10), load('race_gate_blue', (8.0, -2.6, 0), -14), load('marker_pole', (-3.4, -4.6, 0)), load('felled_log', (3.3, -4.4, 0), 6, (3.4, .7, .7))
    load('feather_flags', (3.2, 3.2, 0), 4)
    persp((1.3, -17, 3.1), (1.3, 0, 1.7), 48)
    render_png(os.path.join(SCRATCH, 'kit_check.png'), 1800, 850, 48)
    for o in list(s.objects):
        if o.type == 'MESH' and o.name != 'ground':
            bpy.data.objects.remove(o)
    load('ice_hut', (-4.6, -6, 0), 20), load('start_hut', (-11, 0, 0), 24), load('grandstand', (6, 6, 1.0), -14)
    persp((0, -24, 4.2), (1.5, 0, 3.0), 56)
    render_png(os.path.join(SCRATCH, 'stand_check.png'), 1800, 850, 40)


if __name__ == '__main__':
    for w in argv() or ['sheet', 'kit', 'crowd', 'look']:
        globals()[w]()
