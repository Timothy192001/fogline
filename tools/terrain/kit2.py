# Map pass 2 kit (Blender -> glTF): the detail props for the WW1 field and trench.
#   p2_coil     concertina barbed-wire coil (a helix of thin wire, 2 m long, ~1 m across)
#   p2_picket   iron screw picket with a corkscrew top and a loop of wire
#   p2_stake    a splintered wooden stake, leaning
#   p2_slump    five slumped sandbags piled at a trench foot (burlap texture, stitched seams)
#   p2_brace    revetment bracing: two uprights, a diagonal strut and a cross plank (worn timber)
# Run: blender -b --python kit2.py -- <out dir>
import bpy, bmesh, math, random, sys, os
import mathutils
sys.argv_ = sys.argv
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kit.py')).read().split('def snag')[0])
OUT = sys.argv[sys.argv.index('--') + 1]
reset()
def node(name):
    o = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(o); CUR[0] = o; return o
iron = bpy.data.materials.new('iron'); iron.use_nodes = True
b = iron.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.2, 0.15, 0.11, 1); b.inputs['Roughness'].default_value = 0.6; b.inputs['Metallic'].default_value = 0.8
def tube(bm, pts, r, seg=4):
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = t.cross(mathutils.Vector((0, 0, 1)))
        if a.length < 1e-3: a = mathutils.Vector((1, 0, 0))
        a.normalize(); c = t.cross(a)
        rings.append([bm.verts.new(p + (a * math.cos(k / seg * 6.2832) + c * math.sin(k / seg * 6.2832)) * r) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
V = lambda *a: mathutils.Vector(a[0] if len(a) == 1 else a)
# --- coil: helix, loops lean; barbs as tiny crossed bars
node('p2_coil'); bm = bmesh.new()
for strand in range(2):
    pts = []
    n = 5 * 10
    for i in range(n + 1):
        t = i / n; a = t * 5 * 2 * math.pi + strand * math.pi
        pts.append(V((t * 2.0 - 1.0 + 0.08 * math.sin(a * 0.5), 0.45 * math.cos(a), 0.45 + 0.42 * math.sin(a) + 0.02 * math.sin(t * 31))))
    tube(bm, pts, 0.008, 3)
rr = random.Random(5)
for i in range(26):
    ang = rr.uniform(0, 6.28)
    p = V(rr.uniform(-1, 1), math.cos(ang) * 0.45, 0.45 + math.sin(ang) * 0.43)
    d = V(0.03, 0.02, 0.02)
    tube(bm, [p - d, p + d], 0.006, 3)
obj('coil', bm, iron)
# --- picket: iron rod + corkscrew top, a drooping strand
node('p2_picket'); bm = bmesh.new()
tube(bm, [V(0, 0, 0), V(0, 0, 1.25)], 0.014, 5)
tube(bm, [V(0.03 * math.cos(i * 0.9), 0.03 * math.sin(i * 0.9), 1.25 + i * 0.012) for i in range(14)] + [V(0, 0, 1.45)], 0.01, 3)
tube(bm, [V(0.02, 0, 0.9 - 0.2 * math.sin(i / 8 * 3.14)) + V(i * 0.012, 0, 0) for i in range(9)], 0.006, 3)
obj('picket', bm, iron)
# --- stake: tapered splintered timber
node('p2_stake'); m = mat('bark', 'bark_brown_02', 256, rough=0.95)
bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.055, radius2=0.03, depth=1.3)
bmesh.ops.translate(bm, vec=(0, 0, 0.65), verts=bm.verts)
for v in bm.verts:
    if v.co.z > 1.2: v.co.z += rr.uniform(-0.12, 0.1); v.co.x += rr.uniform(-0.02, 0.02)
bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(0.12, 3, 'X'))
cyl_uv(bm, 0.5); obj('stake', bm, m)
# --- slump: five sandbags, lumpy
node('p2_slump'); ms = mat('sack', 'hessian_230', 256, rough=1.0)
def bag(cx, cy, cz, yaw, sx=0.42, sy=0.2, sz=0.14):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=1.0)
    for v in bm.verts:
        v.co.x *= sx; v.co.y *= sy; v.co.z *= sz
        k = 1 + 0.12 * math.sin(v.co.x * 14 + cx * 7) + rr.uniform(-0.04, 0.04); v.co.z *= k
        if abs(v.co.x) > sx * 0.8: v.co.z *= 0.55  # pinched seam ends
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(yaw, 3, 'Z'))
    bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=bm.verts)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x * 1.6, l.vert.co.y * 1.6 + l.vert.co.z)
    obj('bag', bm, ms)
for (x, y, z, a) in [(0, 0, 0.12, 0.1), (0.45, 0.1, 0.1, -0.3), (-0.4, 0.15, 0.1, 0.5), (0.1, 0.12, 0.3, -0.15), (0.55, 0.45, 0.07, 0.9)]: bag(x, y, z, a)
# --- brace: uprights, diagonal strut, cross plank
node('p2_brace'); mw = mat('rev', 'dark_wooden_planks', 256, rough=0.9)
def box(c, s, rot=0.0, axis='Y'):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= s[0]; v.co.y *= s[1]; v.co.z *= s[2]
        v.co += V(rr.uniform(-0.01, 0.01), rr.uniform(-0.01, 0.01), 0)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(rot, 3, axis))
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x + l.vert.co.y, l.vert.co.z * 0.5)
    obj('timber', bm, mw)
box((-0.9, 0, 1.0), (0.14, 0.14, 2.0)); box((0.9, 0, 1.0), (0.14, 0.14, 2.0))
box((0, 0.02, 1.55), (1.9, 0.05, 0.22)); box((0, 0.02, 0.5), (1.9, 0.05, 0.2))
box((0, -0.06, 1.0), (0.1, 0.07, 2.2), 0.82, 'Y')
export(os.path.join(OUT, 'fl_pass2.glb'))
