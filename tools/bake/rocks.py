"""Blocky granite outcrops with a snow cap, and boulders.

  blender -b --factory-startup -P tools/bake/rocks.py --                 everything
  blender -b --factory-startup -P tools/bake/rocks.py -- shape rock_a    only look at the dense shape (picture in $ALPINE_SCRATCH)

A rock is a pile of jointed blocks in a signed distance field: one bedding plane and two joint sets decide where it breaks,
so it comes out with flat faces, ledges and stepped corners. Snow then settles on whatever is level enough, fills the steps
and hangs a little over the edges. Rock and snow become one closed surface, baked onto a decimated one.
  -> assets/rock_{a..d}.glb, rock_{a..d}_lod.glb, boulder_{a..c}.glb: vertex colour r = occlusion, g = snow
  -> assets/alpine_rock_normal.png: r, g = tangent normal x, y (z = sqrt(1 - x2 - y2)), b = snow, a = occlusion
"""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import openvdb

#        width depth height  below ground   blocks   bedding tilt and heading   snow depth   seed
ROCKS = dict(
    rock_a=dict(size=(7.6, 5.2, 3.2), below=1.6, blocks=8, tilt=13, head=30, snow=.42, seed=5),
    rock_b=dict(size=(4.8, 4.0, 2.2), below=1.2, blocks=5, tilt=17, head=-70, snow=.36, seed=12),
    rock_c=dict(size=(8.6, 5.4, 2.5), below=1.5, blocks=9, tilt=11, head=100, snow=.44, seed=29),
    rock_d=dict(size=(6.0, 5.2, 4.3), below=1.7, blocks=7, tilt=15, head=200, snow=.38, seed=44),
    boulder_a=dict(size=(2.4, 1.9, 1.15), below=.5, blocks=6, tilt=14, head=10, snow=.17, seed=61),
    boulder_b=dict(size=(1.7, 1.6, .85), below=.4, blocks=5, tilt=20, head=80, snow=.12, seed=73),
    boulder_c=dict(size=(3.1, 2.3, 1.05), below=.5, blocks=7, tilt=9, head=-40, snow=.19, seed=88),
)
DENSE = 190        # voxels along the longest side
ATLAS = 1024


def noise3(shape, wave, seed):
    """Volume noise, made coarse where it is coarse and stretched up afterwards."""
    k = max(1, int(wave / 5))
    small = [int(math.ceil(n / k)) + 2 for n in shape]
    small = [n + n % 2 for n in small]
    a = band_noise(tuple(small), wave / k * .6, wave / k * 1.6, seed)
    if k == 1:
        return a[:shape[0], :shape[1], :shape[2]]
    for ax, n in enumerate(shape):
        q = np.arange(n) / k
        i = q.astype(int)
        t = (q - i).astype(np.float32).reshape([-1 if j == ax else 1 for j in range(3)])
        a = np.take(a, i, ax) * (1 - t) + np.take(a, i + 1, ax) * t
    return a


def field(spec):
    w, d, h = spec['size']
    bl = spec['below']
    r = np.random.default_rng(spec['seed'])
    pad = .10 * w
    vox = max(w, d, h + bl) / DENSE
    n = [int((s + 2 * pad) / vox) for s in (w, d, h + bl)]
    o = np.array([-w / 2 - pad, -d / 2 - pad, -bl - pad])
    ax = [o[i] + (np.arange(n[i]) + .5) * vox for i in range(3)]
    X, Y, Z = [a.astype(np.float32) for a in np.meshgrid(*ax, indexing='ij')]
    big = max(w, d) / 10
    # nothing in nature is quite straight
    warp = [noise3(X.shape, 2.6 * big / vox, spec['seed'] * 10 + i) * .05 * big for i in range(3)]
    P = [X + warp[0], Y + warp[1], Z + warp[2]]
    ti, he = np.radians(spec['tilt']), np.radians(spec['head'])
    bed = np.array([np.sin(ti) * np.cos(he), np.sin(ti) * np.sin(he), np.cos(ti)])
    turn = r.uniform(-.35, .35)
    j1 = unit(np.array([np.cos(turn), np.sin(turn), 0]) - bed * bed[0])
    j2 = np.cross(bed, j1)
    dot = lambda v, c=(0, 0, 0): (P[0] - c[0]) * v[0] + (P[1] - c[1]) * v[1] + (P[2] - c[2]) * v[2]
    S = np.full(X.shape, 99.0, np.float32)
    for k in range(spec['blocks']):
        main = k < max(1, spec['blocks'] // 4)
        # one or two big blocks with a broad level top, lower steps around them
        if main:
            u, v, top = r.uniform(-.14, .14), r.uniform(-.02, .10), h * (.97 if k == 0 else r.uniform(.74, .92))
            half = np.array([w * r.uniform(.29, .38), d * r.uniform(.33, .42)])
        else:
            an = (k + r.uniform(-.3, .3)) / (spec['blocks'] - 1) * 2 * math.pi
            u, v, top = .31 * math.cos(an) * r.uniform(.8, 1.1), .29 * math.sin(an) * r.uniform(.8, 1.1), h * r.uniform(.22, .72)
            half = np.array([w * r.uniform(.12, .21), d * r.uniform(.14, .23)])
        c = np.array([u * w, v * d, 0])
        jit = lambda q, e: unit(q + r.normal(0, e, 3))
        b = dot(jit(bed, .035), c + np.array([0, 0, top]))
        for q, e in ((j1, half[0]), (-j1, half[0]), (j2, half[1]), (-j2, half[1])):
            m = jit(q, .17)
            m[2] = r.uniform(-.03, .46)                  # most faces lean back, a few hang over
            m = unit(m)
            b = np.maximum(b, dot(m, c) - e * r.uniform(.85, 1.1))
        for _ in range(4):                               # corners broken off along flat planes
            m = unit(np.array([*r.normal(0, 1, 2), r.uniform(-.1, .55)]))
            reach = abs(m @ j1) * half[0] + abs(m @ j2) * half[1] + max(m[2], 0) * top
            b = np.maximum(b, dot(m, c) - reach * r.uniform(.78, .95))
        S = np.minimum(S, b)
    # it spreads where it goes into the ground
    S = S - np.clip(-Z + .05 * h, 0, None) * .14
    # chips: every piece of the face broke along its own small plane
    for cell, amp in ((1.7 * big, .30 * big), (.62 * big, .075 * big)):
        on = np.abs(S) < amp * 2.5 + vox * 3             # only near the surface does it matter
        S[on] += chips(X[on], Y[on], Z[on], cell, amp, r)
    # beds, some softer than others
    t = dot(bed) / (.75 * big) + noise3(X.shape, 3 * big / vox, spec['seed'] + 7) * .15
    fr = t - np.floor(t)
    hard = np.random.default_rng(spec['seed'] + 1).random(400)[(np.floor(t).astype(int) + 200) % 400]
    S = S + (hard - .5) * .07 * big + np.exp(-((fr - .5) / .05) ** 2) * .07 * big * hard
    # open joints
    for _ in range(3):
        q = unit((j1 if r.random() < .6 else j2) + r.normal(0, .10, 3))
        c = np.array([r.uniform(-.35, .35) * w, r.uniform(-.3, .3) * d, 0])
        S = S + .17 * big * np.exp(-(dot(q, c) / (.045 * big)) ** 2)
    S = S + noise3(X.shape, .34 * big / vox, spec['seed'] + 3) * .011 * big + noise3(X.shape, max(3, .12 * big / vox), spec['seed'] + 4) * .005 * big
    S = np.maximum(S, -(Z + bl))
    return S, vox, o


def snowcap(S, spec, vox, o):
    """The snow lying on it, as another field."""
    n = S.shape
    z = o[2] + (np.arange(n[2]) + .5) * vox
    solid = S < 0
    has = solid.any(2)
    k = n[2] - 1 - solid[:, :, ::-1].argmax(2)
    H = np.where(has, z[k], z[0]).astype(np.float32)
    ground = .12 * spec['size'][2]
    H = np.maximum(H, ground - .6)
    T = spec['snow']
    px = 1 / vox
    # the highest rock within arm's reach, so that the cap can hang over an edge
    Hd = H.copy()
    reach = max(1, int(round(T * .45 * px)))
    for _ in range(reach):
        q = Hd
        for ax in (0, 1):
            for sh in (-1, 1):
                q = np.maximum(q, np.roll(Hd, sh, ax))
        Hd = q
    # level counts if it is level on one side at least: right up to the edge of a drop and the foot of a wall
    Hs = blur(H, .7)
    lo = [np.minimum(np.abs(np.roll(Hs, -2, a) - Hs), np.abs(Hs - np.roll(Hs, 2, a))) / (2 * vox) for a in (0, 1)]
    level = smooth(1.5, .9, np.hypot(*lo)) * (H > ground)
    wob = band_noise(H.shape, .5 * px * T / .4, 1.8 * px * T / .4, spec['seed'] + 60)
    M = blur(level.astype(np.float32), T * .42 * px) + wob * .05
    w = np.clip(M, 0.02, 1) * (H > ground)
    top = blur(H * w, T * .9 * px) / np.maximum(blur(w, T * .9 * px), 1e-3)
    top = np.maximum(top, H - T * .3) + T * smooth(.26, .70, M) * (1 + .10 * wob)
    Z = z[None, None, :]
    O = ((Z < top[..., None]) & (Z > (Hd - T * .75)[..., None]) & (M > .36)[..., None]).astype(np.float32)
    O = blur(O, T * .26 * px, axes=(0, 1, 2))
    return (.40 - O) * T


def chips(X, Y, Z, cell, amp, r):
    """Cellular noise where each cell is a tilted plane instead of a bump."""
    lo = np.array([X.min(), Y.min(), Z.min()]) - cell * 2
    n = np.ceil((np.array([X.max(), Y.max(), Z.max()]) + cell * 2 - lo) / cell).astype(int) + 1
    c = r.random((*n, 3)).astype(np.float32)
    g = unit(r.standard_normal((*n, 3))).astype(np.float32)
    off = r.uniform(-.5, .5, tuple(n)).astype(np.float32)
    q = [(A - lo[i]) / cell for i, A in enumerate((X, Y, Z))]
    i0 = [np.floor(a).astype(np.int32) for a in q]
    best, out = np.full(X.shape, 9e9, np.float32), np.zeros(X.shape, np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                i, j, k = i0[0] + dx, i0[1] + dy, i0[2] + dz
                cc = c[i, j, k]
                e = [q[a] - (i0[a] + (dx, dy, dz)[a] + cc[:, a]) for a in range(3)]
                m = e[0] ** 2 + e[1] ** 2 + e[2] ** 2
                near = np.nonzero(m < best)[0]
                best[near] = m[near]
                gg = g[i[near], j[near], k[near]]
                out[near] = e[0][near] * gg[:, 0] + e[1][near] * gg[:, 1] + e[2][near] * gg[:, 2] + off[i[near], j[near], k[near]]
    return out * amp


def surface(name, S, C, vox, o, floor):
    """The outside of rock and snow together, with a colour attribute that says where the snow is."""
    U = np.minimum(S, C)
    grid = openvdb.FloatGrid(1.0)
    grid.copyFromArray(U.astype(np.float32))
    grid.transform = openvdb.createLinearTransform(voxelSize=vox)
    pts, quads = grid.convertToQuads(0.0)
    pts = np.asarray(pts, np.float32) + o + vox / 2
    quads = np.asarray(quads, np.int64)
    quads = quads[pts[quads][:, :, 2].max(1) > floor]    # the flat bottom is never seen
    tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    # only the biggest piece: no crumbs, no hollows
    lab = np.arange(len(pts))
    a, b = quads[:, [0, 1, 2, 3]].ravel(), quads[:, [1, 2, 3, 0]].ravel()
    for _ in range(400):
        la, lb = lab[a], lab[b]
        ne = la != lb
        if not ne.any():
            break
        np.minimum.at(lab, np.maximum(la[ne], lb[ne]), np.minimum(la[ne], lb[ne]))
        for _ in range(3):
            lab = lab[lab]
    ids, cnt = np.unique(lab[tris[:, 0]], return_counts=True)
    tris = tris[np.isin(lab[tris[:, 0]], ids[cnt == cnt.max()])]
    used, inv = np.unique(tris, return_inverse=True)
    v, f = pts[used], inv.reshape(-1, 3)
    i = np.clip(((v[f].mean(1) - o) / vox - .5).round().astype(int), 1, np.array(U.shape) - 2)
    g = np.stack([U[i[:, 0] + 1, i[:, 1], i[:, 2]] - U[i[:, 0] - 1, i[:, 1], i[:, 2]], U[i[:, 0], i[:, 1] + 1, i[:, 2]] - U[i[:, 0], i[:, 1] - 1, i[:, 2]],
                  U[i[:, 0], i[:, 1], i[:, 2] + 1] - U[i[:, 0], i[:, 1], i[:, 2] - 1]], -1)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (fn * g).sum() < 0:
        f = f[:, ::-1]
    i = np.clip(((v - o) / vox - .5).round().astype(int), 0, np.array(U.shape) - 1)
    d = (S - C)[i[:, 0], i[:, 1], i[:, 2]]
    ob = make_mesh(name, v, f, smooth_shade=True, col=np.repeat(smooth(-.6 * vox, .9 * vox, d)[:, None], 3, 1))
    print(' ', name, 'dense', len(f))
    return ob


def dense(name, spec):
    t = time.time()
    S, vox, o = field(spec)
    C = snowcap(S, spec, vox, o)
    print(name, S.shape, f'{time.time() - t:.0f}s')
    hi = surface(name + '_hi', S, C, vox, o, -spec['below'] + vox * 1.5)
    # The same rock out of bigger blocks, for the versions with few triangles. Cut straight down from the dense one, those
    # few are left to span every crack, and fold over each other.
    k = max(2, round(max(spec['size']) / 30 / vox))
    n = [q // k for q in S.shape]
    few = lambda F: F[:n[0] * k, :n[1] * k, :n[2] * k].reshape(n[0], k, n[1], k, n[2], k).mean((1, 3, 5))
    return hi, surface(name + '_even', few(S), few(C), vox * k, o, -spec['below'] + vox * k * .8)


def stone_material():
    """Something like the shader in the game, for looking."""
    m = bpy.data.materials.new('stone')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = .85
    c = nt.nodes.new('ShaderNodeTexCoord')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.join(ASSETS, 'stone.jpg'))
    t.projection = 'BOX'
    t.projection_blend = .25
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (.22, .22, .22)
    nt.links.new(c.outputs['Object'], mp.inputs[0])
    nt.links.new(mp.outputs[0], t.inputs[0])
    h = nt.nodes.new('ShaderNodeHueSaturation')
    h.inputs['Saturation'].default_value = .45
    h.inputs['Value'].default_value = .85
    nt.links.new(t.outputs[0], h.inputs['Color'])
    nt.links.new(h.outputs[0], b.inputs['Base Color'])
    u = nt.nodes.new('ShaderNodeBump')
    u.inputs['Strength'].default_value = .5
    u.inputs['Distance'].default_value = .05
    nt.links.new(t.outputs[0], u.inputs['Height'])
    nt.links.new(u.outputs[0], b.inputs['Normal'])
    return m


def white_material():
    m = bpy.data.materials.new('snow')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (.84, .86, .92, 1)
    b.inputs['Roughness'].default_value = .8
    return m


def shape():
    """The dense rocks side by side on snow, in evening light."""
    global DENSE
    DENSE = 130
    s = reset()
    want = [a for a in argv() if a in ROCKS] or list(ROCKS)
    st, wh = stone_material(), white_material()
    x = 0
    for name in want:
        w = ROCKS[name]['size'][0]
        hi, even = dense(name, ROCKS[name])
        x += w * .62
        hi.location.x = x
        low = lower(even, name + '_low', 480 if name.startswith('rock') else 560, 62)
        low.location = (x, -w * 1.1, 0)
        even.hide_render = True
        x += w * .62
        for ob in (hi, low):
            ob.data.materials.append(st)
    make_mesh('ground', np.array([[-90, -90, 0], [90 + x, -90, 0], [90 + x, 90, 0], [-90, 90, 0]]), [[0, 1, 2], [0, 2, 3]], mat=wh)
    golden(sun=3.6, sky=.8, elev=13, azim=-52)
    persp((x / 2, -x * .95 - 5, 2.6 + x * .10), (x / 2, 0, 1.2), 55)
    s.view_settings.exposure = .1
    render_png(os.path.join(SCRATCH, 'rock_shape.png'), 1600, 700, 40)


def activate(ob, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for o in others:
        o.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def lower(hi, name, tris, angle=38):
    ob = hi.copy()
    ob.data = hi.data.copy()
    ob.name = name
    bpy.context.scene.collection.objects.link(ob)
    activate(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = tris / len(ob.data.polygons)
    bpy.ops.object.modifier_apply(modifier='d')
    print(name, len(ob.data.polygons))
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    return ob


def unwrap(ob, box):
    """Unwrap into a box of the atlas, in pixels from the bottom left."""
    activate(ob)
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    x0, y0, w, h = box
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, area_weight=.4, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=4 / min(w, h), margin_method='FRACTION', shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    l = ob.data.uv_layers[0]
    u = np.empty(len(ob.data.loops) * 2, np.float32)
    l.uv.foreach_get('vector', u)
    u = u.reshape(-1, 2)
    u = (u - u.min(0)) / np.maximum(np.ptp(u, 0), 1e-6)
    pad = 3
    u = (u * [w - 2 * pad, h - 2 * pad] + [x0 + pad, y0 + pad]) / ATLAS
    l.uv.foreach_set('vector', u.astype(np.float32).ravel())


def bake(hi, low, img, kind, reach):
    m = low.data.materials[0] if low.data.materials else None
    if m is None:
        m = bpy.data.materials.new('bake')
        m.use_nodes = True
        low.data.materials.append(m)
    nt = m.node_tree
    n = nt.nodes.get('target') or nt.nodes.new('ShaderNodeTexImage')
    n.name = 'target'
    n.image = img
    nt.nodes.active = n
    activate(low, hi)
    s = bpy.context.scene
    s.cycles.samples = 48 if kind == 'AO' else 16
    s.render.bake.use_selected_to_active = True
    s.render.bake.cage_extrusion = reach
    s.render.bake.max_ray_distance = reach * 2.5
    s.render.bake.margin = 6
    s.render.bake.use_clear = False
    s.render.bake.margin_type = 'EXTEND'
    bpy.ops.object.bake(type=kind)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)[::-1]


def boxes(name):
    """Its place in the atlas: x, y, width, height in pixels from the bottom left."""
    lod = name.endswith('_lod')
    k = 'abcd'.index(name.removesuffix('_lod')[-1])
    x, y = (k % 2) * 512, (512 if k < 2 else 0)
    if name.startswith('boulder'):
        return x + 256, y, 256, 128
    return (x, y, 256, 128) if lod else (x, y + 128, 512, 384)


def corners(ob, *maps):
    v, t, uv, cn = tri_arrays(ob)
    p, n, u = v[t].reshape(-1, 3), cn.reshape(-1, 3), uv.reshape(-1, 2)
    # a corner looks up its texel a little inside its own triangle, then everything that meets there is averaged
    q = (uv + (uv.mean(1, keepdims=True) - uv) * .12).reshape(-1, 2)
    px = np.clip((q * ATLAS).astype(int), 0, ATLAS - 1)
    vi = t.ravel()
    c = [(np.bincount(vi, m[ATLAS - 1 - px[:, 1], px[:, 0]], len(v)) / np.maximum(np.bincount(vi, minlength=len(v)), 1))[vi] for m in maps]
    return p, n, u, np.stack([*c, c[0] * 0], -1)


def everything():
    s = reset()
    img = {k: bpy.data.images.new(k, ATLAS, ATLAS, float_buffer=True, is_data=True) for k in ('NORMAL', 'AO', 'EMIT')}
    for k, c in (('NORMAL', (.5, .5, 1, 1)), ('AO', (1, 1, 1, 1)), ('EMIT', (0, 0, 0, 1))):
        img[k].generated_color = c
    s.world.light_settings.distance = 1.6
    flag = bpy.data.materials.new('flag')
    flag.use_nodes = True
    nt = flag.node_tree
    nt.nodes.clear()
    a, e, o = [nt.nodes.new('ShaderNode' + q) for q in ('VertexColor', 'Emission', 'OutputMaterial')]
    a.layer_name = 'Col'
    nt.links.new(a.outputs[0], e.inputs[0]), nt.links.new(e.outputs[0], o.inputs[0])
    made = []
    for name, spec in ROCKS.items():
        t = time.time()
        hi, even = dense(name, spec)
        hi.data.materials.append(flag)
        even.hide_render = True
        big = name.startswith('rock')
        for nm, tris in [(name, 1390 if big else 560)] + ([(name + '_lod', 480)] if big else []):
            low = lower(hi if tris > 900 else even, nm, tris, 38 if tris > 900 else 62)
            low.data.materials.clear()
            unwrap(low, boxes(nm))
            for k, im in img.items():
                bake(hi, low, im, k, max(spec['size']) * (.03 if tris > 900 else .06))
            low.hide_render = True
            made.append((nm, low))
        for ob in (hi, even):
            bpy.data.meshes.remove(ob.data)
        print(name, f'done in {time.time() - t:.0f}s', flush=True)
    n = pixels(img['NORMAL'])[..., :3] * 2 - 1
    ao, snow = [np.clip(pixels(img[k])[..., 0], 0, 1) for k in ('AO', 'EMIT')]
    bad = (n[..., 2] < .08) | (ao < .02)                 # rays that went astray
    n[bad] = (0, 0, 1)
    ao[bad] = .5
    n = unit(n)
    save_png(os.path.join(ASSETS, 'alpine_rock_normal.png'), np.concatenate([n[..., :2] * .5 + .5, snow[..., None], ao[..., None]], -1))
    for nm, ob in made:
        write_glb(os.path.join(ASSETS, nm + '.glb'), nm, *weld(*corners(ob, ao, snow), 3))
    check()


def check():
    """The finished files, read back and lit like the game."""
    s = reset()
    m, snow = stone_material(), white_material()
    nt = m.node_tree
    N = lambda t: nt.nodes.new('ShaderNode' + t)
    img = N('TexImage')
    img.image = bpy.data.images.load(os.path.join(ASSETS, 'alpine_rock_normal.png'))
    img.image.colorspace_settings.name = 'Non-Color'
    img.image.alpha_mode = 'CHANNEL_PACKED'
    nm = N('NormalMap')
    sp, cb = N('SeparateColor'), N('CombineColor')
    nt.links.new(img.outputs[0], sp.inputs[0])
    cb.inputs[2].default_value = .93
    nt.links.new(sp.outputs[0], cb.inputs[0]), nt.links.new(sp.outputs[1], cb.inputs[1])
    nt.links.new(cb.outputs[0], nm.inputs['Color'])
    b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED')
    bump = next(q for q in nt.nodes if q.type == 'BUMP')
    nt.links.new(nm.outputs[0], bump.inputs['Normal'])
    mix = N('MixRGB')
    nt.links.new(sp.outputs[2], mix.inputs[0])
    nt.links.new(b.inputs['Base Color'].links[0].from_socket, mix.inputs[1])
    mix.inputs[2].default_value = (.84, .86, .92, 1)
    nt.links.new(mix.outputs[0], b.inputs['Base Color'])
    x = 0
    rows = [('rock_a', 0), ('rock_b', 0), ('rock_c', 0), ('rock_d', 0)]
    for name, y in rows:
        w = ROCKS[name]['size'][0]
        x += w * .6
        put = [(name, x, 0), (name + '_lod', x, 13)]
        if name != 'rock_d':
            put.append(('boulder_' + name[-1], x + w * .1, -5.5))
        for f, px, py in put:
            bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, f + '.glb'))
            ob = bpy.context.selected_objects[0]
            ob.location = (px, py, 0)
            ob.data.materials.clear()
            ob.data.materials.append(m)
        x += w * .6
    make_mesh('ground', np.array([[-90, -90, 0], [90 + x, -90, 0], [90 + x, 90, 0], [-90, 90, 0]]), [[0, 1, 2], [0, 2, 3]], mat=snow)
    golden(sun=3.6, sky=.8, elev=16, azim=-52)
    persp((x / 2, -x * .62 - 5, 5), (x / 2, 0, .9), 56)
    s.view_settings.exposure = .1
    render_png(os.path.join(SCRATCH, 'rock_check.png'), 1800, 800, 40)


if __name__ == '__main__':
    shape() if 'shape' in argv() else check() if 'check' in argv() else everything()
