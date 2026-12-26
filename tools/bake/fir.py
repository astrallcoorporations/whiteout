"""Snow-laden Norway spruces.

  blender -b --factory-startup -P tools/bake/fir.py -- sheet     bough sheet  -> assets/alpine_bough_{color,normal}.png
  blender -b --factory-startup -P tools/bake/fir.py -- trees     impostors    -> assets/alpine_fir_{color,normal}.png
  blender -b --factory-startup -P tools/bake/fir.py -- meshes    near trees   -> assets/fir_{a..d}{,_mid}.glb
  blender -b --factory-startup -P tools/bake/fir.py -- preview   lit test render in $ALPINE_SCRATCH

One bough is grown twig by twig with real needles, then snow settles on it. The sheet is that bough seen from above. A tree
is a list of boughs hung on a bent trunk: the impostor renders the needles of every bough, the near mesh hangs one folded
card of the sheet in the same place, so the two agree in outline and colour.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

L = 2.4            # metres of bough in the sheet, stem to tip
CELL = 512
HALF = 0.42 * L    # half the width a card covers (cell is L * 1.02 wide)
SPAN = L * 1.02    # metres across a cell


# ------------------------------------------------------------------ one bough
class Bough:
    """Twigs as curves: p(s) = p0 + d s + b s^2, s in metres."""

    def __init__(self, seed, snow, width, density):
        self.r = np.random.default_rng(seed)
        self.seed, self.snow, self.width, self.density = seed, snow, width, density
        self.grow()

    def spine(self, s):
        q = s / L
        a = self.sway
        x = a[0] * L * np.sin(q * 3.0 + a[1]) - a[0] * L * np.sin(a[1]) * (1 - q)
        x = x - (a[0] * L * np.sin(3.0 + a[1])) * q
        return np.stack([x, s, 0.012 * L * np.sin(q * 7 + a[2])], -1)

    def grow(self):
        r = self.r
        self.sway = (r.uniform(.015, .03) * r.choice([-1, 1]), r.uniform(0, 6), r.uniform(0, 6))
        P, D, B, N, V = [], [], [], [], []

        def add(p, d, b, n, lv):
            P.append(p), D.append(unit(d)), B.append(b), N.append(n), V.append(np.full(len(n), lv))
        # the spine, in short pieces so that it can wander
        k = 24
        s = np.linspace(0, L * .90, k + 1)
        a, b = self.spine(s[:-1]), self.spine(s[1:])
        add(a, b - a, np.zeros_like(a), np.linalg.norm(b - a, axis=1), 0)
        # side twigs, in loose pairs, longest a third of the way out
        step = 0.030 * L / self.density
        t = np.arange(0.045 * L, L * .89, step)
        t = np.repeat(t, 2) + r.normal(0, step * .3, len(t) * 2)
        side = np.tile([-1.0, 1.0], len(t) // 2)
        q = np.clip(t / L, 0.02, 0.99)
        prof = np.clip((q + .03) / .23, 0, 1) ** .7 * np.clip(1 - q / .94, 0, 1) ** .70 * 1.36
        n = self.width * L * prof * r.uniform(.62, 1.12, len(t)) + .030 * L
        # a few long ones give the ragged outline, a few lost ones the gaps
        n *= np.where(r.random(len(t)) < .12, 1.22, 1)
        keep = r.random(len(t)) > .10
        t, side, q, n = t[keep], side[keep], q[keep], n[keep]
        ang = np.radians(66 - 30 * q + r.normal(0, 7, len(t)))
        d = np.stack([side * np.sin(ang), np.cos(ang), r.normal(-.06, .07, len(t))], -1)
        bend = np.stack([-side * .10, .26 + r.normal(0, .06, len(t)), np.full(len(t), -.09)], -1) / np.maximum(n, .2)[:, None] * .5
        p = self.spine(np.clip(t, 0, L * .90))
        add(p, d, bend, n, 1)
        # twigs on those twigs
        cnt = np.maximum((n / (0.0120 * L / self.density)).astype(int), 0)
        i = np.repeat(np.arange(len(n)), cnt)
        u = (np.concatenate([np.arange(c) for c in cnt]) + r.uniform(.1, .9, len(i))) / np.repeat(np.maximum(cnt, 1), cnt)
        u = .10 + .88 * u
        s2 = u * n[i]
        base = p[i] + unit(d)[i] * s2[:, None] + bend[i] * (s2 ** 2)[:, None]
        tan = unit(unit(d)[i] + 2 * bend[i] * s2[:, None])
        sd = np.where(np.arange(len(i)) % 2, 1.0, -1.0)
        perp = np.stack([tan[:, 1], -tan[:, 0], np.zeros(len(i))], -1)
        a2 = np.radians(48 + r.normal(0, 9, len(i)))
        d2 = tan * np.cos(a2)[:, None] + perp * (sd * np.sin(a2))[:, None]
        d2[:, 2] += r.normal(-.12, .16, len(i))
        n2 = (.046 * L * (1 - u) ** .7 + .014 * L) * r.uniform(.6, 1.25, len(i)) * np.clip(n[i] / (.2 * L), .5, 1.25)
        add(base, d2, tan * (.18 / np.maximum(n2, .05))[:, None] * .3, n2, 2)
        self.P, self.D, self.B, self.N = np.concatenate(P), np.concatenate(D), np.concatenate(B), np.concatenate(N)
        self.V = np.concatenate(V)

    def at(self, i, s):
        return self.P[i] + self.D[i] * s[:, None] + self.B[i] * (s ** 2)[:, None]

    def tangent(self, i, s):
        return unit(self.D[i] + 2 * self.B[i] * s[:, None])

    def needles(self, spacing, length, width, seed=1):
        """One thin triangle each: vertices, triangles, linear colour."""
        r = np.random.default_rng(self.seed * 77 + seed)
        want = self.N / spacing * np.where(self.V == 0, .7, 1.0)
        c = np.floor(want + r.random(len(want))).astype(int)
        i = np.repeat(np.arange(len(c)), c)
        s = r.random(len(i)) * self.N[i]
        q = s / self.N[i]
        p, t = self.at(i, s), self.tangent(i, s)
        up = np.array([0, 0, 1.0])
        e1 = unit(np.cross(t, up))
        e2 = np.cross(e1, t)
        phi = r.uniform(0, 2 * math.pi, len(i))
        rad = e1 * np.cos(phi)[:, None] + e2 * np.sin(phi)[:, None]
        rad[:, 2] += .25
        a = np.radians(r.uniform(34, 62, len(i)))
        d = unit(t * np.cos(a)[:, None] + rad * np.sin(a)[:, None])
        ln = length * r.uniform(.7, 1.2, len(i)) * (1 - .35 * q ** 3)
        w = unit(np.cross(d, r.standard_normal((len(i), 3)))) * width * .5
        v = np.stack([p - w, p + w, p + d * ln[:, None]], 1).reshape(-1, 3)
        # old needles near the wood are dark, new growth at the tips is lighter and yellower
        g = np.array([.025, .037, .0175])
        tip = np.array([.050, .067, .028])
        dead = np.array([.075, .050, .028])
        twig = r.random(len(self.N))
        k = np.clip(q ** 2 * .75 + .25 * twig[i] - .1, 0, 1) * (self.V[i] > 0)
        col = g + (tip - g) * k[:, None]
        col = np.where((r.random(len(i)) < .035)[:, None], dead, col)
        col = col * (r.uniform(.7, 1.3, len(i)) * (.85 + .3 * twig[i]))[:, None]
        return v, np.arange(len(v)).reshape(-1, 3), np.repeat(col, 3, 0)

    def wood(self, sides=5):
        r0 = np.where(self.V == 0, 0, np.where(self.V == 1, .0045, .0018))
        k = 4
        i = np.repeat(np.arange(len(self.N)), k)
        u = np.tile(np.linspace(0, 1, k), len(self.N))
        s = u * self.N[i]
        p, t = self.at(i, s), self.tangent(i, s)
        rad = r0[i] * (1 - .75 * u)
        sp = self.V[i] == 0
        rad[sp] = .019 * (1 - .88 * p[sp, 1] / L)
        e1 = unit(np.cross(t, [0, 0, 1.0]))
        e2 = np.cross(e1, t)
        an = np.arange(sides) / sides * 2 * math.pi
        v = p[:, None] + (e1[:, None] * np.cos(an)[None, :, None] + e2[:, None] * np.sin(an)[None, :, None]) * rad[:, None, None]
        b = (np.arange(len(self.N))[:, None] * k + np.arange(k - 1)).ravel()
        f = []
        for j in range(sides):
            j2 = (j + 1) % sides
            a0, a1, b0, b1 = b * sides + j, b * sides + j2, (b + 1) * sides + j, (b + 1) * sides + j2
            f += [np.stack([a0, a1, b1], -1), np.stack([a0, b1, b0], -1)]
        v = v.reshape(-1, 3)
        c = np.tile([.075, .050, .034], (len(v), 1)) * np.random.default_rng(3).uniform(.7, 1.2, (len(v), 1))
        return v, np.concatenate(f), c

    def snow_field(self, n, less=0.0):
        """Snow depth and the height it lies at, on an n x n grid over [-SPAN/2, SPAN/2] x [0, SPAN]."""
        r = np.random.default_rng(self.seed * 13 + 5)
        c = np.maximum((self.N / .008).astype(int), 1)
        i = np.repeat(np.arange(len(c)), c)
        s = r.random(len(i)) * self.N[i]
        p = self.at(i, s)
        m = 768
        gx = np.clip(((p[:, 0] / SPAN + .5) * m).astype(int), 0, m - 1)
        gy = np.clip((p[:, 1] / SPAN * m).astype(int), 0, m - 1)
        lv = self.V[i]
        w = np.where(lv == 0, 2.0, np.where(lv == 1, 1.35, .62))
        den = np.bincount(gy * m + gx, w, m * m).reshape(m, m)
        zs = np.bincount(gy * m + gx, w * p[:, 2], m * m).reshape(m, m)
        px = m / SPAN
        d1, d2 = blur(den, (.013 + .009 * self.snow) * px), blur(den, .05 * px)
        d1 /= np.percentile(d1[d1 > d1.max() * .05], 75)
        d2 /= np.percentile(d2[d2 > d2.max() * .05], 75)
        lump = band_noise((m, m), .05 * px, .14 * px, self.seed * 3 + 1)
        big = band_noise((m, m), .20 * px, .8 * px, self.seed * 3 + 2)
        fine = band_noise((m, m), .010 * px, .04 * px, self.seed * 3 + 3)
        # it lies along the twigs, deeper where they are close together, and is shaken off in patches
        f = d1 * .75 + d2 * .35 + (lump * .17 + big * .20 + fine * .025) - (1.55 + less - self.snow)
        f = np.minimum(f, (d1 - .22) * 1.2)
        f = blur(np.clip(f, -.25, .8), (.005 + .007 * self.snow) * px)
        depth = np.sqrt(np.maximum(f, 0)) * (.035 + .055 * self.snow)
        depth = depth + fine * .0012 * (depth > .006)
        z = blur(zs, .03 * px) / np.maximum(blur(den, .03 * px), 1e-4)
        if n != m:
            k = m // n
            depth = depth[:n * k, :n * k].reshape(n, k, n, k).mean((1, 3))
            z = z[:n * k, :n * k].reshape(n, k, n, k).mean((1, 3))
        return depth, z

    def snow_mesh(self, n, less=0.0, thin=1.0):
        h, z = self.snow_field(n, less)
        h = h * thin
        y, x = np.meshgrid((np.arange(n) + .5) / n * SPAN, ((np.arange(n) + .5) / n - .5) * SPAN, indexing='ij')
        on = h > .0025
        cell = on[:-1, :-1] | on[1:, :-1] | on[:-1, 1:] | on[1:, 1:]
        top = z + .004 + np.where(on, h, -.006)
        low = z - .004 - h * .25
        id0 = np.arange(n * n).reshape(n, n)
        a, b, c, d = id0[:-1, :-1][cell], id0[:-1, 1:][cell], id0[1:, 1:][cell], id0[1:, :-1][cell]
        f = np.concatenate([np.stack([a, b, c], -1), np.stack([a, c, d], -1)])
        f2 = np.concatenate([np.stack([a, c, b], -1), np.stack([a, d, c], -1)]) + n * n
        v = np.concatenate([np.stack([x, y, top], -1).reshape(-1, 3), np.stack([x, y, low], -1).reshape(-1, 3)])
        f = np.concatenate([f, f2])
        used, inv = np.unique(f, return_inverse=True)
        v = v[used]
        c = np.tile([.86, .885, .93], (len(v), 1))
        return v, inv.reshape(-1, 3), c


def boughs():
    return [Bough(11, .80, .37, 1.0), Bough(23, .66, .40, 1.0), Bough(37, .36, .38, 1.0), Bough(52, .18, .35, 1.0)]


# ------------------------------------------------------------------ the sheet
BARK = (474, 550, 440, 600)   # x0 x1 y0 y1 in sheet pixels from the bottom left: a bark patch where no bough reaches


def bark(w, h, seed=4):
    """Scaly spruce bark, grey brown, with a little snow blown into it. Colour, normal and occlusion."""
    m = 256
    f1, f2, who = worley(m, 7, seed)
    f1b, f2b, whob = worley(m, 17, seed + 1)
    pl = smooth(.02, .30, f2 - f1) * .7 + smooth(.02, .3, f2b - f1b) * .3
    fib = band_noise((m, m), 2, 10, seed, stretch=[.25, 1])
    hgt = pl + fib * .08
    tone = np.random.default_rng(seed).uniform(.75, 1.25, 400)[who]
    c = np.array([.098, .076, .060]) * (.35 + .75 * pl * tone + .10 * fib)[..., None]
    sn = smooth(1.05, 1.6, band_noise((m, m), 24, 90, seed + 5) * .75 + (1 - pl) * .25)
    c = c * (1 - sn[..., None]) + np.array([.80, .83, .88]) * sn[..., None]
    nrm = normal_from_height(hgt, 5)
    ao = .45 + .55 * smooth(0, .8, pl)
    ky, kx = np.linspace(0, m - 1, h).astype(int), np.linspace(0, m - 1, w).astype(int)
    pick = lambda q: q[ky][:, kx]
    return to_srgb(pick(c) * 1.0), pick(nrm), pick(ao)


def pack_normal(n, ao):
    return np.concatenate([unit(n) * .5 + .5, ao[..., None]], -1)


def sheet():
    col, nrm = np.zeros((CELL * 2, CELL * 2, 4), np.float32), np.zeros((CELL * 2, CELL * 2, 4), np.float32)
    for k, b in enumerate(boughs()):
        s = reset()
        mat, white = attr_material('needle'), attr_material('snow')
        for nm, (v, f, c), m, sm in (('n', b.needles(.0012, .024, .0029), mat, False), ('w', b.wood(), mat, True), ('s', b.snow_mesh(384), white, True)):
            print(nm, len(f))
            make_mesh(nm, v, f, col=c, mat=m, smooth_shade=sm)
        s.render.resolution_x = s.render.resolution_y = CELL
        ortho((0, SPAN / 2, 5), (0, SPAN / 2, 0), SPAN)
        p = render_passes(os.path.join(SCRATCH, f'bough{k}.exr'), CELL, CELL, 96, .16)
        al = p['Combined'][..., 3]
        c = p['Diffuse Color'][..., :3] / np.maximum(al, 1e-3)[..., None]
        ao = p['Ambient Occlusion'][..., 0] / np.maximum(al, 1e-3)
        n = p['Normal'][..., :3]
        big = al ** .5
        # fuller needles so the card does not dissolve in the distance
        al = np.clip(big * 1.12 - .04, 0, 1)
        c = c * (.42 + .58 * np.clip(ao, 0, 1) ** 1.0)[..., None]
        n = unit(unit(n) * .55 + np.array([0, 0, .5]))
        c, n, ao = bleed(to_srgb(c), al), unit(bleed(n, al)), bleed(ao[..., None], al)[..., 0]
        y0, x0 = (0 if k < 2 else CELL), (k % 2) * CELL
        col[y0:y0 + CELL, x0:x0 + CELL] = np.concatenate([c, al[..., None]], -1)
        nrm[y0:y0 + CELL, x0:x0 + CELL] = pack_normal(n, ao)
    x0, x1, y0, y1 = BARK
    c, n, ao = bark(x1 - x0, y1 - y0)
    r0, r1 = 1024 - y1, 1024 - y0
    print('alpha already under the bark patch', col[r0:r1, x0:x1, 3].max())
    col[r0:r1, x0:x1] = np.concatenate([c, np.ones((*ao.shape, 1))], -1)
    nrm[r0:r1, x0:x1] = pack_normal(n, ao)
    save_png(os.path.join(ASSETS, 'alpine_bough_color.png'), col)
    save_png(os.path.join(ASSETS, 'alpine_bough_normal.png'), nrm)
    # judged over a mid blue, as it would sit on the snow in shade
    bg = np.array([.35, .42, .55])
    save_png(os.path.join(SCRATCH, 'sheet_view.png'), np.concatenate([col[..., :3] * col[..., 3:] + bg * (1 - col[..., 3:]), nrm[..., :3]], 1))


# ------------------------------------------------------------------ whole trees
#        height radius bare  whorls each  snow mix of the four boughs   droop fold  seed
TREES = dict(
    a=dict(H=16.4, R=3.2, bare=1.15, whorls=27, each=5.0, mix=(.27, .33, .25, .15), droop=1.1, fold=.86, seed=3),
    b=dict(H=14.6, R=2.95, bare=1.35, whorls=26, each=5.0, mix=(.02, .10, .40, .48), droop=.95, fold=.78, seed=8),
    c=dict(H=17.6, R=2.25, bare=1.3, whorls=30, each=4.5, mix=(.12, .26, .36, .26), droop=1.15, fold=.86, seed=15),
    d=dict(H=5.0, R=1.18, bare=.30, whorls=18, each=5.0, mix=(.22, .30, .28, .20), droop=.7, fold=.70, seed=21),
)


class Tree:
    def __init__(self, key):
        t = self.t = TREES[key]
        r = self.r = np.random.default_rng(t['seed'])
        H, R = t['H'], t['R']
        self.H, self.R = H, R
        self.lean = (r.uniform(.006, .014) * H, r.uniform(0, 6.3), r.uniform(1.4, 2.2))
        self.list = []
        n = t['whorls']
        turn = r.uniform(0, 6.3)
        for w in range(n):
            u = w / (n - .6)
            x = 1 - (1 - u) ** 1.10                      # 0 at the lowest whorl, 1 at the top
            each = int(round(t['each'] + r.uniform(-.7, .7) - 1.3 * smooth(.8, 1, x)))
            turn += 2.4 + r.uniform(-.3, .3)
            whorl = r.uniform(.80, 1.12) * (1.06 if w % 2 else .90)   # some years grew more than others: the tiers
            for k in range(each):
                h = t['bare'] + (H * .975 - t['bare']) * x + r.normal(0, .30 * H / n * (1 - .6 * x))
                prof = (1 - x) ** .74 * (.78 + .22 * smooth(0, .12, x)) + .055
                ln = R * prof * whorl * r.uniform(.72, 1.14)
                if r.random() < .10:
                    ln *= r.uniform(.45, .7)             # broken or shaded out: a gap
                az = turn + k / each * 2 * math.pi + r.normal(0, .16)
                kind = int(r.choice(4, p=t['mix']))
                e = np.radians(2 + 50 * x ** 1.15 + r.normal(0, 6))
                dr = np.radians((44 - 26 * x) * t['droop'] * r.uniform(.75, 1.25) * (1.12 if kind < 2 else .9))
                self.list.append(dict(h=max(h, t['bare'] * .8), az=az, L=ln / .95, e=e, dr=dr, lift=np.radians(r.uniform(14, 32) * (1 - .5 * x)),
                                      fold=t['fold'] * r.uniform(.8, 1.2) * (1 - .30 * x), roll=r.normal(0, .15), flip=r.choice([-1, 1]),
                                      w=1.42 - .10 * x, kind=kind, x=x))
        self.leader = .042 * H if H > 6 else .085 * H

    def trunk(self, h):
        a, ph, k = self.lean
        q = np.asarray(h) / self.H
        f = lambda p: a * (np.sin(q * k * 2.2 + p) - np.sin(p)) * (.3 + .7 * q)
        return np.stack([f(ph), f(ph + 1.9), np.asarray(h, float)], -1)

    def radius(self, h):
        q = np.asarray(h) / self.H
        return (.0100 * self.H + .008) * np.clip(1 - q, 0, 1) ** 1.05 + .004 + .035 * np.exp(-np.asarray(h) / .25) * self.H / 16

    def hang(self, b, x, y, z=0.0):
        """Put a point of the flat bough (metres, stem along +y) where this bough hangs."""
        s = b['L'] / L
        q = np.clip(np.asarray(y) / L, 0, 1.02)
        g = np.linspace(0, 1.02, 60)
        an = b['e'] - b['dr'] * (1.6 * g - .6 * g * g) + (b['lift'] + b['dr'] * .25) * g ** 3
        dg = g[1]
        rr = np.concatenate([[0], np.cumsum((np.cos(an[1:]) + np.cos(an[:-1])) / 2 * dg)]) * b['L']
        zz = np.concatenate([[0], np.cumsum((np.sin(an[1:]) + np.sin(an[:-1])) / 2 * dg)]) * b['L']
        out, up, a = np.interp(q, g, rr), np.interp(q, g, zz), np.interp(q, g, an)
        ca, sa = math.cos(b['az']), math.sin(b['az'])
        rad, lat, zup = np.array([ca, sa, 0]), np.array([-sa, ca, 0]), np.array([0, 0, 1.0])
        x = np.asarray(x) * b['flip'] * s * b['w']
        fo = b['fold'] * (.55 + .45 * np.clip(q * 2.5, 0, 1))
        side, hangs = x * np.cos(fo), -np.abs(x) * np.sin(fo) + x * b['roll']
        nr, nz = -np.sin(a), np.cos(a)                   # the way the top of the bough faces
        zs = np.asarray(z) * s
        o = self.trunk(b['h'])
        return (o + rad * (out + nr * (hangs + zs))[..., None] + zup * (up + nz * (hangs + zs))[..., None] + lat * side[..., None])

    def leaders(self):
        """The shoot at the very top: two narrow boughs back to back, standing up."""
        h = self.H - self.leader
        return [dict(h=h, L=self.leader / .92, kind=3 if self.t['mix'][0] < .2 else 2, az=0.4 + k * math.pi / 2) for k in range(2)]

    def stand(self, b, x, y, z=0.0):
        s = b['L'] / L
        ca, sa = math.cos(b['az']), math.sin(b['az'])
        o = self.trunk(b['h'])
        w = .42
        return o + np.stack([ca * x * s * w - sa * np.asarray(z) * s, sa * x * s * w + ca * np.asarray(z) * s, np.asarray(y) * s], -1)

    def trunk_mesh(self, sides, rings, top=.97):
        hs = self.H * top * np.linspace(0, 1, rings) ** 1.15
        hs[0] = -.35 if self.H > 6 else -.15             # goes on under the snow
        an = np.arange(sides + 1) / sides * 2 * math.pi
        c, r = self.trunk(np.maximum(hs, 0)), self.radius(np.maximum(hs, 0))
        c[0, 2] = hs[0]
        v = c[:, None] + np.stack([np.cos(an), np.sin(an), an * 0], -1)[None] * r[:, None, None]
        n = np.tile(np.stack([np.cos(an), np.sin(an), an * 0], -1)[None], (rings, 1, 1))
        i = (np.arange(rings - 1)[:, None] * (sides + 1) + np.arange(sides)).ravel()
        f = np.concatenate([np.stack([i, i + 1, i + sides + 2], -1), np.stack([i, i + sides + 2, i + sides + 1], -1)])
        return v.reshape(-1, 3), n.reshape(-1, 3), f, hs


def trunk_shade(t, h):
    """The trunk goes dark where the crown closes around it."""
    return 1 - .62 * smooth(t.t['bare'] * .6, t.t['bare'] * 1.5 + .3, h)


_parts = None


def parts():
    """The four boughs again, with fewer and fatter needles: a pixel of the impostor is three centimetres."""
    global _parts
    if _parts is None:
        _parts = []
        for b in boughs():
            nv, nf, nc = b.needles(.0062, .029, .0125, seed=2)
            sv, sf, sc = b.snow_mesh(128, .10, .6)          # thinner, or it would show more snow than the flat cards do
            wv, wf, wc = b.wood(3)
            keep = b.V[np.repeat(np.arange(len(b.N)), 4 * 3)] < 2    # only the thicker wood shows
            ok = keep[wf].all(1)
            _parts.append(((nv, nf, nc), (sv, sf, sc), (wv, wf[ok], wc)))
    return _parts


def grow_tree(t, name='tree', at=(0, 0, 0)):
    mat = bpy.data.materials.get('fir') or attr_material('fir')
    V, F, C, k = [], [], [], 0
    for b in t.list + t.leaders():
        put = t.stand if 'e' not in b else t.hang
        for v, f, c in parts()[b['kind']]:
            V.append(put(b, v[:, 0], v[:, 1], v[:, 2]).astype(np.float32)), F.append(f + k), C.append(c.astype(np.float32))
            k += len(v)
    v, n, f, hs = t.trunk_mesh(24, 90)
    f1, f2, who = worley(256, 16, 5)
    u = (np.tile(np.arange(25), 90) / 24 * 200).astype(int) % 256
    w = (v[:, 2] * 60).astype(int) % 256
    pl = smooth(.02, .3, f2 - f1)[w, u]
    c = np.array([.098, .076, .060]) * ((.35 + .75 * pl) * trunk_shade(t, v[:, 2]))[:, None]
    V.append(v + n * (pl * .012)[:, None]), F.append(f + k), C.append(c)
    ob = make_mesh(name, np.concatenate(V) + np.array(at), np.concatenate(F), col=np.concatenate(C), mat=mat)
    return ob


CW, CH = 256, 512


def trees():
    col, nrm = np.zeros((CH * 2, CW * 4, 4), np.float32), np.zeros((CH * 2, CW * 4, 4), np.float32)
    want = [a for a in argv() if a in TREES] or list(TREES)
    for k, key in enumerate(TREES):
        if key not in want:
            continue
        s = reset()
        t = Tree(key)
        ob = grow_tree(t)
        print(key, len(t.list), 'boughs', len(ob.data.polygons), 'triangles')
        h = t.H * 1.02
        s.cycles.filter_width = 1.1
        for row, (eye, right) in enumerate((((0, -1, 0), (1, 0, 0)), ((1, 0, 0), (0, 1, 0)))):
            s.render.resolution_x, s.render.resolution_y = CW, CH
            cam = ortho((eye[0] * 60, eye[1] * 60, h / 2), (0, 0, h / 2), h)
            p = render_passes(os.path.join(SCRATCH, f'fir_{key}{row}.exr'), CW, CH, 144, 1.1)
            al = p['Combined'][..., 3]
            a3 = np.maximum(al, 1e-3)[..., None]
            c, ao = p['Diffuse Color'][..., :3] / a3, np.clip(p['Ambient Occlusion'][..., 0] / a3[..., 0], 0, 1)
            nw = p['Normal'][..., :3]
            eye, right = np.array(eye, float), np.array(right, float)
            n = unit(np.stack([nw @ right, nw[..., 2], nw @ eye], -1))
            # the crown as one smooth cone
            yy, xx = np.meshgrid((np.arange(CH)[::-1] + .5) / CH * h, ((np.arange(CW) + .5) / CW - .5) * h / 2, indexing='ij')
            mid = t.trunk(np.clip(yy[:, 0], 0, t.H)) @ right
            q = np.clip((yy[:, 0] - t.t['bare']) / (t.H - t.t['bare']), 0, 1)
            R = t.R * ((1 - q) ** .74 + .06)
            nx = np.clip((xx - mid[:, None]) / R[:, None], -1, 1) * .92
            cone = unit(np.stack([nx, np.full_like(nx, .30), np.sqrt(1 - nx * nx)], -1))
            n = unit(n * .5 + cone * .5)
            c = c * (.50 + .50 * ao ** .8)[..., None]
            al2 = np.clip(al * 1.10 - .02, 0, 1)
            c, n, ao = bleed(to_srgb(c), al2), unit(bleed(n, al2)), bleed(ao[..., None], al2)[..., 0]
            col[row * CH:(row + 1) * CH, k * CW:(k + 1) * CW] = np.concatenate([c, al2[..., None]], -1)
            nrm[row * CH:(row + 1) * CH, k * CW:(k + 1) * CW] = pack_normal(n, ao)
            bpy.data.objects.remove(cam)
        del ob
    if want == list(TREES):
        save_png(os.path.join(ASSETS, 'alpine_fir_color.png'), col)
        save_png(os.path.join(ASSETS, 'alpine_fir_normal.png'), nrm)
    bg = np.array([.35, .42, .55])
    lit = relight(col, nrm)
    save_png(os.path.join(SCRATCH, 'fir_view.png'), np.concatenate([lit, col[..., :3] * col[..., 3:] + bg * (1 - col[..., 3:])], 1))


def relight(col, nrm, sun=(-.80, .28, .35), bg=(.62, .60, .62)):
    """What a simple shader makes of an atlas under a low sun: warm key, blue fill, a little light through the needles."""
    n = unit(nrm[..., :3] * 2 - 1)
    ao = nrm[..., 3]
    s = unit(np.array(sun))
    k = np.clip((n @ s + .15) / 1.15, 0, 1) * smooth(.15, .75, ao)
    up = n[..., 1] * .5 + .5
    c = to_linear(col[..., :3])
    out = c * (k[..., None] * np.array([1.0, .74, .47]) * 2.6 + (ao * (.35 + .65 * up))[..., None] * np.array([.34, .46, .72]) * 1.0)
    out = to_srgb(out / (1 + out * .25))
    return out * col[..., 3:] + np.array(bg) * (1 - col[..., 3:])


# ------------------------------------------------------------------ near trees, made of cards
def crown_radius(t, z):
    q = np.clip((z - t.t['bare']) / (t.H - t.t['bare']), 0, 1)
    return t.R * ((1 - q) ** .74 + .06)


class Soup:
    def __init__(self):
        self.p, self.n, self.u, self.c, self.f, self.k = [], [], [], [], [], 0

    def add(self, p, n, u, c, f):
        self.p.append(p), self.n.append(n), self.u.append(u), self.c.append(c), self.f.append(np.asarray(f) + self.k)
        self.k += len(p)

    def save(self, name):
        a = [np.concatenate(x) for x in (self.p, self.n, self.u, self.c, self.f)]
        write_glb(os.path.join(ASSETS, name + '.glb'), name, *a)
        return a


def bough_uv(kind, x, y):
    cx, cy = (kind % 2) * .5 + .25, .5 if kind < 2 else 0.0
    return np.stack([cx + x / SPAN * .5, cy + np.clip(y / SPAN, .002, .998) * .5], -1)


def card(t, b, out, rows, wide=1.0, long=1.0, standing=False):
    """A bough as a folded card: ridge along the stem, both halves hanging."""
    b = dict(b, L=b['L'] * long)
    if not standing:
        b['w'] *= wide
    half = [.20, .42, .30] if rows == 3 else [.30, .40]
    ys = np.linspace(0, .985, rows) * L
    cols = [-1, 0, 1] if not standing else [-1, 1]
    xy = np.array([[c * h * L, y] for y, h in zip(ys, half) for c in cols])
    x, y = xy[:, 0], xy[:, 1]
    p = (t.stand if standing else t.hang)(b, x, y)
    ax = t.trunk(np.clip(p[:, 2], 0, t.H))
    rad = p[:, :2] - ax[:, :2]
    d = np.linalg.norm(rad, axis=1)
    R = crown_radius(t, p[:, 2])
    fill = np.clip(d / R, 0, 1.1)
    lat = unit(np.concatenate([rad, np.zeros((len(p), 1))], 1) + 1e-6)
    n = unit(lat * np.clip(.35 + fill, 0, 1)[:, None] + np.array([0, 0, .30]) + np.array([0, 0, .45]) * np.clip(1 - fill, 0, 1)[:, None])
    q = np.clip(y / L, 0, 1)
    ao = np.clip(.30 + .70 * smooth(.05, .85, fill), 0, 1)
    if standing:
        ao[:] = 1
    sway = np.clip(.22 * (p[:, 2] / t.H) ** 2 + .78 * q ** 1.6 * min(1, b['L'] / (t.R * .8)), 0, 1)
    c = np.stack([ao, np.zeros_like(ao), sway], -1)
    m = len(cols)
    f = []
    for r in range(rows - 1):
        for k in range(m - 1):
            i = r * m + k
            quad = [(i, i + 1, i + m + 1), (i, i + m + 1, i + m)]
            if m == 3 and k == 1:                         # mirror the diagonal so the fold is even
                quad = [(i, i + 1, i + m), (i + 1, i + m + 1, i + m)]
            f += quad
    f = np.array(f)
    g = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    if g[:, 2].sum() < 0:
        f = f[:, ::-1]
    out.add(p, n, bough_uv(b['kind'], x, y), c, f)


def trunk_card(t, out, sides, rings, top):
    v, n, f, hs = t.trunk_mesh(sides, rings, top)
    x0, x1, y0, y1 = np.array(BARK) / 1024 + np.array([3, -3, 3, -3]) / 1024
    fold = lambda k: np.abs((k + 1) % 2 - 1)              # up and down the patch, so it needs no wrapping
    per = 2 if sides > 4 else 1
    u = x0 + (x1 - x0) * fold(np.tile(np.arange(sides + 1), rings) / per)
    w = y0 + (y1 - y0) * fold(np.repeat(np.arange(rings), sides + 1).astype(float))
    c = np.stack([trunk_shade(t, v[:, 2]), np.ones(len(v)), .22 * np.clip(v[:, 2] / t.H, 0, 1) ** 2], -1)
    out.add(v, n, np.stack([u, w], -1), c, f)


def near(key):
    t = Tree(key)
    big = Soup()
    trunk_card(t, big, 6, 6, .97)
    room = 900 - 60 - 4 - 4 * len(t.list)
    by = sorted(t.list, key=lambda b: -b['L'])
    for i, b in enumerate(by):
        card(t, b, big, 3 if (i + 1) * 4 <= room else 2)
    for b in t.leaders():
        card(t, b, big, 2, standing=True)
    A = big.save('fir_' + key)
    mid = Soup()
    trunk_card(t, mid, 3, 3, .95)
    seq = sorted(t.list, key=lambda b: b['h'])
    n = (260 - 12 - 4) // 4
    # walk up the trunk in groups, keep the longest of each and let it stand in for the others
    for g in np.array_split(np.arange(len(seq)), n):
        pick = max((seq[i] for i in g), key=lambda b: b['L'])
        card(t, pick, mid, 2, wide=1.6 if len(g) > 1 else 1.15, long=1.02)
    for b in t.leaders():
        card(t, b, mid, 2, standing=True)
    B = mid.save(f'fir_{key}_mid')
    return A, B


def meshes():
    for key in TREES:
        near(key)


if __name__ == '__main__':
    for job in argv():
        if job not in TREES:
            globals()[job]()
