# Puts the generated rider on the game's own skeleton: same bone names, joints fitted to this body.
import bpy, sys, numpy as np
from mathutils import Vector
src, out, TRIS = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
me = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = me; me.select_set(True)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.data.objects):
    if o is not me: bpy.data.objects.remove(o)
co = np.empty(len(me.data.vertices) * 3); me.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
k = 1.75 / (co[:, 2].max() - co[:, 2].min())
co = (co - [0, 0, co[:, 2].min()]) * k
co[:, 0] -= (co[:, 0].max() + co[:, 0].min()) / 2
me.data.vertices.foreach_set('co', co.ravel()); me.data.update()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0002); bpy.ops.object.mode_set(mode='OBJECT')
d = me.modifiers.new('d', 'DECIMATE'); d.ratio = int(TRIS) / sum(len(p.vertices) - 2 for p in me.data.polygons); d.use_symmetry = False
bpy.ops.object.modifier_apply(modifier='d')
co = np.empty(len(me.data.vertices) * 3); me.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
def cut(z, lo, hi, h=0.02):  # middle of a slice, by its extents
    s = co[(abs(co[:, 2] - z) < h) & (co[:, 0] > lo) & (co[:, 0] < hi)]
    return Vector(((s[:, 0].min() + s[:, 0].max()) / 2, (s[:, 1].min() + s[:, 1].max()) / 2, z))
J = {}
for side, sg in (('Left', 1), ('Right', -1)):
    leg = lambda z: cut(z, 0.012, 0.4) if sg > 0 else cut(z, -0.4, -0.012)
    knee, shin = leg(0.485), leg(0.26)
    J[side + 'UpLeg'] = Vector((0.5 * leg(0.70).x + sg * 0.047, 0.0, 0.868)); J[side + 'Leg'] = knee + Vector((0, 0.01, 0))
    J[side + 'Foot'] = Vector((shin.x + (shin.x - knee.x) * 0.5, shin.y, 0.139)); J[side + 'ToeBase'] = J[side + 'Foot'] + Vector((0, -0.12, -0.09))
    tip = co[co[:, 0] * sg > (co[:, 0] * sg).max() - 0.07].mean(0)
    sh = Vector((sg * 0.178, 0.0, 1.372)); fist = Vector(tip); ax = (fist - sh)
    band = lambda t: Vector(co[(abs(((co - np.array(sh)) @ np.array(ax.normalized())) - t * ax.length) < 0.02) & (co[:, 0] * sg > 0.24)].mean(0))
    el, wr = band(0.46), band(0.86)
    sh.y = el.y * 0.6
    J[side + 'Shoulder'] = Vector((sg * 0.04, sh.y, 1.375)); J[side + 'Arm'] = sh; J[side + 'ForeArm'] = el; J[side + 'Hand'] = wr
    print(side, {n: [round(v, 3) for v in J[side + n]] for n in ('UpLeg', 'Leg', 'Foot', 'Arm', 'ForeArm', 'Hand')}, 'arm', round((el - sh).length, 3), round((wr - el).length, 3))
for n, p in dict(Hips=(0, 0, 0.96), Spine02=(0, 0, 1.083), Spine01=(0, 0, 1.206), Spine=(0, 0, 1.333), neck=(0, 0.01, 1.43), Head=(0, 0, 1.51), head_end=(0, 0, 1.75), headfront=(0, -0.15, 1.51)).items(): J[n] = Vector(p)
PAR = dict(Spine02='Hips', Spine01='Spine02', Spine='Spine01', neck='Spine', Head='neck', head_end='Head', headfront='Head')
KID = dict(Hips='Spine02', Spine02='Spine01', Spine01='Spine', Spine='neck', neck='Head', Head='head_end')
for s in ('Left', 'Right'):
    PAR.update({s + 'Shoulder': 'Spine', s + 'Arm': s + 'Shoulder', s + 'ForeArm': s + 'Arm', s + 'Hand': s + 'ForeArm', s + 'UpLeg': 'Hips', s + 'Leg': s + 'UpLeg', s + 'Foot': s + 'Leg', s + 'ToeBase': s + 'Foot'})
    KID.update({s + 'Shoulder': s + 'Arm', s + 'Arm': s + 'ForeArm', s + 'ForeArm': s + 'Hand', s + 'UpLeg': s + 'Leg', s + 'Leg': s + 'Foot', s + 'Foot': s + 'ToeBase'})
arm = bpy.data.objects.new('Armature', bpy.data.armatures.new('Armature')); bpy.context.collection.objects.link(arm)
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = arm; arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); eb = arm.data.edit_bones
order = ['Hips'] + [n for n in ('Spine02', 'Spine01', 'Spine', 'neck', 'Head', 'head_end', 'headfront')] + [s + n for s in ('Left', 'Right') for n in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase')]
for n in order:
    b = eb.new(n); b.head = J[n]
    b.tail = J[KID[n]] if n in KID else J[n] + (Vector((0, -0.07, 0)) if 'Toe' in n else (J[n] - J[PAR[n]]).normalized() * 0.08)
    if n in PAR: b.parent = eb[PAR[n]]
for n in ('head_end', 'headfront'): eb[n].use_deform = False
bpy.ops.object.mode_set(mode='OBJECT')
for n in ('head_end', 'headfront'): arm.data.bones[n].use_deform = False
# Weights: smooth falloff from each bone's own segment, limb by limb so nothing leaks across a gap, then relaxed over the surface.
n = len(co); names = [b for b in order if b not in ('head_end', 'headfront')]; W = np.zeros((n, len(names)), np.float32)
ix = {b: i for i, b in enumerate(names)}
def at(a, b): a, b = np.array(a), np.array(b); return np.clip(((co - a) @ (b - a)) / ((b - a) @ (b - a)), -9, 9)
step = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
x, y, z = co.T
# spine column by height
zs = [('Hips', 0.98), ('Spine02', 1.10), ('Spine01', 1.22), ('Spine', 1.33), ('neck', 1.47), ('Head', 1.52)]
col = np.zeros((n, len(names)), np.float32); prev = np.ones(n)
for (a, za), (b, zb) in zip(zs, zs[1:]):
    t = step(z, (za + zb) / 2 - 0.055, (za + zb) / 2 + 0.055) if b != 'Head' else step(z, 1.485, 1.515)
    col[:, ix[a]] += prev * (1 - t); prev = prev * t
col[:, ix['Head']] += prev
W[:] = col
for s, sg in (('Left', 1), ('Right', -1)):
    A, E, H = (np.array(J[s + q]) for q in ('Arm', 'ForeArm', 'Hand'))
    d = (H - A) / np.linalg.norm(H - A); t = (co - A) @ d; off = np.linalg.norm(co - A - np.outer(t, d), axis=1)
    pack = (y > 0.115) | ((abs(x) < 0.165) & (y > 0.07))
    out_ = step(t + (abs(x) - 0.178) * 0.6, -0.035, 0.085) * (off < 0.155) * (x * sg > 0.12) * ~pack * (z > 0.7)
    te, th = (co - E) @ d, (co - H) @ d
    fe, ha = step(te, -0.055, 0.055), step(th, -0.02, 0.02)
    W *= (1 - out_)[:, None]
    W[:, ix[s + 'Arm']] += out_ * (1 - fe); W[:, ix[s + 'ForeArm']] += out_ * fe * (1 - ha); W[:, ix[s + 'Hand']] += out_ * fe * ha
    mine = (step(x * sg, -0.03, 0.03)) * (out_ < 0.5) * (abs(x) < 0.42)
    up = mine * step(z, 0.93, 0.80); W *= (1 - up)[:, None]
    kn, an, to = step(z, 0.545, 0.425), step(z, 0.215, 0.165), 0
    W[:, ix[s + 'UpLeg']] += up * (1 - kn); W[:, ix[s + 'Leg']] += up * kn * (1 - an); W[:, ix[s + 'Foot']] += up * kn * an
# Relax so folds bend instead of shearing, but keep helmet, pack and boots stiff.
e = np.empty(len(me.data.edges) * 2, np.int64); me.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
stiff = (z > 1.5) | (z < 0.17) | ((y > 0.12) & (z > 0.9) & (z < 1.42) & (abs(x) < 0.19))
deg = np.bincount(e.ravel(), minlength=n).clip(1)
for _ in range(10):
    s = np.zeros_like(W); np.add.at(s, e[:, 0], W[e[:, 1]]); np.add.at(s, e[:, 1], W[e[:, 0]])
    m = s / deg[:, None]; W[~stiff] = 0.5 * W[~stiff] + 0.5 * m[~stiff]
pk = (y > 0.12) & (z > 0.88) & (z < 1.45) & (abs(x) < 0.19); W[pk] = 0; W[pk, ix['Spine01']] = 0.5; W[pk, ix['Spine']] = 0.5
top = np.argsort(-W, 1)[:, :4]; keep = np.zeros_like(W); np.put_along_axis(keep, top, np.take_along_axis(W, top, 1), 1); keep[keep < 0.01] = 0; keep /= keep.sum(1, keepdims=True)
for b in names:
    g = me.vertex_groups.new(name=b); w = keep[:, ix[b]]
    for i in np.nonzero(w)[0]: g.add([int(i)], float(w[i]), 'REPLACE')
# The game's body space has its floor at -0.95.
for o in (me, arm): o.location.z = -0.95
bpy.ops.object.select_all(action='DESELECT'); me.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
me.parent = arm; m = me.modifiers.new('a', 'ARMATURE'); m.object = arm
me.name = me.data.name = 'char1'
for p in me.data.polygons: p.use_smooth = True
mat = me.data.materials[0]; mat.name = 'Material_0'
for i in bpy.data.images:
    if 'normal' in i.name: i.scale(1024, 1024)
nt = mat.node_tree
for l in list(nt.links):
    if l.to_socket.name in ('Metallic', 'Roughness'): nt.links.remove(l)
for i in bpy.data.images:
    if 'metallic' in i.name: bpy.data.images.remove(i); break
print('VERTS', len(me.data.vertices), 'TRIS', len(me.data.polygons), 'bad', int((~np.isfinite(keep)).sum()))
bpy.ops.wm.save_as_mainfile(filepath=out.replace('.glb', '.blend'))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90, export_animations=False, export_def_bones=False)
# Proof: a hard carve crouch, to see the joints bend.
from math import radians as r
from mathutils import Matrix
def swing(b, ax, a):
    pb = arm.pose.bones[b]; M = pb.matrix.copy(); p = M.to_translation(); bpy.context.view_layer.update()
    pb.matrix = Matrix.Translation(p) @ Matrix.Rotation(r(a), 4, ax) @ Matrix.Translation(-p) @ M; bpy.context.view_layer.update()
for b, ax, a in (('Hips', 'X', 25), ('Spine01', 'X', 20), ('LeftUpLeg', 'X', -95), ('LeftLeg', 'X', 85), ('RightUpLeg', 'X', -75), ('RightLeg', 'X', 70), ('LeftArm', 'Y', -45), ('LeftForeArm', 'X', -70), ('RightArm', 'Y', 35), ('RightForeArm', 'X', -70), ('Head', 'X', -30)): swing(b, ax, a)
bpy.ops.wm.save_as_mainfile(filepath=out.replace('.glb', '_pose.blend'), copy=True)
