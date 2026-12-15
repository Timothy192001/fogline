# Fogline battlefield prop kit, baked in Blender for the game (glTF 2.0 .glb, small embedded JPG textures):
#   fl_snag_a/b/c   shell-shattered tall trees (stripped trunks, splintered tops, broken limbs)
#   fl_ruin_a/b     ruined brick farmhouses (broken walls, gable ends, charred beams, rubble)
#   fl_fence        a broken post-and-rail fence section
# Run: blender -b --python kit.py -- <out dir>
import bpy, bmesh, math, random, sys, os
A = '/workspace/fogline-map/assets/'
OUT = sys.argv[sys.argv.index('--') + 1]
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def img(name, px):
    i = bpy.data.images.load(A + name)
    if i.size[0] > px:
        i.scale(px, px)
        p = '/tmp/flkit_%s_%d.jpg' % (name.replace('.jpg', ''), px)
        i.filepath_raw = p; i.file_format = 'JPEG'
        bpy.context.scene.render.image_settings.quality = 80
        i.save()
        bpy.data.images.remove(i)
        i = bpy.data.images.load(p)
        if 'nor' in name: i.colorspace_settings.name = 'Non-Color'
    return i
MATS = {}
def mat(name, base, px, tint=(1, 1, 1, 1), rough=0.95):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); MATS[name] = m
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    c = nt.nodes.new('ShaderNodeTexImage'); c.image = img(base + '_1k_col.jpg', px)
    nt.links.new(c.outputs['Color'], b.inputs['Base Color'])
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = img(base + '_1k_nor.jpg', px); n.image.colorspace_settings.name = 'Non-Color'
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough
    return m
def obj(name, bm, m):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    o.parent = CUR[0]
    return o
CUR = [None]
def cyl_uv(bm, r_scale=1.0):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        us = []
        for l in f.loops:
            a = math.atan2(l.vert.co.y, l.vert.co.x)
            us.append(a)
        # keep a face from wrapping across the seam
        if max(us) - min(us) > math.pi: us = [u + 2 * math.pi if u < 0 else u for u in us]
        for l, a in zip(f.loops, us):
            l[uv].uv = (a / (2 * math.pi) * 1.5 * r_scale, l.vert.co.z / 1.5)
def export(path):
    kw = dict(filepath=path, export_format='GLB', use_selection=False, export_apply=True, export_yup=True)
    for k, v in (('export_image_format', 'JPEG'), ('export_jpeg_quality', 78), ('export_normals', True), ('export_tangents', False), ('export_attributes', False), ('export_materials', 'EXPORT')):
        kw[k] = v
    try: bpy.ops.export_scene.gltf(**kw)
    except TypeError as e:
        kw.pop('export_jpeg_quality', None); kw.pop('export_attributes', None); bpy.ops.export_scene.gltf(**kw)
    print('EXPORTED', path, os.path.getsize(path))

def snag(seed, h, r):
    rr = random.Random(seed)
    m = mat('bark', 'bark_brown_02', 512, rough=0.95)
    seg = 9; rings = 9
    bm = bmesh.new()
    rows = []
    ph = [rr.uniform(0, 6.28) for _ in range(3)]
    lean = (rr.uniform(-0.35, 0.35), rr.uniform(-0.35, 0.35))
    for j in range(rings + 1):
        t = j / rings; z = -0.25 + t * (h + 0.25)
        rad = r * (1.45 - 0.45 * t if t < 0.1 else 1.0 - 0.45 * t) 
        row = []
        for i in range(seg):
            a = i / seg * 2 * math.pi
            k = 1 + 0.13 * math.sin(a * 3 + ph[0]) + 0.06 * math.sin(a * 5 + ph[1] + t * 4) + rr.uniform(-0.03, 0.03)
            zz = z
            if j == rings: zz = h - rr.uniform(0, h * 0.22) * (0.5 + 0.5 * math.sin(a * 2 + ph[2]) ** 2)  # splintered top
            x = math.cos(a) * rad * k + lean[0] * t * t * h * 0.15; y = math.sin(a) * rad * k + lean[1] * t * t * h * 0.15
            row.append(bm.verts.new((x, y, zz)))
        rows.append(row)
    for j in range(rings):
        for i in range(seg):
            a, b = rows[j][i], rows[j][(i + 1) % seg]
            c, d = rows[j + 1][(i + 1) % seg], rows[j + 1][i]
            bm.faces.new((a, b, c, d))
    # splinter spikes on the top ring
    for i in range(0, seg, 2):
        v = rows[rings][i]
        tip = bm.verts.new((v.co.x * 0.6, v.co.y * 0.6, v.co.z + rr.uniform(0.2, 0.7)))
        bm.faces.new((v, rows[rings][(i + 1) % seg], tip))
    bm.normal_update(); cyl_uv(bm)
    o = obj('snag', bm, m)
    for k in range(rr.randint(1, 3)):
        lz = rr.uniform(h * 0.35, h * 0.85); ll = rr.uniform(0.7, 2.2)
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r * 0.33, radius2=r * 0.08, depth=ll)
        bmesh.ops.translate(bm, vec=(0, 0, ll / 2), verts=bm.verts)
        a = rr.uniform(0, 6.28); tilt = rr.uniform(0.6, 1.2)
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(tilt, 3, 'X'))
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(a, 3, 'Z'))
        bmesh.ops.translate(bm, vec=(0, 0, lz), verts=bm.verts)
        cyl_uv(bm, 0.5)
        obj('limb', bm, m)
    return o

def ruin(seed, w, d, hmax):
    rr = random.Random(seed)
    m = mat('brick', 'broken_brick_wall', 512, rough=0.92)
    mw = mat('beam', 'bark_brown_02', 256, rough=0.9)
    walls = [((0, -d / 2), w, 0), ((0, d / 2), w, math.pi), ((-w / 2, 0), d, math.pi / 2), ((w / 2, 0), d, -math.pi / 2)]
    import mathutils
    for k, ((ox, oy), ww, a) in enumerate(walls):
        hm = hmax * rr.uniform(0.55, 1.0) + (2.2 if k >= 2 else 0) * rr.random()
        bm = bmesh.new()
        nxv, nzv = max(2, int(ww / 0.5)), max(2, int(hm / 0.5))
        bmesh.ops.create_grid(bm, x_segments=nxv, y_segments=nzv, size=0.5)
        for v in bm.verts: v.co.z = (v.co.y + 0.5) * hm; v.co.x *= ww; v.co.y = 0
        ph = [rr.uniform(0, 6.28) for _ in range(3)]
        def top(x):
            t = 0.6 + 0.22 * math.sin(x * 0.7 + ph[0]) + 0.13 * math.sin(x * 2.3 + ph[1]) + 0.07 * math.sin(x * 6.1 + ph[2])
            if k >= 2: t = max(t, (1 - abs(x) / (ww / 2)) * rr.uniform(0.9, 1.0)) if rr.random() < 0.6 else t
            return min(1.0, t) * hm
        kill = [f for f in bm.faces if f.calc_center_median().z > top(f.calc_center_median().x)]
        for _ in range(rr.randint(1, 3)):
            hx, hz, hr = rr.uniform(-ww / 3, ww / 3), rr.uniform(1.0, max(1.1, hm * 0.6)), rr.uniform(0.5, 1.0)
            kill += [f for f in bm.faces if (f.calc_center_median().x - hx) ** 2 + ((f.calc_center_median().z - hz) * 1.2) ** 2 < hr * hr]
        bmesh.ops.delete(bm, geom=list(set(kill)), context='FACES')
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for l in f.loops: l[uv].uv = (l.vert.co.x / 2.5, l.vert.co.z / 2.5)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.4)
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(a, 3, 'Z'))
        bmesh.ops.translate(bm, vec=(ox, oy, -0.3), verts=bm.verts)
        obj('wall', bm, m)
    for _ in range(int(w * d / 6)):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=rr.uniform(0.25, 0.7))
        for v in bm.verts: v.co.z *= 0.45
        bmesh.ops.translate(bm, vec=(rr.uniform(-w / 2 - 1.5, w / 2 + 1.5), rr.uniform(-d / 2 - 1.5, d / 2 + 1.5), -0.05), verts=bm.verts)
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for l in f.loops: l[uv].uv = (l.vert.co.x / 2, (l.vert.co.y + l.vert.co.z) / 2)
        obj('rubble', bm, m)
    for _ in range(4):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        L = rr.uniform(2.5, d * 1.1)
        for v in bm.verts: v.co.x *= 0.2; v.co.y *= L; v.co.z *= 0.2
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(rr.uniform(-0.6, 0.6), 3, 'X') @ mathutils.Matrix.Rotation(rr.uniform(-.4, .4), 3, 'Z'))
        bmesh.ops.translate(bm, vec=(rr.uniform(-w / 3, w / 3), rr.uniform(-d / 4, d / 4), rr.uniform(0.6, hmax * 0.7)), verts=bm.verts)
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for l in f.loops: l[uv].uv = ((l.vert.co.x + l.vert.co.z) / 1.5, l.vert.co.y / 1.5)
        obj('beam', bm, mw)

def fence(seed):
    rr = random.Random(seed)
    m = mat('fencewood', 'weathered_planks', 256, rough=0.9)
    import mathutils
    for k in range(4):
        x = k * 2.2 - 3.3
        if rr.random() < 0.15: continue
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        hh = rr.uniform(0.8, 1.3)
        for v in bm.verts: v.co.x *= 0.11; v.co.y *= 0.11; v.co.z = (v.co.z + 0.5) * (hh + 0.3) - 0.3
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(rr.uniform(-.25, .25), 3, 'X') @ mathutils.Matrix.Rotation(rr.uniform(-.25, .25), 3, 'Y'))
        bmesh.ops.translate(bm, vec=(x, 0, 0), verts=bm.verts)
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for l in f.loops: l[uv].uv = ((l.vert.co.x + l.vert.co.y) * 2, l.vert.co.z)
        obj('post', bm, m)
        if k < 3:
            for hk in (0.45, 0.9):
                if rr.random() < 0.35: continue
                bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
                for v in bm.verts: v.co.x *= 2.35; v.co.y *= 0.05; v.co.z *= 0.11
                droop = rr.uniform(-0.35, 0.1) if rr.random() < 0.4 else 0
                bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(droop, 3, 'Y'))
                bmesh.ops.translate(bm, vec=(x + 1.1, rr.uniform(-.06, .06), hk), verts=bm.verts)
                uv = bm.loops.layers.uv.verify()
                for f in bm.faces:
                    for l in f.loops: l[uv].uv = (l.vert.co.x / 1.2, (l.vert.co.z + l.vert.co.y) * 2)
                obj('rail', bm, m)

jobs = [('snag_a', lambda: snag(3, 7.5, 0.3)), ('snag_b', lambda: snag(8, 5.0, 0.24)), ('snag_c', lambda: snag(15, 9.5, 0.34)),
        ('ruin_a', lambda: ruin(21, 10, 7, 5.5)), ('ruin_b', lambda: ruin(34, 13, 8, 6.5)), ('fence', lambda: fence(5))]
reset()
for k, (name, fn) in enumerate(jobs):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e)
    CUR[0] = e
    n0 = len(bpy.data.objects)
    fn()
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' and o.parent == e for p in o.data.polygons)
    print('TRIS', name, tris)
    e.location = (k * 40, 0, 0)
export(os.path.join(OUT, 'fl_field.glb'))
