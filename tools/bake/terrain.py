"""Bakes the free ride mountain range: one real, eroded heightfield, 12.3 km across.

Run:  blender -b --factory-startup -P tools/bake/terrain.py -- <out dir> <preview dir>

x is east, z is south (three.js axes). The run starts high at z = +1.9 km and drops north to the lake.
Writes alpine_height.bin (uint16, row delta coded, gzip) and alpine_mask.png (R sky visibility, G rock, B forest).
"""
import gzip
import os
import struct
import sys
import zlib

import numpy as np

out_dir, preview_dir = sys.argv[sys.argv.index("--") + 1:][:2]
N = 1536
SIZE = 12288.0  # metres
LAKE = 540.0
rng = np.random.default_rng(7)


# --- Noise ------------------------------------------------------------------

def perlin(x, y, seed):
    """Gradient noise at float coordinates, -1..1."""
    r = np.random.default_rng(seed)
    perm = r.permutation(512)
    ang = r.random(512) * np.pi * 2
    gx, gy = np.cos(ang), np.sin(ang)
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    xf, yf = x - xi, y - yi
    u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)

    def g(ix, iy, dx, dy):
        h = perm[(perm[ix & 511] + iy) & 511]
        return gx[h] * dx + gy[h] * dy

    a = g(xi, yi, xf, yf)
    b = g(xi + 1, yi, xf - 1, yf)
    c = g(xi, yi + 1, xf, yf - 1)
    d = g(xi + 1, yi + 1, xf - 1, yf - 1)
    return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) * 1.5


def fbm(x, y, octaves, seed, gain=0.5):
    s, a, f = 0.0, 1.0, 1.0
    for i in range(octaves):
        s = s + a * perlin(x * f + i * 17.3, y * f - i * 9.1, seed + i)
        a *= gain
        f *= 2.03
    return s


def ridged(x, y, octaves, seed, gain=0.5):
    s, a, f, prev = 0.0, 0.5, 1.0, 1.0
    for i in range(octaves):
        n = 1 - np.abs(perlin(x * f + i * 31.7, y * f + i * 5.3, seed + i))
        n = n * n
        s = s + n * a * prev
        prev = np.clip(n, 0, 1)
        a *= gain
        f *= 2.05
    return s


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(h, r):
    """Three box blurs, close to a gaussian of radius r texels."""
    for _ in range(3):
        for axis in (0, 1):
            pad = np.pad(h, [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)], mode="edge")
            c = np.cumsum(pad, axis=axis, dtype=np.float64)
            h = (np.take(c, range(2 * r + 1, c.shape[axis]), axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis)) / (2 * r + 1)
    return h


def resize(h, n):
    m = h.shape[0]
    t = (np.arange(n) + 0.5) * m / n - 0.5
    i = np.clip(np.floor(t).astype(int), 0, m - 2)
    f = np.clip(t - i, 0, 1)
    f = f * f * (3 - 2 * f) * 0.35 + f * 0.65
    rows = h[i] * (1 - f)[:, None] + h[i + 1] * f[:, None]
    return rows[:, i] * (1 - f)[None] + rows[:, i + 1] * f[None]


def grid(n):
    t = ((np.arange(n) + 0.5) / n - 0.5) * SIZE / 1000
    return np.meshgrid(t, t)  # x, z in km


# --- The shape of the land --------------------------------------------------

PEAKS = [  # x, z (km), summit (m), reach (km)
    # East: crags close beside the run, the big wall behind them.
    (1.75, 0.35, 2350, 1.35), (1.7, -1.15, 2050, 1.25), (1.65, 1.75, 2700, 1.45),
    (3.0, -0.75, 3500, 2.5), (2.85, 1.1, 3350, 2.3), (3.5, 2.7, 3400, 2.4), (4.7, 0.2, 3600, 2.7), (4.3, -2.2, 3450, 2.5), (5.6, -1.2, 3300, 2.4),
    # West: high to the south west, low in the north west where the sun goes down.
    (-2.5, 1.9, 3250, 2.3), (-2.2, 0.55, 2450, 1.75), (-3.7, 2.8, 3500, 2.5), (-4.4, 1.0, 3050, 2.3), (-4.9, -0.7, 2300, 1.9), (-3.3, -1.5, 1500, 1.4),
    (-5.3, -3.1, 1950, 1.7), (-3.9, -4.7, 1650, 1.4), (-5.4, -5.3, 2150, 1.7), (-2.5, -5.7, 1750, 1.4),
    # Across the lake.
    (0.95, -5.55, 3600, 2.6), (2.5, -5.25, 3750, 2.7), (-0.6, -5.9, 2900, 2.1), (4.2, -4.9, 3500, 2.6), (1.7, -4.3, 2300, 1.5), (5.7, -5.7, 3300, 2.4),
    # Behind.
    (0.5, 4.6, 3500, 2.5), (-1.7, 4.9, 3400, 2.4), (2.7, 4.7, 3500, 2.5), (5.3, 3.2, 3300, 2.4), (-5.2, 4.7, 3300, 2.4), (5.2, 5.4, 3200, 2.2),
]


def ramp(z):
    """The run itself, metres above the sea at z km. Steep off the top, a bench, a face, then easing to the lake."""
    zs = np.array([-3.2, -2.55, -2.0, -1.3, -0.75, -0.2, 0.35, 0.8, 1.35, 1.9, 2.5])
    hs = np.array([540, 548, 650, 870, 1030, 1290, 1445, 1650, 1850, 2090, 2330])
    return np.interp(z, zs, hs)


def centre(z):
    return 0.10 + 0.22 * np.sin(z * 1.35 + 0.6) - 0.10 * (z < -9)


def macro(n):
    """Where the ground wants to be, before water has had its say: broad massifs joined by high ridges."""
    x, z = grid(n)
    wx = x + 0.30 * fbm(x * 0.7, z * 0.7, 4, 11)
    wz = z + 0.30 * fbm(x * 0.7 + 9, z * 0.7 - 4, 4, 23)
    s = np.zeros_like(x)
    for px, pz, top, reach in PEAKS:
        c = np.clip(1 - np.hypot(wx - px, wz - pz) / reach, 0, 1)
        s += ((top - 560) * c ** 1.15 / 1000) ** 5
    h = s ** 0.2 * 1000
    up = smooth(100, 1300, h)
    h = h + (ridged(wx * 0.95, wz * 0.95, 5, 43, 0.55) - 0.40) * 900 * up
    h = 560 + np.maximum(h, 0) + 60 * fbm(x * 0.8, z * 0.8, 3, 77)
    # The run comes down a broad shoulder: level across the middle, falling away to side valleys.
    off = np.abs(x - centre(z))
    body = ramp(z) - 800 * np.clip(off - 0.36, 0, 9) ** 1.3 - 900 * np.clip(z - 2.35, 0, 9)
    k = smooth(-160, 160, h - body)
    return h * k + body * (1 - k)


def play_mask(n):
    x, z = grid(n)
    off = np.abs(x - centre(z))
    wide = 0.43 + 0.09 * np.sin(z * 2.1)
    side = 1 - smooth(wide * 0.35, wide * 1.7, off)
    return side * smooth(-3.3, -2.7, z) * (1 - smooth(1.95, 2.5, z)), off


# --- Water and time ---------------------------------------------------------

def rivers(h, cell, target, times, k, lift, base):
    """Stream power erosion (Braun and Willett): rivers cut in proportion to the land that drains into them.

    Solved downstream to upstream, one step of the river tree at a time, so each step is a plain array operation."""
    n = h.shape[0]
    size = n * n
    h = h.astype(np.float64).ravel().copy()
    target = target.ravel()
    base = base.ravel()
    pad = np.arange(size).reshape(n, n)
    near = []
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
        yy = np.clip(np.arange(n) + dy, 0, n - 1)
        xx = np.clip(np.arange(n) + dx, 0, n - 1)
        near.append((pad[np.ix_(yy, xx)].ravel(), np.hypot(dx, dy) * cell))
    r = np.random.default_rng(5)
    for it in range(times):
        best = np.zeros(size)
        to = np.arange(size)
        far = np.full(size, cell)
        rough = h + r.random(size) * 0.4
        for idx, d in near:
            drop = (rough - rough[idx]) / d
            m = drop > best
            best = np.where(m, drop, best)
            to = np.where(m, idx, to)
            far = np.where(m, d, far)
        to = np.where(base, np.arange(size), to)
        depth = (to != np.arange(size)).astype(np.int64)
        hop = to.copy()
        for _ in range(14):
            depth = depth + depth[hop]
            hop = hop[hop]
        order = np.argsort(depth, kind="stable")
        edges = np.searchsorted(depth[order], np.arange(depth.max() + 2))
        area = np.full(size, cell * cell)
        for lv in range(len(edges) - 2, 0, -1):
            i = order[edges[lv]:edges[lv + 1]]
            np.add.at(area, to[i], area[i])
        f = k * np.sqrt(area) / far
        h = np.where(base, h, h + lift * (target - h).clip(-400, 400))
        for lv in range(1, len(edges) - 1):
            i = order[edges[lv]:edges[lv + 1]]
            j = to[i]
            h[i] = np.where(h[j] < h[i], (h[i] + f[i] * h[j]) / (1 + f[i]), h[i])
    return h.reshape(n, n)


def settle(h, cell, limit, times, where=1.0):
    """Loose snow and scree slide until nothing is steeper than `limit`."""
    for _ in range(times):
        move = np.zeros_like(h)
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            d = h - np.roll(h, s, ax)
            over = np.maximum(d - limit * cell, 0) * 0.2
            move -= over
            move += np.roll(over, -s, ax)
        h = h + move * where
    # Sliding cell by cell leaves a checkerboard. Take exactly that out and keep the ridges.
    fine = np.pad(h, 1, mode="edge")
    even = (fine[1:-1, 1:-1] * 4 + (fine[:-2, 1:-1] + fine[2:, 1:-1] + fine[1:-1, :-2] + fine[1:-1, 2:]) * 2 + fine[:-2, :-2] + fine[2:, 2:] + fine[:-2, 2:] + fine[2:, :-2]) / 16
    return h + (even - h) * min(1.0, 0.25 + times * 0.12)


def stage(name, make):
    """Erosion is the slow part. Keep each result, and redo it only when it is asked for with --fresh."""
    path = os.path.join(preview_dir, f"stage_{name}.npy")
    if os.path.exists(path) and "--fresh" not in sys.argv:
        return np.load(path)
    print("stage", name, flush=True)
    made = make()
    np.save(path, made.astype(np.float32))
    return made


def water(n):
    x, z = grid(n)
    lake = np.hypot((x + 0.35) / 1.55, (z + 3.12 + 0.1 * np.sin(x * 2.2)) / 0.50)
    # The lake drains west, through the gap the sun sets in.
    river = (np.abs(z + 3.3 + 0.5 * np.maximum(-1.2 - x, 0) + 0.12 * np.sin(x * 4)) < 0.16) & (x < -1.2)
    return (lake < 0.95) | river


NEAR = ((0, 1, 1.0), (0, -1, 1.0), (1, 0, 1.0), (-1, 0, 1.0), (1, 1, 1.4142), (1, -1, 1.4142), (-1, 1, 1.4142), (-1, -1, 1.4142))


def stand(h, cell, steepest, times):
    """Rock can only stand so steep over the valley below it. What is steeper falls, which leaves flat faces meeting in knife edges."""
    for _ in range(times):
        for dy, dx, d in NEAR:
            h = np.minimum(h, np.roll(h, (dy, dx), (0, 1)) + steepest * cell * d)
    return h


def hardness(n):
    """The steepest each kind of rock will stand: soft slopes that hold snow, and hard bands that make cliffs."""
    x, z = grid(n)
    soft = fbm(x * 1.7, z * 1.7, 4, 61)
    return 1.06 + 0.30 * np.clip(soft * 1.4, -0.7, 1.3) + 0.25 * smooth(0.25, 0.6, fbm(x * 4.1, z * 4.1, 3, 67))


def stage_coarse():
    n = 384
    t = macro(n)
    base = water(n)
    hard = hardness(n)
    h = np.where(base, LAKE, t)
    for _ in range(13):
        h = rivers(h, SIZE / n, t + 260, 2, 0.020, 0.10, base)
        h = stand(h, SIZE / n, hard, 5)
    return stand(h, SIZE / n, hard, 40)


def stage_middle():
    n = 768
    h = resize(coarse, n)
    x, z = grid(n)
    base = water(n)
    hard = hardness(n) * 1.10
    up = smooth(700, 1300, h)
    wx = x + 0.05 * fbm(x * 5, z * 5, 2, 95)
    t = h + (ridged(wx * 3.3, z * 3.3, 4, 91, 0.6) - 0.36) * 240 * up
    h = np.where(base, LAKE, t)
    for _ in range(4):
        h = rivers(h, SIZE / n, t + 70, 2, 0.026, 0.16, base)
        h = stand(h, SIZE / n, hard, 5)
    return stand(h, SIZE / n, hard, 10)


def stage_fine():
    h = resize(middle, N)
    x, z = grid(N)
    base = water(N)
    hard = hardness(N) * 1.22
    up = smooth(700, 1200, h)
    wx = x + 0.02 * fbm(x * 12, z * 12, 2, 135)
    t = h + ((ridged(wx * 8.5, z * 8.5, 3, 131, 0.6) - 0.36) * 84 + (ridged(wx * 21, z * 21, 2, 141, 0.6) - 0.36) * 22) * up
    h = np.where(base, LAKE, t)
    for _ in range(2):
        h = rivers(h, SIZE / N, t + 22, 2, 0.030, 0.25, base)
        h = stand(h, SIZE / N, hard, 4)
    return h


coarse = stage("coarse", stage_coarse)
middle = stage("middle", stage_middle)
h = stage("fine", stage_fine).astype(np.float64)
x, z = grid(N)
cell = SIZE / N

# Rock strata: cliffs break into shelves on the steep faces.
gz, gx = np.gradient(h, cell)
steep = smooth(0.7, 1.3, np.hypot(gx, gz))
shelf = h + fbm(x * 1.1, z * 1.1, 3, 171) * 40
step = 46.0
t = shelf / step
f = t - np.floor(t)
h += (smooth(0.25, 0.8, f) - f) * step * 0.20 * steep

print("run")
mask, off = play_mask(N)
bank = 90 * smooth(0.22, 0.8, off) ** 1.5
rolls = fbm(x * 3.1, z * 3.1, 3, 201) * 15 + fbm(x * 8.0, z * 8.0, 2, 211) * 3.2
ribs = np.maximum(ridged(x * 1.9 + 4, z * 0.9, 3, 221) - 0.62, 0) * 95 * smooth(0.10, 0.45, off)
line = ramp(z)
line = blur(line, 7)
run = line + bank + rolls * smooth(-2.75, -2.2, z) + ribs
h = h * (1 - mask) + run * mask

# The lake, and the flats the village stands on.
lx, lz = (x + 0.35) / 1.55, (z + 3.12 + 0.1 * np.sin(x * 2.2)) / 0.50
lake = np.hypot(lx, lz) + fbm(x * 1.6, z * 1.6, 3, 251) * 0.12
flat_ = 1 - smooth(0.92, 1.9, lake)
shore = LAKE + 2.5 + 26 * smooth(1.0, 1.9, lake)
h = h * (1 - flat_) + np.minimum(h, shore) * flat_
h = np.where(lake < 1.06, LAKE - 6 * (1 - smooth(0.9, 1.06, lake)) + 2.5 * smooth(0.98, 1.06, lake), h)
h = np.maximum(h, LAKE - 6)

# Snow fills the hollows of everything gentle enough to hold it.
soft = blur(h, 2)
gz, gx = np.gradient(soft, cell)
hold = 1 - smooth(0.55, 0.95, np.hypot(gx, gz))
h = h * (1 - hold * 0.75) + soft * hold * 0.75
h = settle(h, cell, 2.6, 1)

print("masks")
gz, gx = np.gradient(h, cell)
broad = blur(h, 2)
bz, bx = np.gradient(broad, cell)
slope = np.hypot(gx, gz) * 0.45 + np.hypot(bx, bz) * 0.55
curve = h - blur(h, 4)


def sky_visibility(h):
    n = h.shape[0]
    c = SIZE / n
    total = np.zeros_like(h)
    dirs = 16
    for k in range(dirs):
        a = k / dirs * 2 * np.pi
        top = np.zeros_like(h)
        for d in (1, 2, 3, 5, 8, 13, 21, 34, 55):
            sx, sz = int(round(np.cos(a) * d)), int(round(np.sin(a) * d))
            if sx == 0 and sz == 0:
                continue
            p = np.pad(h, 55, mode="edge")
            q = p[55 + sz:55 + sz + n, 55 + sx:55 + sx + n]
            top = np.maximum(top, (q - h) / (np.hypot(sx, sz) * c))
        total += 1 - top / np.sqrt(1 + top * top)
    return total / dirs


sky = sky_visibility(h)
edge = fbm(x * 9, z * 9, 4, 301) * 0.20 + fbm(x * 2.2, z * 2.2, 3, 311) * 0.16
rib = np.clip((h - blur(h, 3)) * 0.028, -0.5, 0.5)  # ribs are blown bare, gullies hold their snow
band = fbm(x * 0.8, h / 190.0 + z * 0.5, 3, 321) * 0.26  # ledges hold snow in broken bands
bare = slope + edge + rib + band
high = (h > 950) & (mask < 0.2)
cut = np.quantile(bare[high], 0.60)  # four parts rock to six parts snow
rock = smooth(cut - 0.10, cut + 0.16, bare)
print("bare over", cut, "slopes", np.quantile(slope[high], [0.1, 0.5, 0.9]))
rock *= 1 - mask * 0.35

patch = fbm(x * 1.5, z * 1.5, 4, 331)
trees = smooth(-0.35, 0.35, patch + 0.10) * (1 - smooth(1500, 1950, h + fbm(x * 3, z * 3, 3, 341) * 180)) * (1 - smooth(0.62, 0.9, slope)) * smooth(LAKE + 6, LAKE + 22, h)
# Runs cut through the forest.
lanes = np.zeros_like(h)
for wob, at, w in ((0.16, 0.0, 0.085), (0.22, 0.34, 0.05), (0.2, -0.33, 0.05)):
    c = centre(z) + at + wob * np.sin(z * 2.3 + at * 9)
    lanes = np.maximum(lanes, 1 - smooth(w * 0.7, w * 1.5, np.abs(x - c)))
play = mask * smooth(-2.9, -2.4, z)
trees *= 1 - lanes * smooth(0.1, 0.5, mask)
trees = trees * (1 - play * 0.45)
village = 1 - smooth(0.25, 0.62, np.hypot((x - 0.75) / 1.25, z + 2.45))
trees *= 1 - village * 0.75

print("height", h.min(), h.max(), "slope mean on the run", slope[mask > 0.8].mean())


def png(path, img):
    hh, ww = img.shape[:2]
    ch = 1 if img.ndim == 2 else img.shape[2]
    raw = b"".join(b"\0" + img[i].tobytes() for i in range(hh))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", ww, hh, 8, {1: 0, 3: 2, 4: 6}[ch], 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


q = np.clip(np.round(h * 8), 0, 65535).astype(np.int32)  # 12.5 cm steps, smoothed out by the spline that reads it
d = q.copy()
d[:, 1:] -= q[:, :-1]
d[1:, 0] = q[1:, 0] - q[:-1, 0]
e = d.copy()
e[:, 2:] = d[:, 2:] - d[:, 1:-1]
u = (e & 0xFFFF).astype("<u2")
planes = np.concatenate([(u & 255).astype(np.uint8).ravel(), (u >> 8).astype(np.uint8).ravel()])
with open(os.path.join(out_dir, "alpine_height.bin"), "wb") as fh:
    fh.write(gzip.compress(struct.pack("<4sIff", b"ALP1", N, SIZE, LAKE) + planes.tobytes(), 6))

small = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
m = np.stack([small(sky), small(rock), small(trees)], -1)
png(os.path.join(out_dir, "alpine_mask.png"), (np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8))

# A look from above, lit the way the game lights it.
sun = np.array([-0.62, 0.265, -1.0])
sun /= np.linalg.norm(sun)
nrm = np.stack([-gx, np.ones_like(h), -gz], -1)
nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
lit = np.clip(nrm @ sun, 0, 1)
alb = np.array([0.9, 0.93, 1.0]) + rock[..., None] * (np.array([0.3, 0.27, 0.25]) - np.array([0.9, 0.93, 1.0]))
alb = alb * (1 - 0.6 * trees[..., None] * np.array([1, 0.85, 1]))
col = alb * (np.array([0.30, 0.42, 0.68]) * sky[..., None] + np.array([1.5, 1.05, 0.7]) * lit[..., None])
png(os.path.join(preview_dir, "terrain_top.png"), (np.clip(col[::2, ::2], 0, 1) ** 0.7 * 255).astype(np.uint8))
for name in ("alpine_height.bin", "alpine_mask.png"):
    print(name, os.path.getsize(os.path.join(out_dir, name)) // 1024, "KB")
