"""Bakes the surfaces everything stands on, and the sprites that fly off them.

Run:  blender -b --factory-startup -P tools/bake/surfaces.py -- [snow] [rockface] [puff] [cloud] [grain]

alpine_snow      rg normal, b height, a sparkle. One tile is about 2.5 m of wind-worked powder.
alpine_rockface  rg normal, b height, a tone. One tile is about 6 m of fractured granite.
alpine_puff      4x4 thrown snow. r lit from the left, g lit from above, b lit from behind, a density.
alpine_cloud     4x2 valley cloud, same channels.
alpine_grain     4x4 clods and grains, same channels.
Writes assets/alpine_*.png. Run tools/bake/pack.mjs afterwards.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import ASSETS, argv, band_noise, blur, save_png, smooth, worley


def keep(name, a):
    save_png(os.path.join(ASSETS, name + '.png'), np.clip(a, 0, 1).astype(np.float32))
    print(name, flush=True)


def slope(h):
    return (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5


def level(h, lo=1, hi=99):
    a, b = np.percentile(h, [lo, hi])
    return np.clip((h - a) / (b - a), 0, 1)


def snow():
    n = 1024
    s = (n, n)
    # Wind lays snow in low waves, scours their windward side and leaves a sharp lip on the other.
    wind = band_noise(s, 90, 420, 3, 1.2, (1.0, 0.42))
    bend = band_noise(s, 120, 500, 5, 1.0)
    lip = band_noise(s, 26, 130, 7, 1.1, (1.0, 0.36)) + 0.5 * bend
    scour = np.abs(lip)
    crust = -np.exp(-(scour / 0.32) ** 2) * smooth(-0.4, 1.0, wind)
    lumps = band_noise(s, 9, 46, 11, 1.0)
    clumps = np.maximum(band_noise(s, 5, 16, 13, 0.6) - 0.9, 0)
    dust = band_noise(s, 1.6, 5, 17, 0.2)
    h = wind * 5.0 + crust * 2.6 + lumps * 0.62 + clumps * 1.0 * smooth(-0.6, 0.8, bend) + dust * 0.085
    gx, gz = slope(h)
    k = 0.5 / np.percentile(np.hypot(gx, gz), 99.3)
    r = np.random.default_rng(23)
    # Single flakes lying flat enough to catch the light: rare, and every one of its own strength.
    spark = np.zeros(s, np.float32)
    at = r.integers(0, n, (5200, 2))
    spark[at[:, 0], at[:, 1]] = r.random(5200) ** 2 * 0.9 + 0.1
    spark = np.maximum(spark, blur(spark, 0.7) * 2.2)
    keep('alpine_snow', np.stack([0.5 - gx * k, 0.5 - gz * k, level(h), spark], -1))


def rockface():
    n = 1024
    s = (n, n)
    wx, wy = band_noise(s, 30, 200, 31, 1.2) * 5, band_noise(s, 30, 200, 33, 1.2) * 5
    yy, xx = np.meshgrid(np.arange(n), np.arange(n), indexing='ij')

    def warped(a, k=1.0):
        return a[(yy + wy * k).astype(int) % n, (xx + wx * k).astype(int) % n]

    def blocks(cells, seed, tilt):
        """Broken faces: each block its own height and its own lean, with a crack round it."""
        f1, f2, who = worley(n, cells, seed)
        r = np.random.default_rng(seed + 1)
        m = cells * cells
        lift, tx, ty, tone = r.random(m), r.standard_normal(m), r.standard_normal(m), r.random(m)
        cy, cx = np.zeros(m), np.zeros(m)
        a = np.stack([np.cos(xx / n * 6.2832), np.sin(xx / n * 6.2832), np.cos(yy / n * 6.2832), np.sin(yy / n * 6.2832)])
        cnt = np.maximum(np.bincount(who.ravel(), minlength=m), 1)
        c = [np.bincount(who.ravel(), q.ravel(), m) / cnt for q in a]
        cx, cy = np.arctan2(c[1], c[0]) / 6.2832 * n, np.arctan2(c[3], c[2]) / 6.2832 * n
        dx = (xx - cx[who] + n / 2) % n - n / 2
        dy = (yy - cy[who] + n / 2) % n - n / 2
        h = lift[who] + (dx * tx[who] + dy * ty[who]) * tilt * cells / n
        return h, np.clip((f2 - f1) * 1.0, 0, 1), tone[who]

    a, ca, ta = blocks(5, 41, 0.42)
    b, cb, tb = blocks(13, 43, 0.40)
    c, cc, tc = blocks(37, 47, 0.38)
    # Seams run down and across the face.
    seam = np.abs(band_noise(s, 50, 260, 51, 1.1, (0.35, 1.0)))
    ledge = np.abs(band_noise(s, 40, 220, 53, 1.1, (1.0, 0.30)))
    h = warped(a) * 30 + warped(b) * 12 + warped(c, .7) * 4.2
    h -= warped(np.exp(-(ca / 0.05) ** 2)) * 9 + warped(np.exp(-(cb / 0.07) ** 2)) * 4 + warped(np.exp(-(cc / 0.10) ** 2), .7) * 1.3
    h -= np.exp(-(seam / 0.07) ** 2) * 6 + np.exp(-(ledge / 0.08) ** 2) * 5
    h += band_noise(s, 12, 90, 57, 1.0) * 1.8 + band_noise(s, 2, 9, 59, 0.5) * 0.55
    h = blur(h, 0.7)
    gx, gz = slope(h)
    k = 0.5 / np.percentile(np.hypot(gx, gz), 98.5)
    hollow = np.clip((h - blur(h, 9)) * 0.055 + 0.62, 0.12, 1.0)
    grit = band_noise(s, 1.6, 6, 61, 0.2)
    stain = band_noise(s, 60, 380, 63, 1.2, (0.45, 1.0))
    tone = 0.47 + (warped(ta) - .5) * 0.22 + (warped(tb) - .5) * 0.20 + (warped(tc, .7) - .5) * 0.10 + stain * 0.07 + grit * 0.045
    lichen = smooth(0.9, 1.8, band_noise(s, 8, 60, 67, 0.9) + stain * 0.6)
    tone = (tone + lichen * 0.14) * (0.40 + 0.60 * hollow)
    height = level(h) * 0.72 + hollow * 0.28
    keep('alpine_rockface', np.stack([0.5 - gx * k, 0.5 - gz * k, height, tone * 1.1], -1))


def lit_volume(dens, step, thick):
    """How much light gets through to each part of a little cloud, from the left, from above and from behind."""
    def through(d, axis, back=False):
        d = np.flip(d, axis) if back else d
        c = np.cumsum(d, axis) - d * 0.5
        c = np.flip(c, axis) if back else c
        return np.exp(-c * step * thick)

    z = through(dens, 0)            # what the eye sees through, from the front
    w = dens * z
    sum_ = w.sum(0) + 1e-6
    out = [(through(dens, 2) * w).sum(0) / sum_, (through(dens, 1) * w).sum(0) / sum_, (through(dens, 0, True) * w).sum(0) / sum_]
    a = 1 - np.exp(-dens.sum(0) * step * thick)
    return out, a


def sheet(name, cols, rows, wpx, hpx, make):
    img = np.zeros((rows * hpx, cols * wpx, 4), np.float32)
    for i in range(cols * rows):
        r, c = i // cols, i % cols
        (left, top, back), a = make(i, hpx, wpx)
        # Never let a sprite touch its neighbour.
        y, x = np.meshgrid(np.linspace(-1, 1, hpx), np.linspace(-1, 1, wpx), indexing='ij')
        a = a * (1 - smooth(0.86, 0.985, np.maximum(np.abs(x), np.abs(y))))
        img[r * hpx:(r + 1) * hpx, c * wpx:(c + 1) * wpx] = np.stack([left, top, back, a], -1)
    keep(name, img)


def puff():
    d = 48
    def make(i, h, w):
        t = (i % 8) / 7  # older frames are wider, thinner and more torn
        kind = i // 8
        zz, yy, xx = np.meshgrid(np.linspace(-1, 1, d), np.linspace(-1, 1, h), np.linspace(-1, 1, w), indexing='ij')
        big = band_noise((d, h, w), 18, 60, 100 + i, 1.0, (h / d, 1, 1))
        mid = band_noise((d, h, w), 6, 22, 140 + i, 0.8, (h / d, 1, 1))
        fine = band_noise((d, h, w), 2, 7, 180 + i, 0.3, (h / d, 1, 1))
        r = np.sqrt(xx ** 2 + (yy * 1.05) ** 2 + zz ** 2)
        size = 0.60 + 0.12 * t
        body = size - r + big * (0.17 + 0.05 * kind) + mid * (0.085 + 0.05 * t) + fine * (0.035 + 0.05 * t)
        dens = smooth(0.0, 0.42 - 0.12 * kind, body) * (1.0 - 0.45 * t)
        dens *= np.clip(0.75 + fine * 0.42 + mid * 0.25, 0.05, 2)
        return lit_volume(dens, 2 / d, 3.6 - 1.7 * t)
    sheet('alpine_puff', 4, 4, 128, 128, make)


def cloud():
    d = 40
    def make(i, h, w):
        zz, yy, xx = np.meshgrid(np.linspace(-1, 1, d), np.linspace(1, -1, h), np.linspace(-1, 1, w), indexing='ij')
        st = (h / d * 1.0, 1, 1)
        big = band_noise((d, h, w), 40, 130, 300 + i, 1.1, st)
        mid = band_noise((d, h, w), 12, 46, 330 + i, 0.9, st)
        fine = band_noise((d, h, w), 3, 13, 360 + i, 0.5, st)
        top = 0.20 + 0.26 * big
        edge = 1 - (np.abs(xx) / 0.86) ** 2.4 - zz ** 2 * 0.8
        # Flat and thin underneath, heaped on top.
        body = np.minimum(top - yy, (yy + 0.62) * 1.5) + (edge - 1) * 0.55 + 0.05
        body = body + mid * 0.12 + fine * 0.04 + 0.06
        dens = smooth(-0.04, 0.62, body) * np.clip(edge * 1.6, 0, 1)
        return lit_volume(dens, 2 / d, 3.0)
    sheet('alpine_cloud', 4, 2, 256, 128, make)


def grain():
    d = 32
    def make(i, h, w):
        zz, yy, xx = np.meshgrid(np.linspace(-1, 1, d), np.linspace(-1, 1, h), np.linspace(-1, 1, w), indexing='ij')
        r = np.random.default_rng(500 + i)
        dens = np.zeros_like(xx)
        # Broken clods and loose grains, spread along a streak.
        count = [26, 34, 48, 60][i % 4]
        a = r.random() * 3.14
        for k in range(count):
            u, v = r.standard_normal(2)
            px, py = (u * 0.34 * np.cos(a) - v * 0.20 * np.sin(a)), (u * 0.34 * np.sin(a) + v * 0.20 * np.cos(a))
            s = 0.012 + 0.075 * r.random() ** 3.2 * (1.3 if i < 8 else 0.7)
            dens = np.maximum(dens, smooth(s * 1.35, s * 0.75, np.sqrt((xx - px) ** 2 + (yy - py) ** 2 + (zz - r.standard_normal() * 0.2) ** 2 * 0.3)))
        haze = np.exp(-((xx ** 2 + yy ** 2) / 0.16 + zz ** 2 * 2)) * 0.05
        return lit_volume(dens * 1.0 + haze, 2 / d, 5)
    sheet('alpine_grain', 4, 4, 128, 128, make)


names = argv() or ['snow', 'rockface', 'puff', 'cloud', 'grain']
for q in names:
    globals()[q]()
