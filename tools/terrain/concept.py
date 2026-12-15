# Fogline concept render: the WW1 battlefield as it should look, built on the playable map's real ground
# (height.json sampled from src/game/map.ts groundAt). Blender X = game x, Y = -game z (no-man's-land is +Y), Z = up.
import bpy, bmesh, json, math, random, os, sys
import numpy as np
A = '/workspace/fogline-map/assets/'
OUT = '/workspace/fogline-map/'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PCT = int(argv[0]) if argv else 100
SAMPLES = int(argv[1]) if len(argv) > 1 else 96
VIEWS = argv[2].split(',') if len(argv) > 2 else ['main', 'trench', 'aerial']
D = json.load(open(OUT + 'height.json'))
T = D['T']
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(7)
col_root = sc.collection

def link(o):
    col_root.objects.link(o)
    return o

# ------------------------------------------------------------------ materials
def img(name, data=False):
    i = bpy.data.images.load(A + name, check_existing=True)
    if data: i.colorspace_settings.name = 'Non-Color'
    return i

def sock(node, ident, out=False):
    for s in (node.outputs if out else node.inputs):
        if s.identifier == ident: return s
    raise KeyError(ident)

def mixc(nt, fac, a, b):
    m = nt.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.clamp_factor = True
    nt.links.new(fac, sock(m, 'Factor_Float')); nt.links.new(a, sock(m, 'A_Color')); nt.links.new(b, sock(m, 'B_Color'))
    return sock(m, 'Result_Color', True)

def texset(nt, base, vec, res='2k'):
    """col, rough, nor (colour sockets) for a Poly Haven set, box-projected on vec."""
    out = []
    for suf, data in (('col', False), ('rough', True), ('nor', True)):
        p = f'{base}_{res}_{suf}.jpg'
        if not os.path.exists(A + p):
            out.append(None); continue
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(p, data); t.projection = 'BOX'; t.projection_blend = 0.25
        nt.links.new(vec, t.inputs['Vector'])
        out.append(t.outputs['Color'])
    return out

def coords(nt, scale, world=False):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale)
    if world:
        g = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(g.outputs['Position'], mp.inputs['Vector'])
    else:
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    return mp.outputs['Vector']

def new_mat(name):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']

def pbr(name, base, scale=1.0, tint=(1, 1, 1, 1), rough_add=0.0, nstr=1.0, world=False):
    m, nt, b = new_mat(name)
    v = coords(nt, scale, world)
    c, r, n = texset(nt, base, v)
    tm = nt.nodes.new('ShaderNodeMix'); tm.data_type = 'RGBA'; tm.blend_type = 'MULTIPLY'; sock(tm, 'Factor_Float').default_value = 1
    nt.links.new(c, sock(tm, 'A_Color')); sock(tm, 'B_Color').default_value = tint
    nt.links.new(sock(tm, 'Result_Color', True), b.inputs['Base Color'])
    if r is not None:
        mth = nt.nodes.new('ShaderNodeMath'); mth.operation = 'ADD'; mth.use_clamp = True
        nt.links.new(r, mth.inputs[0]); mth.inputs[1].default_value = rough_add
        nt.links.new(mth.outputs[0], b.inputs['Roughness'])
    if n is not None:
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
        nt.links.new(n, nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m

M_planks = pbr('revetment', 'dark_wooden_planks', 0.8, (0.85, 0.78, 0.68, 1), 0.05, 1.3)
M_wood = pbr('timber', 'weathered_planks', 1.0, (0.62, 0.55, 0.47, 1), 0.0, 1.0)
M_sack = pbr('sandbag', 'hessian_230', 2.0, (0.30, 0.26, 0.21, 1), 0.1, 2.2)
M_bark = pbr('bark', 'bark_brown_02', 1.2, (0.45, 0.42, 0.40, 1), 0.0, 1.4)
M_brick = pbr('brick', 'broken_brick_wall', 0.45, (0.72, 0.64, 0.6, 1), 0.0, 1.5)
M_rust = pbr('rust', 'rusty_metal_02', 0.7, (0.55, 0.45, 0.4, 1), 0.0, 1.0)
M_rust.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.5
M_wire, nt, b = new_mat('wire'); b.inputs['Base Color'].default_value = (0.08, 0.06, 0.05, 1); b.inputs['Metallic'].default_value = 0.8; b.inputs['Roughness'].default_value = 0.6
M_water, nt, b = new_mat('trench water'); b.inputs['Base Color'].default_value = (0.06, 0.05, 0.04, 1); b.inputs['Roughness'].default_value = 0.05

# ground: churned mud, wet mud in the hollows, withered grass in patches, standing water in the crater bottoms
M_ground, nt, b = new_mat('ground')
v = coords(nt, 1 / 2.6, True)
v2 = coords(nt, 1 / 3.4, True)
mud = texset(nt, 'brown_mud_03', v)
wet = texset(nt, 'mud_forest', v2)
rock = texset(nt, 'brown_mud_rocks_01', v2)
grass = texset(nt, 'withered_grass', v)
at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'mask'
sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(at.outputs['Color'], sp.inputs['Color'])
fwet, fgrass, fpool = sp.outputs[0], sp.outputs[1], sp.outputs[2]
fa = nt.nodes.new('ShaderNodeAttribute'); fa.attribute_name = 'rock'
frock = fa.outputs['Fac']
layers = []
for i in range(3):
    s = mixc(nt, frock, mud[i], rock[i])
    s = mixc(nt, fwet, s, wet[i])
    s = mixc(nt, fgrass, s, grass[i])
    layers.append(s)
# wet darkening and pools
dk = nt.nodes.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.blend_type = 'MULTIPLY'
nt.links.new(fwet, sock(dk, 'Factor_Float')); nt.links.new(layers[0], sock(dk, 'A_Color')); sock(dk, 'B_Color').default_value = (0.5, 0.47, 0.44, 1)
gd = nt.nodes.new('ShaderNodeMix'); gd.data_type = 'RGBA'; gd.blend_type = 'MULTIPLY'; sock(gd, 'Factor_Float').default_value = 1
nt.links.new(sock(dk, 'Result_Color', True), sock(gd, 'A_Color')); sock(gd, 'B_Color').default_value = (0.36, 0.31, 0.27, 1)
base = sock(gd, 'Result_Color', True)
pool_col = (0.035, 0.032, 0.026, 1)
pm = nt.nodes.new('ShaderNodeMix'); pm.data_type = 'RGBA'
nt.links.new(fpool, sock(pm, 'Factor_Float')); nt.links.new(base, sock(pm, 'A_Color')); sock(pm, 'B_Color').default_value = pool_col
nt.links.new(sock(pm, 'Result_Color', True), b.inputs['Base Color'])
rr = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(layers[1], rr.inputs['Color'])
r1 = nt.nodes.new('ShaderNodeMath'); r1.operation = 'MULTIPLY'; nt.links.new(rr.outputs[0], r1.inputs[0]); r1.inputs[1].default_value = 0.9
rp = nt.nodes.new('ShaderNodeMapRange'); nt.links.new(fpool, rp.inputs['Value'])
r2 = nt.nodes.new('ShaderNodeMix'); r2.data_type = 'FLOAT'
nt.links.new(fpool, sock(r2, 'Factor_Float')); nt.links.new(r1.outputs[0], sock(r2, 'A_Float')); sock(r2, 'B_Float').default_value = 0.025
nt.links.new(sock(r2, 'Result_Float', True), b.inputs['Roughness'])
nflat = mixc(nt, fpool, layers[2], layers[2])
nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.4
inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0; nt.links.new(fpool, inv.inputs[1])
st = nt.nodes.new('ShaderNodeMath'); st.operation = 'MULTIPLY'; nt.links.new(inv.outputs[0], st.inputs[0]); st.inputs[1].default_value = 1.5
nt.links.new(st.outputs[0], nm.inputs['Strength'])
nt.links.new(layers[2], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])

# ------------------------------------------------------------------ ground mesh from the game's height field
xs = np.array(D['xs']); zs = np.array(D['zs']); H = np.array(D['h'], dtype=np.float32).reshape(len(zs), len(xs))
nz, nx = H.shape
def blur(a, r):
    k = np.ones(2 * r + 1) / (2 * r + 1)
    a = np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, mode='edge'), k, 'valid'), 1, a)
    return np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, mode='edge'), k, 'valid'), 0, a)
B = blur(H, 7)
X, Z = np.meshgrid(xs, zs)
def fbm(x, z, s, seed):
    rs = np.random.RandomState(seed); v = 0; a = 1
    for o in range(4):
        th = rs.rand() * 6.28; ph = rs.rand(2) * 50
        u = (x * math.cos(th) - z * math.sin(th)) * s; w = (x * math.sin(th) + z * math.cos(th)) * s
        v = v + a * (np.sin(u + ph[0]) * np.sin(w * 1.3 + ph[1])); s *= 2.1; a *= 0.5
    return v * 0.5 + 0.5
trench = (np.abs(X) < 101) & (Z > T['front'] - 0.05) & (Z < T['back'] + 0.05)
for r in D['net']:
    trench |= (X > r['x0'] - 0.05) & (X < r['x1'] + 0.05) & (Z > r['z0'] - 0.05) & (Z < r['z1'] + 0.05)
hollow = B - H
n1 = fbm(X, Z, 0.09, 1); n2 = fbm(X, Z, 0.35, 2)
pool = np.clip((hollow - 0.16) * 5 + (n2 - 0.5) * 0.6, 0, 1) * (Z < -3) * (~trench)
wetm = np.clip(hollow * 2.6 + 0.45 + (n1 - 0.5) * 0.6, 0, 1)
wetm[trench] = 1
grassm = np.where(Z > 3, np.clip((n1 - 0.38) * 3.5, 0, 1) * np.clip((Z - 3) / 6, 0, 1), np.clip((n1 - 0.62) * 3, 0, 0.6) * np.clip((-Z - 40) / 30, 0, 1))
grassm = grassm * (1 - np.clip(hollow * 4, 0, 1)) * (~trench)
rockm = np.clip((n2 - 0.55) * 3, 0, 1) * np.clip(-hollow * 3, 0, 1) * (Z < -4)
verts = np.stack([X.ravel(), -Z.ravel(), H.ravel()], 1)
ii = np.arange(nz * nx).reshape(nz, nx)
quads = np.stack([ii[:-1, :-1].ravel(), ii[:-1, 1:].ravel(), ii[1:, 1:].ravel(), ii[1:, :-1].ravel()], 1)
me = bpy.data.meshes.new('ground')
me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
me.loops.add(quads.size); me.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
me.polygons.add(len(quads)); me.polygons.foreach_set('loop_start', (np.arange(len(quads)) * 4).astype(np.int32)); me.polygons.foreach_set('loop_total', np.full(len(quads), 4, np.int32))
me.update(calc_edges=True); me.validate()
me.polygons.foreach_set('use_smooth', np.ones(len(quads), bool))
ca = me.color_attributes.new('mask', 'FLOAT_COLOR', 'POINT')
cols = np.stack([wetm.ravel(), grassm.ravel(), pool.ravel(), np.ones(nz * nx)], 1).astype(np.float32)
ca.data.foreach_set('color', cols.ravel())
ra = me.attributes.new('rock', 'FLOAT', 'POINT'); ra.data.foreach_set('value', rockm.ravel().astype(np.float32))
me.materials.append(M_ground)
G = link(bpy.data.objects.new('ground', me))
def gh(x, z):
    i = np.clip(np.searchsorted(xs, x), 1, nx - 1); j = np.clip(np.searchsorted(zs, z), 1, nz - 1)
    return float(H[j, i])

# ------------------------------------------------------------------ helpers
def box(name, w, d, h, loc, rot=(0, 0, 0), mat=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for vv in bm.verts: vv.co.x *= w; vv.co.y *= d; vv.co.z *= h
    bm.to_mesh(me); bm.free()
    if mat: me.materials.append(mat)
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    return o
def inst(src, loc, rot=(0, 0, 0), scale=(1, 1, 1)):
    o = link(bpy.data.objects.new(src.name + '.i', src.data)); o.location = loc; o.rotation_euler = rot; o.scale = scale
    return o
far = box('far ground', 1400, 1400, 0.1, (0, 150, -1.2), mat=M_ground)
XR = (-70, 70)   # how much of the 200 m line gets full detail (the cameras look at the middle)

# ------------------------------------------------------------------ the fire trench
L = XR[1] - XR[0] + 20; cx = 0
fy = -T['front']; by = -T['back']
box('front wall', L, 0.06, -T['floor'] + 0.15, (cx, fy + 0.03, (T['floor'] + 0.15) / 2), mat=M_planks)
box('step face', L, 0.06, T['step'] - T['floor'], (cx, -T['stepEdge'] - 0.03, (T['step'] + T['floor']) / 2), mat=M_planks)
box('step top', L, fy + T['stepEdge'], 0.06, (cx, (fy - T['stepEdge']) / 2, T['step'] - 0.03), mat=M_wood)
box('back wall', L, 0.06, -T['floor'] + 0.1, (cx, by - 0.03, (T['floor'] + 0.1) / 2), mat=M_planks)
box('floor mud', L, 2.0, 0.05, (cx, 0, T['floor'] - 0.02), mat=M_ground)
box('trench water', L, 1.9, 0.01, (cx, -0.2, T['floor'] + 0.05), mat=M_water)
post = box('post', 0.12, 0.1, 2.2, (0, 0, -100), mat=M_wood)
for x in range(XR[0], XR[1], 2):
    inst(post, (x + R.uniform(-.05, .05), fy + 0.02, -0.7), (R.uniform(-.04, .04), R.uniform(-.03, .03), 0))
    inst(post, (x + 1, by - 0.02, -0.75), (R.uniform(-.04, .04), R.uniform(-.03, .03), 0))
for yy in (0.2, -0.66):
    box('runner', L, 0.07, 0.06, (cx, yy, T['duck'] - 0.075), mat=M_wood)
slat = box('slat', 0.09, 1.08, 0.035, (0, 0, -100), mat=M_wood)
x = XR[0]
while x < XR[1]:
    inst(slat, (x + R.uniform(-.008, .008), -0.23, T['duck'] - 0.018 + R.uniform(-.004, .004)), (R.uniform(-.02, .02), R.uniform(-.015, .015), R.uniform(-.03, .03)))
    x += 0.15
# sandbag: a soft, squashed sack
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1)
for vv in bm.verts:
    vv.co.x *= 0.31; vv.co.y *= 0.17; vv.co.z *= 0.085
    if vv.co.z < -0.055: vv.co.z = -0.055 - (vv.co.z + 0.055) * 0.15
    if abs(vv.co.x) > 0.25: vv.co.y *= 0.8; vv.co.z *= 0.85
sme = bpy.data.meshes.new('sandbag'); bm.to_mesh(sme); bm.free()
for p in sme.polygons: p.use_smooth = True
sme.materials.append(M_sack)
bag = link(bpy.data.objects.new('sandbag', sme)); bag.location = (0, 0, -100)
bags = [bag]
for vi in range(2):
    m2 = sme.copy(); rr2 = random.Random(100 + vi)
    for vv in m2.vertices:
        c_ = vv.co
        c_.z += 0.012 * math.sin(c_.x * 25 + vi * 2) * math.cos(c_.y * 30) + rr2.uniform(-0.004, 0.004)
        c_.x *= 1 + 0.06 * math.sin(c_.y * 12 + vi)
    o2 = link(bpy.data.objects.new('sandbag%d' % vi, m2)); o2.location = (0, 0, -100); bags.append(o2)
def bagwall(y0, ydir, rows, xr, top):
    for r in range(rows):
        for c in range(2 if r < rows - 1 else 1):
            yy = y0 + ydir * (0.2 + c * 0.32 + r * 0.06)
            x = xr[0] + (0.31 if (r + c) % 2 else 0)
            while x < xr[1]:
                z0 = max(gh(x, -yy), top - rows * 0.15)
                inst(bags[R.randrange(3)], (x + R.uniform(-.03, .03), yy + R.uniform(-.03, .03), z0 + 0.07 + r * 0.145), (R.uniform(-.08, .08), R.uniform(-.05, .05), R.uniform(-.06, .06)), (R.uniform(.95, 1.05), 1, R.uniform(.9, 1.1)))
                x += 0.62 + R.uniform(-.02, .02)
bagwall(fy, 1, 4, XR, T['parapet'])
bagwall(by, -1, 3, XR, 0.25)
# lanterns in the trench, warm
for x in (-26, -8, 11, 30):
    l = bpy.data.lights.new('lantern', 'POINT'); l.energy = 25; l.color = (1.0, 0.62, 0.3); l.shadow_soft_size = 0.05
    o = link(bpy.data.objects.new('lantern', l)); o.location = (x, by + 0.25, -0.35)
    box('lamp', 0.1, 0.1, 0.16, (x, by + 0.25, -0.35), mat=M_rust)

# ------------------------------------------------------------------ barbed wire on stakes
def curve_obj(name, pts, bevel=0.004, mat=M_wire):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = bevel; cu.bevel_resolution = 1
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*p, 1)
    cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu))
stake = box('stake', 0.06, 0.06, 1.35, (0, 0, -100), mat=M_wood)
for wz in T['wire']:
    wy = -wz; x = -80.0; tops = []
    while x < 80:
        if R.random() < 0.07: x += 6; tops.append(None); continue
        g = gh(x, wz); tl = (R.uniform(-.15, .15), R.uniform(-.12, .12), 0)
        inst(stake, (x, wy, g + 0.5), tl)
        tops.append((x + tl[1] * 0.6, wy - tl[0] * 0.6, g + 1.1 + R.uniform(-.1, .05)))
        x += 3 + R.uniform(-.4, .4)
    # strands between neighbouring stakes, sagging, a few snapped
    for a, b in zip(tops, tops[1:]):
        if a is None or b is None: continue
        for k, hk in enumerate((1.0, 0.62, 0.28)):
            if R.random() < 0.08: continue
            pts = []
            for s in range(9):
                t = s / 8; px = a[0] + (b[0] - a[0]) * t; py = a[1] + (b[1] - a[1]) * t
                gz = gh(px, -py); top = a[2] + (b[2] - a[2]) * t
                pz = gz + (top - gz) * hk - 0.12 * math.sin(math.pi * t) * hk
                pts.append((px, py + R.uniform(-.02, .02), pz))
            curve_obj('strand', pts, 0.003)
    # loose concertina coils in front of the line
    x = -78.0
    while x < 78:
        seg = R.uniform(4, 9)
        pts = []; n = int(seg * 14)
        for s in range(n):
            t = s / n; px = x + seg * t; ang = t * seg / 0.32 * math.pi * 2
            gz = gh(px, wz - 0.9)
            rr = 0.42 + R.uniform(-.03, .03)
            pts.append((px + math.sin(ang) * 0.04, wy + 0.9 + math.cos(ang) * rr, gz + rr * 0.9 + math.sin(ang) * rr * 0.9))
        if R.random() < 0.85: curve_obj('coil', pts, 0.0025)
        x += seg + R.uniform(1, 5)

# ------------------------------------------------------------------ shattered trees, stumps, fallen trunks
def shattered(name, h, r, seed):
    rr = random.Random(seed)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=9, radius1=r, radius2=r * 0.55, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    for vv in bm.verts:
        a = math.atan2(vv.co.y, vv.co.x)
        k = 1 + 0.12 * math.sin(a * 3 + seed) + rr.uniform(-.05, .05)
        vv.co.x *= k; vv.co.y *= k
        if vv.co.z > h - 0.01: vv.co.z = h - rr.uniform(0, h * 0.25)  # splintered top
        if vv.co.z < 0.01: vv.co.x *= 1.35; vv.co.y *= 1.35; vv.co.z = -0.3  # flared root
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.5], cuts=3)
    for vv in bm.verts:
        bend = (vv.co.z / max(h, 1)) ** 2 * rr.uniform(-0.4, 0.4)
        vv.co.x += bend
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(M_bark)
    o = link(bpy.data.objects.new(name, me))
    # a couple of broken limbs
    for j in range(rr.randint(0, 3)):
        lz = rr.uniform(h * 0.4, h * 0.85); ll = rr.uniform(0.6, 2.2)
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r * 0.35, radius2=r * 0.12, depth=ll)
        bmesh.ops.translate(bm, vec=(0, 0, ll / 2), verts=bm.verts)
        lm = bpy.data.meshes.new(name + 'limb'); bm.to_mesh(lm); bm.free(); lm.materials.append(M_bark)
        lo = link(bpy.data.objects.new(name + 'limb', lm)); lo.parent = o; lo.location = (0, 0, lz)
        lo.rotation_euler = (rr.uniform(0.6, 1.2), 0, rr.uniform(0, 6.28))
    return o
def clear_of_wire(y):
    return all(abs(y + w) > 2.0 for w in T['wire'])
trees = []
for i in range(46):
    x = R.uniform(-95, 95); y = R.uniform(9, 150) if i < 38 else R.uniform(-60, -12)
    if not clear_of_wire(y) or abs(y) < 6: continue
    z = -y; tall = R.random() < 0.6
    o = shattered('tree%d' % i, R.uniform(3.5, 10) if tall else R.uniform(0.4, 1.6), R.uniform(0.16, 0.36), i)
    o.location = (x, y, gh(x, z) - 0.05); o.rotation_euler = (R.uniform(-.12, .12), R.uniform(-.12, .12), R.uniform(0, 6.28))
for name in ('dead_tree_trunk', 'dead_tree_trunk_02', 'bark_debris_01'):
    p = A + name + '/' + name + '.gltf'
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=p)
    new = [o for o in bpy.data.objects if o not in before]
    srcs = [o for o in new if o.type == 'MESH']
    for s in srcs:
        s.location = (0, 0, -100)
        for k in range(6 if name != 'bark_debris_01' else 14):
            x = R.uniform(-60, 60); y = R.uniform(8, 90)
            if not clear_of_wire(y): continue
            o = inst(s, (x, y, gh(x, -y) - 0.1), (0, 0, R.uniform(0, 6.28)))
            o.scale = (1.0, 1.0, 1.0)

# ------------------------------------------------------------------ ruined buildings (the farm in no-man's-land + far silhouettes)
def ruin_wall(name, w, hmax, thick, seed, gable=False):
    rr = random.Random(seed)
    bm = bmesh.new()
    nxv, nzv = max(2, int(w / 0.25)), max(2, int(hmax / 0.25))
    bmesh.ops.create_grid(bm, x_segments=nxv, y_segments=nzv, size=0.5)
    for vv in bm.verts: vv.co.z = (vv.co.y + 0.5) * hmax; vv.co.x *= w; vv.co.y = 0
    ph = [rr.uniform(0, 6.28) for _ in range(3)]
    def top(x):
        t = 0.55 + 0.25 * math.sin(x * 0.9 + ph[0]) + 0.15 * math.sin(x * 2.7 + ph[1]) + 0.08 * math.sin(x * 7.1 + ph[2])
        if gable: t = max(t, 1 - abs(x) / (w / 2) * 0.5) if rr.random() < 2 else t
        return min(1.0, t) * hmax
    kill = [f for f in bm.faces if f.calc_center_median().z > top(f.calc_center_median().x)]
    # a few blown-out holes (windows / shell hits)
    for _ in range(rr.randint(1, 3)):
        hx, hz, hr = rr.uniform(-w / 3, w / 3), rr.uniform(0.8, hmax * 0.7), rr.uniform(0.4, 0.9)
        kill += [f for f in bm.faces if (f.calc_center_median().x - hx) ** 2 + ((f.calc_center_median().z - hz) * 1.2) ** 2 < hr * hr]
    bmesh.ops.delete(bm, geom=list(set(kill)), context='FACES')
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(M_brick)
    return link(bpy.data.objects.new(name, me))
def house(cx_, cy_, w, d, hmax, yaw, seed):
    walls = [((0, -d / 2), w, 0), ((0, d / 2), w, math.pi), ((-w / 2, 0), d, math.pi / 2), ((w / 2, 0), d, -math.pi / 2)]
    g = gh(cx_, -cy_)
    for k, ((ox, oy), ww, a) in enumerate(walls):
        o = ruin_wall('ruin', ww, hmax * random.Random(seed + k).uniform(0.6, 1.25), 0.42, seed * 10 + k, gable=(k >= 2))
        ca, sa = math.cos(yaw), math.sin(yaw)
        o.location = (cx_ + ox * ca - oy * sa, cy_ + ox * sa + oy * ca, g - 0.2); o.rotation_euler = (0, 0, yaw + a)
    for _ in range(int(w * d / 3)):   # rubble heaps
        rx, ry = R.uniform(-w / 2 - 2, w / 2 + 2), R.uniform(-d / 2 - 2, d / 2 + 2)
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=R.uniform(0.15, 0.5))
        me = bpy.data.meshes.new('rubble'); bm.to_mesh(me); bm.free(); me.materials.append(M_brick)
        o = link(bpy.data.objects.new('rubble', me)); o.location = (cx_ + rx, cy_ + ry, gh(cx_ + rx, -cy_ - ry)); o.scale = (1, 1, 0.5)
    # charred roof beams
    for _ in range(3):
        o = box('beam', 0.18, R.uniform(2, d * 1.1), 0.18, (cx_ + R.uniform(-w / 3, w / 3), cy_, g + R.uniform(0.6, hmax * 0.8)), (R.uniform(-.6, .6), 0, yaw + R.uniform(-.4, .4)), M_wood)
RU = D['ruin']
house((RU['x0'] + RU['x1']) / 2, -(RU['z0'] + RU['z1']) / 2, RU['x1'] - RU['x0'], RU['z1'] - RU['z0'], RU['wallTop'] + 0.8, 0, 11)
for k, (hx, hy, hw) in enumerate(((-75, 175, 11), (22, 190, 14), (70, 168, 9), (-20, 215, 18), (110, 200, 10))):
    house(hx, hy, hw, hw * 0.7, R.uniform(4.5, 7.5), R.uniform(-.3, .3), 40 + k)

# ------------------------------------------------------------------ broken fences, debris, crates, iron sheets
for f in range(9):
    x = R.uniform(-80, 80); y = R.uniform(-45, -8) if f < 5 else R.uniform(30, 120); a = R.uniform(0, 3.14)
    n = R.randint(4, 9)
    for k in range(n):
        px, py = x + math.cos(a) * k * 2.2, y + math.sin(a) * k * 2.2
        if not clear_of_wire(py): continue
        g = gh(px, -py)
        if R.random() < 0.85: box('fencepost', 0.1, 0.1, R.uniform(0.7, 1.3), (px, py, g + 0.35), (R.uniform(-.3, .3), R.uniform(-.3, .3), a), M_wood)
        if k < n - 1 and R.random() < 0.6:
            for hk in (0.45, 0.9):
                if R.random() < 0.65:
                    box('rail', 2.3, 0.04, 0.1, ((px + x + math.cos(a) * (k + 1) * 2.2) / 2, (py + y + math.sin(a) * (k + 1) * 2.2) / 2, g + hk), (R.uniform(-.1, .1), R.uniform(-.25, .25), a), M_wood)
for i in range(140):
    x = R.uniform(-70, 70); y = R.uniform(3, 70) if i < 100 else R.uniform(-30, -2)
    if abs(y) < 2.2 or not clear_of_wire(y): continue
    g = gh(x, -y); k = R.random()
    if k < 0.45: box('plank', R.uniform(0.8, 2.6), 0.2, 0.03, (x, y, g + 0.03), (R.uniform(-.2, .2), R.uniform(-.2, .2), R.uniform(0, 6.28)), M_wood)
    elif k < 0.65:
        bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=14, y_segments=2, size=0.5)
        for vv in bm.verts: vv.co.x *= 1.8; vv.co.y *= 0.8; vv.co.z = 0.025 * math.sin(vv.co.x * 40)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.004)
        me = bpy.data.meshes.new('sheet'); bm.to_mesh(me); bm.free(); me.materials.append(M_rust)
        o = link(bpy.data.objects.new('sheet', me)); o.location = (x, y, g + 0.05); o.rotation_euler = (R.uniform(-.3, .3), R.uniform(-.3, .3), R.uniform(0, 6.28))
    elif k < 0.8: box('crate', 0.7, 0.45, 0.4, (x, y, g + 0.15), (R.uniform(-.3, .3), R.uniform(-.3, .3), R.uniform(0, 6.28)), M_wood)
    else:
        for b in range(R.randint(2, 6)): inst(bags[b % 3], (x + R.uniform(-.6, .6), y + R.uniform(-.6, .6), g + 0.06 + b * 0.05), (R.uniform(-.4, .4), R.uniform(-.3, .3), R.uniform(0, 6.28)))

# a burning wreck far out (warm light in the fog) and a smouldering spot by the ruin
for (fx, fy_, e) in ((24, 62, 900), (-31, 58, 450), (-58, 120, 1500)):
    l = bpy.data.lights.new('fire', 'POINT'); l.energy = e; l.color = (1.0, 0.45, 0.15); l.shadow_soft_size = 0.6
    o = link(bpy.data.objects.new('fire', l)); o.location = (fx, fy_, gh(fx, -fy_) + 0.6)

# ------------------------------------------------------------------ sky, dusk sun, fog
W = bpy.data.worlds.new('dusk'); sc.world = W
try: W.use_nodes = True
except Exception: pass
wn = W.node_tree; bg = wn.nodes['Background']
env = wn.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(A + 'sky_2k.hdr')
mpw = wn.nodes.new('ShaderNodeMapping'); tcw = wn.nodes.new('ShaderNodeTexCoord'); mpw.inputs['Rotation'].default_value = (0, 0, 2.2)
wn.links.new(tcw.outputs['Generated'], mpw.inputs['Vector']); wn.links.new(mpw.outputs['Vector'], env.inputs['Vector'])
tint = wn.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; sock(tint, 'Factor_Float').default_value = 1
wn.links.new(env.outputs['Color'], sock(tint, 'A_Color')); sock(tint, 'B_Color').default_value = (0.62, 0.62, 0.7, 1)
wn.links.new(sock(tint, 'Result_Color', True), bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.6
vol = wn.nodes.new('ShaderNodeVolumePrincipled'); vol.inputs['Density'].default_value = 0.0035; vol.inputs['Color'].default_value = (0.62, 0.64, 0.68, 1); vol.inputs['Anisotropy'].default_value = 0.45

sun = bpy.data.lights.new('low sun', 'SUN'); sun.energy = 2.6; sun.color = (1.0, 0.56, 0.32); sun.angle = math.radians(3)
so = link(bpy.data.objects.new('low sun', sun)); so.rotation_euler = (math.radians(80), 0, math.radians(200))
# ground fog: a slab of volume thick at the ground, thinning by 6 m, broken up by noise
fog = box('ground fog', 3000, 3000, 9, (0, 80, 2.5))
fm, nt, b0 = new_mat('fog')
nt.nodes.remove(b0)
pv = nt.nodes.new('ShaderNodeVolumePrincipled'); pv.inputs['Color'].default_value = (0.55, 0.57, 0.6, 1); pv.inputs['Anisotropy'].default_value = 0.35
geo = nt.nodes.new('ShaderNodeNewGeometry')
sxyz = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Position'], sxyz.inputs['Vector'])
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1.0; mr.inputs['From Max'].default_value = 5.5; mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0
nt.links.new(sxyz.outputs['Z'], mr.inputs['Value'])
pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; nt.links.new(mr.outputs['Result'], pw.inputs[0]); pw.inputs[1].default_value = 2.2
nz_ = nt.nodes.new('ShaderNodeTexNoise'); nz_.inputs['Scale'].default_value = 0.045; nz_.inputs['Detail'].default_value = 3; nt.links.new(geo.outputs['Position'], nz_.inputs['Vector'])
cr = nt.nodes.new('ShaderNodeMapRange'); cr.inputs['From Min'].default_value = 0.35; cr.inputs['From Max'].default_value = 0.7; nt.links.new(nz_.outputs['Fac'], cr.inputs['Value'])
m1 = nt.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; nt.links.new(pw.outputs[0], m1.inputs[0]); nt.links.new(cr.outputs['Result'], m1.inputs[1])
# thinner near the trench so the line stays readable, as in the game (fog thickens out in no-man's-land)
dy = nt.nodes.new('ShaderNodeMapRange'); dy.inputs['From Min'].default_value = 4; dy.inputs['From Max'].default_value = 40; dy.inputs['To Min'].default_value = 0.25; dy.inputs['To Max'].default_value = 1.0
nt.links.new(sxyz.outputs['Y'], dy.inputs['Value'])
m2 = nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; nt.links.new(m1.outputs[0], m2.inputs[0]); nt.links.new(dy.outputs['Result'], m2.inputs[1])
m3 = nt.nodes.new('ShaderNodeMath'); m3.operation = 'MULTIPLY'; nt.links.new(m2.outputs[0], m3.inputs[0]); m3.inputs[1].default_value = 0.03
nt.links.new(m3.outputs[0], pv.inputs['Density'])
nt.links.new(pv.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
fog.data.materials.append(fm)
fog.visible_shadow = False
# thin haze far and high, so distance greys out (no shadow rays through it, so the light still reaches the ground)
haze = box('haze', 3000, 3000, 60, (0, 150, 20))
hm, nt, b0 = new_mat('haze'); nt.nodes.remove(b0)
hv = nt.nodes.new('ShaderNodeVolumePrincipled'); hv.inputs['Density'].default_value = 0.0025; hv.inputs['Color'].default_value = (0.66, 0.66, 0.7, 1); hv.inputs['Anisotropy'].default_value = 0.5
nt.links.new(hv.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
haze.data.materials.append(hm); haze.visible_shadow = False

# ------------------------------------------------------------------ render
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.device = 'CPU'; cy.samples = SAMPLES; cy.use_denoising = True
for k, v_ in (('volume_bounces', 0), ('max_bounces', 4), ('diffuse_bounces', 2), ('glossy_bounces', 2), ('transmission_bounces', 0), ('volume_step_rate', 3.0), ('volume_max_steps', 256), ('use_adaptive_sampling', True), ('adaptive_threshold', 0.03)):
    try: setattr(cy, k, v_)
    except Exception as e: print('skip', k, e)
sc.render.resolution_x = 1920; sc.render.resolution_y = 1080; sc.render.resolution_percentage = PCT
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
sc.view_settings.exposure = -0.1
sc.render.image_settings.file_format = 'PNG'
def cam(name, loc, target, lens):
    c = bpy.data.cameras.new(name); c.lens = lens; c.clip_end = 5000
    o = link(bpy.data.objects.new(name, c)); o.location = loc
    d = (target[0] - loc[0], target[1] - loc[1], target[2] - loc[2])
    import mathutils
    o.rotation_euler = mathutils.Vector(d).to_track_quat('-Z', 'Y').to_euler()
    return o
cams = {
    'main': cam('main', (-9, -3.6, 1.75), (3, 30, -0.1), 22),
    'trench': cam('trench', (-14, 0.15, -0.1), (10, 0.55, -0.75), 20),
    'aerial': cam('aerial', (-62, -28, 24), (-12, 45, -2), 26),
}
bpy.ops.wm.save_as_mainfile(filepath=OUT + 'blender/concept.blend')
for v_ in VIEWS:
    sc.camera = cams[v_]
    sc.render.filepath = OUT + ('concept_%s.png' % v_ if PCT == 100 else 'test_%s.png' % v_)
    bpy.ops.render.render(write_still=True)
    print('RENDERED', sc.render.filepath, flush=True)
