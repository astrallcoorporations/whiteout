"""Shared helpers for the alpine asset bakers. Runs inside Blender's own Python (numpy + OpenImageIO, no scipy)."""
import bpy, os, sys, json, struct, math
import numpy as np
import OpenImageIO as oiio

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
ASSETS = os.path.join(ROOT, 'assets')
SCRATCH = os.environ.get('ALPINE_SCRATCH', os.path.join(os.environ.get('TEMP', '/tmp'), 'alpine-bake'))
os.makedirs(SCRATCH, exist_ok=True)


def argv():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


# ---------------------------------------------------------------- images
def save_png(path, a):
    """HxWxC floats 0..1, row 0 at the top, written as plain 8-bit with nothing premultiplied or colour managed."""
    a = np.clip(np.asarray(a, np.float32), 0, 1)
    if a.ndim == 2:
        a = a[..., None]
    b = np.ascontiguousarray((a * 255 + 0.5).astype(np.uint8))
    spec = oiio.ImageSpec(b.shape[1], b.shape[0], b.shape[2], 'uint8')
    spec.attribute('oiio:UnassociatedAlpha', 1)
    spec.attribute('png:compressionLevel', 9)
    o = oiio.ImageOutput.create(path)
    o.open(path, spec)
    o.write_image(b)
    o.close()


def load_img(path):
    cfg = oiio.ImageSpec()
    cfg.attribute('oiio:UnassociatedAlpha', 1)
    i = oiio.ImageInput.open(path, cfg)
    a = i.read_image('float')
    i.close()
    return np.asarray(a, np.float32)


def load_exr(path):
    """Every pass of a multilayer EXR as {pass: HxWxC}."""
    i = oiio.ImageInput.open(path)
    out = {}
    sub = 0
    while i.seek_subimage(sub, 0):
        names = i.spec().channelnames
        a = np.asarray(i.read_image(sub, 0, 0, len(names), 'float'), np.float32)
        for k, n in enumerate(names):
            parts = n.split('.')
            out.setdefault('.'.join(parts[-2:-1]) or 'Combined', []).append((parts[-1], a[..., k]))
        sub += 1
    i.close()
    r = {}
    for k, v in out.items():
        order = {c: j for j, c in enumerate('RGBAXYZV')}
        v.sort(key=lambda t: order.get(t[0], 9))
        r[k] = np.stack([x[1] for x in v], -1)
    return r


def to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1 / 2.4) - 0.055)


def to_linear(x):
    return np.where(x <= 0.04045, x / 12.92, np.power((np.maximum(x, 0) + 0.055) / 1.055, 2.4))


def bleed(rgb, alpha, floor=0.02):
    """Fill what is under the transparent pixels with the colour next to it, so mipmaps have no halo (push-pull)."""
    w = np.clip(alpha, 0, 1)[..., None] * (alpha[..., None] > floor)
    levels = [(rgb * w, w)]
    while min(levels[-1][0].shape[:2]) > 1:
        c, k = levels[-1]
        h, l = c.shape[0] // 2 * 2, c.shape[1] // 2 * 2
        c2 = (c[0:h:2, 0:l:2] + c[1:h:2, 0:l:2] + c[0:h:2, 1:l:2] + c[1:h:2, 1:l:2]) / 4
        k2 = (k[0:h:2, 0:l:2] + k[1:h:2, 0:l:2] + k[0:h:2, 1:l:2] + k[1:h:2, 1:l:2]) / 4
        levels.append((c2, k2))
    c, k = levels[-1]
    fill = c / np.maximum(k, 1e-6)
    for c, k in reversed(levels[:-1]):
        up = np.repeat(np.repeat(fill, 2, 0), 2, 1)
        up = up[:c.shape[0], :c.shape[1]]
        # soften the upsampled blocks
        up = (up + np.roll(up, 1, 0) + np.roll(up, -1, 0) + np.roll(up, 1, 1) + np.roll(up, -1, 1)) / 5
        t = np.clip(k * 4, 0, 1)
        fill = (c / np.maximum(k, 1e-6)) * t + up * (1 - t)
    return fill


# ---------------------------------------------------------------- noise and filters (all tile)
def blur(a, sigma, axes=(0, 1)):
    """Gaussian blur with wrapping edges."""
    f = np.fft.rfftn(a, axes=axes)
    fr = [np.fft.fftfreq(a.shape[ax]) for ax in axes]
    fr[-1] = np.fft.rfftfreq(a.shape[axes[-1]])
    s = sigma if isinstance(sigma, (tuple, list)) else [sigma] * len(axes)
    for ax, q, sg in zip(axes, fr, s):
        shape = [1] * a.ndim
        shape[ax] = len(q)
        f = f * np.exp(-2 * (math.pi * q * sg) ** 2).reshape(shape)
    return np.fft.irfftn(f, s=[a.shape[ax] for ax in axes], axes=axes).astype(np.float32)


def band_noise(shape, lo, hi, seed, beta=0.0, stretch=None):
    """Tileable noise with wavelengths between lo and hi pixels, zero mean and unit deviation."""
    r = np.random.default_rng(seed)
    f = np.fft.rfftn(r.standard_normal(shape))
    k2 = 0
    st = stretch or [1] * len(shape)
    for i, n in enumerate(shape):
        q = np.fft.rfftfreq(n) if i == len(shape) - 1 else np.fft.fftfreq(n)
        sh = [1] * len(shape)
        sh[i] = len(q)
        k2 = k2 + (q.reshape(sh) * st[i]) ** 2
    k = np.sqrt(k2)
    kk = np.maximum(k, 1e-9)
    m = np.exp(-(kk * lo * 0.6) ** 2) * (1 - np.exp(-(kk * hi) ** 2)) * kk ** (-beta)
    m[k == 0] = 0
    out = np.fft.irfftn(f * m, s=shape).astype(np.float32)
    return (out - out.mean()) / (out.std() + 1e-9)


def worley(n, cells, seed, size=None):
    """Tileable cellular noise on an n x n picture: nearest distance, second nearest, and the id of the nearest."""
    r = np.random.default_rng(seed)
    p = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing='ij'), -1) + r.random((cells, cells, 2))) / cells
    ids = np.arange(cells * cells).reshape(cells, cells)
    y, x = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n, indexing='ij')
    cy, cx = (y * cells).astype(int), (x * cells).astype(int)
    f1 = np.full((n, n), 9.0, np.float32)
    f2 = f1.copy()
    who = np.zeros((n, n), int)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            q = p[(cy + dy) % cells, (cx + dx) % cells]
            d = np.hypot((q[..., 0] - y + .5) % 1 - .5, (q[..., 1] - x + .5) % 1 - .5) * cells
            i = ids[(cy + dy) % cells, (cx + dx) % cells]
            near = d < f1
            f2 = np.where(near, f1, np.where((d < f2) & (i != who), d, f2))
            who = np.where(near, i, who)
            f1 = np.where(near, d, f1)
    return f1, f2, who


def normal_from_height(h, scale):
    """Tangent normal of a tiling height picture, row 0 at the top, y up. scale = height units per pixel step."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * scale
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5 * scale  # up the picture
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


# ---------------------------------------------------------------- Blender scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.use_denoising = False
    s.render.threads_mode = 'AUTO'
    s.view_settings.view_transform = 'Standard'
    s.render.film_transparent = True
    w = bpy.data.worlds.new('w')
    s.world = w
    return s


def make_mesh(name, v, tris, col=None, uv=None, normals=None, mat=None, smooth_shade=False, link=True):
    """v Nx3, tris Mx3, col Nx3 or Nx4 linear per vertex, uv per corner (3M x 2) or per vertex, normals per vertex."""
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, np.float32)
    tris = np.asarray(tris, np.int32)
    me.vertices.add(len(v))
    me.vertices.foreach_set('co', v.ravel())
    me.loops.add(len(tris) * 3)
    me.loops.foreach_set('vertex_index', tris.ravel())
    me.polygons.add(len(tris))
    me.polygons.foreach_set('loop_start', np.arange(0, len(tris) * 3, 3, dtype=np.int32))
    if smooth_shade or normals is not None:
        me.polygons.foreach_set('use_smooth', np.ones(len(tris), bool))
    me.update(calc_edges=True)
    if col is not None:
        c = np.ones((len(v), 4), np.float32)
        c[:, :np.shape(col)[1]] = col
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', c.ravel())
    if uv is not None:
        u = np.asarray(uv, np.float32)
        if len(u) == len(v) and len(u) != len(tris) * 3:
            u = u[tris.ravel()]
        l = me.uv_layers.new(name='UVMap')
        l.uv.foreach_set('vector', u.ravel())
    if normals is not None:
        me.normals_split_custom_set_from_vertices(np.asarray(normals, np.float32))
    if mat:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    if link:
        bpy.context.scene.collection.objects.link(ob)
    return ob


def tri_arrays(ob):
    """Evaluated vertices, triangles (Mx3), corner uvs (Mx3x2) and corner normals (Mx3x3) of an object."""
    dg = bpy.context.evaluated_depsgraph_get()
    e = ob.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    n = len(me.loop_triangles)
    t = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', t)
    lo = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get('loops', lo)
    uv = None
    if me.uv_layers:
        u = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers.active.uv.foreach_get('vector', u)
        uv = u.reshape(-1, 2)[lo].reshape(-1, 3, 2)
    cn = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', cn)
    cn = cn.reshape(-1, 3)[lo].reshape(-1, 3, 3)
    e.to_mesh_clear()
    return v.reshape(-1, 3), t.reshape(-1, 3), uv, cn


def attr_material(name, rough=0.9, attr='Col'):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfDiffuse')
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = attr
    nt.links.new(a.outputs['Color'], b.inputs['Color'])
    nt.links.new(b.outputs[0], o.inputs[0])
    return m


def ortho(loc, target, height, up='Y'):
    from mathutils import Vector
    s = bpy.context.scene
    c = bpy.data.cameras.new('cam')
    c.type = 'ORTHO'
    c.clip_end = 1000
    o = bpy.data.objects.new('cam', c)
    s.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', up).to_euler()
    asp = s.render.resolution_x / s.render.resolution_y
    c.ortho_scale = height * max(asp, 1)
    s.camera = o
    return o


def persp(loc, target, fov=45):
    from mathutils import Vector
    s = bpy.context.scene
    c = bpy.data.cameras.new('cam')
    c.angle = math.radians(fov)
    c.clip_end = 2000
    o = bpy.data.objects.new('cam', c)
    s.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Z' if True else 'Y').to_euler()
    s.camera = o
    return o


def render_passes(path, w, h, samples, ao_distance=None):
    """Render and return the passes: Combined, 'Diffuse Color' (albedo), Normal (world), 'Ambient Occlusion'."""
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = False
    vl = s.view_layers[0]
    vl.use_pass_normal = vl.use_pass_diffuse_color = vl.use_pass_ambient_occlusion = True
    if ao_distance:
        s.world.light_settings.distance = ao_distance
    f = s.render.image_settings
    try:
        f.media_type = 'MULTI_LAYER_IMAGE'
    except Exception:
        pass
    f.file_format = 'OPEN_EXR_MULTILAYER'
    f.color_depth = '32'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return load_exr(path if path.endswith('.exr') else path + '.exr')


def golden(sun=4.0, sky=0.55, elev=14, azim=-55, colour=(1.0, 0.72, 0.42), sky_colour=(0.42, 0.58, 0.95)):
    """A low warm sun with blue sky fill, for judging the work."""
    s = bpy.context.scene
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy = sun
    l.color = colour
    l.angle = math.radians(0.8)
    o = bpy.data.objects.new('sun', l)
    s.collection.objects.link(o)
    o.rotation_euler = (math.radians(90 - elev), 0, math.radians(azim))
    s.world.use_nodes = True
    bg = next(n for n in s.world.node_tree.nodes if n.type == 'BACKGROUND') if s.world.node_tree.nodes else None
    if bg is None:
        nt = s.world.node_tree
        bg = nt.nodes.new('ShaderNodeBackground')
        out = nt.nodes.new('ShaderNodeOutputWorld')
        nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = (*sky_colour, 1)
    bg.inputs[1].default_value = sky


def render_png(path, w, h, samples=48, transparent=False, denoise=True):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.cycles.samples = samples
    s.cycles.use_denoising = denoise
    s.render.film_transparent = transparent
    f = s.render.image_settings
    try:
        f.media_type = 'IMAGE'
    except Exception:
        pass
    f.file_format = 'PNG'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- GLB
def write_glb(path, name, pos, nrm, uv, col, idx):
    """One mesh, one primitive. Input is Blender space (Z up, front at -Y); the file is Y up, front at +Z.
    uv has its origin at the bottom left, as three.js wants it once StowKit has flipped the picture."""
    pos = np.asarray(pos, np.float32)
    nrm = unit(np.asarray(nrm, np.float32)).astype(np.float32)
    p = np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], -1).astype('<f4')
    n = np.stack([nrm[:, 0], nrm[:, 2], -nrm[:, 1]], -1).astype('<f4')
    t = np.stack([uv[:, 0], 1 - uv[:, 1]], -1).astype('<f4')
    c = np.ones((len(p), 4))
    c[:, :np.shape(col)[1]] = col
    c = (np.clip(c, 0, 1) * 255 + .5).astype('u1')
    i = np.asarray(idx).ravel().astype('<u2' if len(p) < 65536 else '<u4')
    blobs, views, acc = [], [], []
    off = 0
    for a, target, ctype, typ, norm in ((p, 34962, 5126, 'VEC3', 0), (n, 34962, 5126, 'VEC3', 0), (t, 34962, 5126, 'VEC2', 0),
                                        (c, 34962, 5121, 'VEC4', 1), (i, 34963, 5123 if i.dtype == '<u2' else 5125, 'SCALAR', 0)):
        b = a.tobytes()
        b += b'\0' * (-len(b) % 4)
        views.append(dict(buffer=0, byteOffset=off, byteLength=len(b), target=target))
        d = dict(bufferView=len(views) - 1, componentType=ctype, count=len(a), type=typ)
        if norm:
            d['normalized'] = True
        if a is p:
            d['min'], d['max'] = p.min(0).tolist(), p.max(0).tolist()
        acc.append(d)
        blobs.append(b)
        off += len(b)
    j = dict(asset=dict(version='2.0', generator='talonfall tools/bake'), scene=0, scenes=[dict(nodes=[0])],
             nodes=[dict(mesh=0, name=name)],
             meshes=[dict(name=name, primitives=[dict(attributes=dict(POSITION=0, NORMAL=1, TEXCOORD_0=2, COLOR_0=3), indices=4)])],
             buffers=[dict(byteLength=off)], bufferViews=views, accessors=acc)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    bin_ = b''.join(blobs)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942) + bin_)
    print(f'  {name}: {len(i) // 3} triangles, {len(p)} vertices, size '
          f'{np.ptp(p[:, 0]):.2f} x {np.ptp(p[:, 1]):.2f} x {np.ptp(p[:, 2]):.2f} m')


def weld(pos, nrm, uv, col, tris_corner_count):
    """Corner soup to an indexed mesh."""
    key = np.concatenate([np.round(pos, 4), np.round(nrm, 3), np.round(uv, 5), np.round(col, 3)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return pos[first], nrm[first], uv[first], col[first], inv.reshape(-1, 3)
