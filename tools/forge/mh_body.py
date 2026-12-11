# MakeHuman body on our skeleton.
#
# 1. Shape: MakeHuman's base mesh + its macro targets (gender, age, muscle, weight, height,
#    proportions, breast size / firmness, ethnic mix), exactly as MPFB blends them.
# 2. Joints: MakeHuman marks every joint with a small cluster of helper vertices; their centres give
#    the joint positions of this particular body.
# 3. Re-pose onto our skeleton: MakeHuman's "game engine" rig uses the same bone names as ours
#    (pelvis, spine_01, upperarm_l, ...) and comes with skin weights. Each bone's piece of the body is
#    turned from MakeHuman's rest pose (arms out in an A) to our bind pose, stretched along the bone
#    so joints land on our joints, and scaled across by one overall factor (body size).
# 4. Eyes, eyebrows and eyelashes are MakeHuman "proxies": each of their points is pinned to three
#    body points (plus an offset), so they follow any body shape.
#
# usage: mh_body.py <toolsdir> <skeleton.glb> <out.glb>        (settings from the recipe's "makehuman")
import sys, os, gzip, io, json, math, numpy as np
from PIL import Image
sys.path.insert(0, sys.argv[1])
from gltf import GLB, world_mats
from arms import write_glb
from recipe import R

HERE = os.path.dirname(os.path.abspath(__file__))
from recipe import ASSETS
import trench
if R.get('style') == 'blight': import blight as trench  # Blighthold recipes: medieval painters (opt-in)
MPFB = os.path.join(ASSETS, 'makehuman', 'mpfb', 'data')
SYS = os.path.join(ASSETS, 'makehuman', 'system')
NAME_MAP = {'head': 'Head', 'Root': 'root'}


# ---------------- shape ----------------
def read_base():
    V, VT, F, FT, G = [], [], [], [], []
    group = ''
    for line in open(os.path.join(MPFB, '3dobjs', 'base.obj')):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '): group = line.split(None, 1)[1].strip()
        elif line.startswith('f '):
            ps = [p.split('/') for p in line.split()[1:]]
            F.append([int(p[0]) - 1 for p in ps]); FT.append([int(p[1]) - 1 for p in ps]); G.append(group)
    return np.array(V, float), np.array(VT, float), F, FT, G


def read_target(name):
    path = os.path.join(MPFB, 'targets', name + '.target.gz')
    if not os.path.exists(path): return None
    idx, d = [], []
    for line in gzip.open(path, 'rt'):
        line = line.strip()
        if not line or line.startswith('#'): continue
        p = line.split(); idx.append(int(p[0])); d.append([float(x) for x in p[1:4]])
    return np.array(idx, int), np.array(d, float).reshape(-1, 3)


MACRO = json.load(open(os.path.join(MPFB, 'targets', 'macrodetails', 'macro.json')))['macrotargets']


def components(name, value):
    """MPFB's _interpolate_macro_components (same rounding)."""
    out = []
    for p in MACRO[name]['parts']:
        if p['lowest'] < value < p['highest']:
            pos = (value - p['lowest']) / (p['highest'] - p['lowest'])
            if p['low']: out.append((p['low'], round(1 - pos, 4)))
            if p['high']: out.append((p['high'], round(pos, 4)))
    return out


def target_stack(m, cutoff=0.01):
    """MPFB's calculate_target_stack_from_macro_info_dict."""
    c = {k: components(k, m[k]) for k in ['gender', 'age', 'muscle', 'weight', 'proportions', 'height', 'cupsize', 'firmness']}
    t = []
    for race, rv in m['race'].items():
        if rv > 0.0001:
            for a in c['age']:
                for g in c['gender']:
                    w = rv * g[1] * a[1]
                    if w > cutoff: t.append((f'macrodetails/{race}-{g[0]}-{a[0]}', w))
    for g in c['gender']:
        for a in c['age']:
            for mu in c['muscle']:
                for we in c['weight']:
                    base = g[1] * a[1] * mu[1] * we[1]
                    if base > cutoff: t.append((f'macrodetails/universal-{g[0]}-{a[0]}-{mu[0]}-{we[0]}', base))
                    for h in c['height']:
                        w = base * h[1]
                        if w > cutoff: t.append((f'macrodetails/height/{g[0]}-{a[0]}-{mu[0]}-{we[0]}-{h[0]}', w))
                    if g[0] == 'female':
                        for cu in c['cupsize']:
                            for fi in c['firmness']:
                                w = a[1] * mu[1] * we[1] * cu[1] * fi[1]
                                n = f'breast/female-{a[0]}-{mu[0]}-{we[0]}-{cu[0]}-{fi[0]}'
                                if w > cutoff and 'averagecup-averagefirmness' not in n and '-baby-' not in n: t.append((n, w))
                    for pr in c['proportions']:
                        w = base * pr[1]
                        if w > cutoff and '-baby-' not in f'-{a[0]}-': t.append((f'macrodetails/proportions/{g[0]}-{a[0]}-{mu[0]}-{we[0]}-{pr[0]}', w))
    return t


def shaped(V0, macro):
    V = V0.copy(); missing = []
    for name, w in target_stack(macro):
        t = read_target(name)
        if t is None: missing.append(name); continue
        V[t[0]] += w * t[1]
    if missing: print('  (no file for', len(missing), 'targets, e.g.', missing[:2], ')')
    return V


# ---------------- joints ----------------
def joint_centres(V, F, G):
    groups = {}
    for f, g in zip(F, G):
        if g.startswith('joint-'): groups.setdefault(g, set()).update(f)
    return {g: V[sorted(s)].mean(0) for g, s in groups.items()}


# ---------------- proxies (eyes, brows, lashes, later hair / clothes) ----------------
def read_proxy(path):
    """A MakeHuman proxy (.mhclo): settings, the pinned points, and body vertices it hides."""
    meta, refs, dele = {}, [], set()
    mode = None
    for line in open(path).read().splitlines():
        l = line.strip()
        if not l or l.startswith('#'): continue
        p = l.split()
        if p[0][0].isalpha():
            mode = 'verts' if p[0] == 'verts' else 'delete' if p[0] == 'delete_verts' else (mode if p[0] in ('material',) else None)
            if p[0] in ('x_scale', 'y_scale', 'z_scale'): meta[p[0]] = (int(p[1]), int(p[2]), float(p[3]))
            elif p[0] in ('obj_file', 'material'): meta[p[0]] = p[1]
            continue
        if mode == 'verts': refs.append([float(x) for x in p])
        elif mode == 'delete':
            k = 0
            while k < len(p):
                if k + 2 < len(p) and p[k + 1] == '-': dele.update(range(int(p[k]), int(p[k + 2]) + 1)); k += 3
                else: dele.add(int(p[k])); k += 1
    if dele: meta['delete'] = dele
    return meta, refs


def fit_proxy(path, V):
    """Positions of a proxy's points on body V, plus (ref vertex ids, ref weights) for skinning."""
    meta, refs = read_proxy(path)
    sc = []
    for ax, k in enumerate(('x_scale', 'y_scale', 'z_scale')):
        a, b, ref = meta.get(k, (0, 0, 1.0))
        sc.append(abs(V[a, ax] - V[b, ax]) / ref if ref else 1.0)
    sc = np.array(sc)
    P, ids, ws = [], [], []
    for r in refs:
        if len(r) == 1: P.append(V[int(r[0])]); ids.append([int(r[0])] * 3); ws.append([1, 0, 0]); continue
        i3 = [int(x) for x in r[:3]]; w3 = r[3:6]; off = np.array(r[6:9])
        P.append(sum(w * V[i] for w, i in zip(w3, i3)) + off * sc); ids.append(i3); ws.append(w3)
    obj = os.path.join(os.path.dirname(path), meta['obj_file'])
    _, VT, F, FT, _ = read_obj_any(obj)
    return np.array(P), np.array(ids), np.array(ws, float), VT, F, FT, meta


def read_obj_any(path):
    V, VT, F, FT, G = [], [], [], [], []
    for line in open(path):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('f '):
            ps = [p.split('/') for p in line.split()[1:]]
            F.append([int(p[0]) - 1 for p in ps]); FT.append([int(p[1]) - 1 if len(p) > 1 and p[1] else int(p[0]) - 1 for p in ps]); G.append('')
    return np.array(V, float), np.array(VT, float), F, FT, G


# ---------------- surface detail ----------------
def skin_detail_normal(im, size=1024, seed=3):
    """A fine-detail normal map for skin: the texture's own small light/dark variation as relief, plus
    pores. MakeHuman skins come without one; this is what makes skin catch the light like skin."""
    from PIL import ImageFilter
    relief = im.info.get('anat_relief')     # [main chat hook] anatomy.py's painted relief (veins up, creases in)
    g = im.convert('L').resize((size, size), Image.LANCZOS)
    L = np.asarray(g, float) / 255
    hp = L - np.asarray(g.filter(ImageFilter.GaussianBlur(5)), float) / 255
    rng = np.random.default_rng(seed)
    pores = np.zeros((size, size)); n = size * size // 60
    pores[rng.integers(0, size, n), rng.integers(0, size, n)] = -1
    pores = np.asarray(Image.fromarray(((pores + 1) * 127.5).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.9)), float) / 127.5 - 1
    h = hp * 2.2 + pores * 0.35
    if relief is not None and relief.shape[0] == size: h = h + relief * 0.25
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    N = np.stack([-dx * 3.0, dy * 3.0, np.ones_like(h)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)
    return Image.fromarray(((N * 0.5 + 0.5) * 255).astype(np.uint8))


SKIN_SHEEN = {'KHR_materials_sheen': {'sheenColorFactor': [0.16, 0.06, 0.05], 'sheenRoughnessFactor': 0.45}}


def normal_png(folder):
    n = [f for f in os.listdir(folder) if f.endswith('_normal.png')]
    return os.path.join(folder, n[0]) if n else None


# ---------------- skeleton helpers ----------------
def _chain(n, parent):
    out = []
    while n in parent: n = parent[n]; out.append(n)
    return out
def rot_between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = float(a @ b)
    if c < -0.9999:
        ax = np.cross(a, [1, 0, 0]); ax = ax if np.linalg.norm(ax) > 1e-6 else np.cross(a, [0, 1, 0]); ax /= np.linalg.norm(ax)
        return 2 * np.outer(ax, ax) - np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx / (1 + c)


def mat_to_quat(m):
    """Rotation matrix -> glTF quaternion (x, y, z, w)."""
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2; w = s / 4; x = (m[2, 1] - m[1, 2]) / s; y = (m[0, 2] - m[2, 0]) / s; z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2; w = (m[2, 1] - m[1, 2]) / s; x = s / 4; y = (m[0, 1] + m[1, 0]) / s; z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2; w = (m[0, 2] - m[2, 0]) / s; x = (m[0, 1] + m[1, 0]) / s; y = s / 4; z = (m[1, 2] + m[2, 1]) / s
    else:
        s = math.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2; w = (m[1, 0] - m[0, 1]) / s; x = (m[0, 2] + m[2, 0]) / s; y = (m[1, 2] + m[2, 1]) / s; z = s / 4
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)


def make(skel_path, mh, with_clothes=True):
    """The shaped MakeHuman body, our skeleton fitted to it, and its parts (positions in model space)."""
    macro = {'gender': mh.get('gender', 1.0 if R.get('body', 'male') == 'male' else 0.0), 'age': mh.get('age', 0.5), 'muscle': mh.get('muscle', 0.6),
             'weight': mh.get('weight', 0.5), 'proportions': mh.get('proportions', 0.6), 'height': mh.get('height', 0.5),
             'cupsize': mh.get('cupsize', 0.5), 'firmness': mh.get('firmness', 0.5),
             'race': mh.get('race', {'asian': 0.34, 'caucasian': 0.33, 'african': 0.33})}
    V0, VT, F, FT, G = read_base()
    V = shaped(V0, macro)
    # per-character face shaping on top of the macro body: "face": {"head/head-square": 0.5, ...}
    for name, w in (mh.get('face') or {}).items():
        t = read_target(name)
        if t is None: raise SystemExit(f'no MakeHuman target {name}')
        V[t[0]] += w * t[1]
    J = joint_centres(V, F, G)
    rig = json.load(open(os.path.join(MPFB, 'rigs', 'standard', 'rig.game_engine.json')))
    wts = json.load(open(os.path.join(MPFB, 'rigs', 'standard', 'weights.game_engine.json')))['weights']

    def end(b, which):
        e = rig[b][which]
        if e.get('strategy') == 'CUBE': return J[e['cube_name']]
        if e.get('strategy') == 'MEAN': return V[e['vertex_indices']].mean(0)
        if e.get('strategy') == 'VERTEX': return V[e['vertex_index']]
        return J.get(e.get('cube_name', ''), np.zeros(3))

    # ---- our skeleton, moved to fit this body (joints on MakeHuman's joints, its A-pose) ----
    g = GLB(skel_path); j = g.json; nodes = j['nodes']
    skin = j['skins'][0]; joints = skin['joints']
    names = [nodes[n]['name'] for n in joints]; idx = {n: k for k, n in enumerate(names)}
    Wm, parent = world_mats(g)
    ground = J['joint-ground']
    to_m = lambda p: (np.asarray(p) - ground) * 0.1           # MakeHuman decimetres -> metres, feet at 0
    cur = {names[k]: Wm[n] for k, n in enumerate(joints)}      # current bind (world) matrices
    sc = float(np.linalg.norm(cur['pelvis'][:3, 0]))          # the armature's own scale (kept)
    TAIL = {'hand': 'middle_01', 'pelvis': 'spine_01', 'spine_03': 'neck_01', 'clavicle': 'upperarm'}
    def tail_of(n):
        side = n[-2:] if n[-2:] in ('_l', '_r') else ''
        base = n[:-2] if side else n
        if base in TAIL: return TAIL[base] + side
        kids = [names[joints.index(c)] for c in nodes[joints[idx[n]]].get('children', []) if c in joints]
        kids = [c for c in kids if 'leaf' not in c] or kids
        return kids[0] if kids else None
    rev = {NAME_MAP.get(b, b): b for b in rig}
    new = {}
    order = sorted(range(len(joints)), key=lambda k: len(_chain(joints[k], parent)))
    for k in order:
        n = names[k]; Wc = cur[n]; Rc = Wc[:3, :3] / sc
        pn = parent.get(joints[k]); pname = names[joints.index(pn)] if pn in joints else None
        if pname is None:                       # root: stays at the ground
            Rn = Rc; pos = Wc[:3, 3]
        else:
            Wp_c, Wp_n = cur[pname], new[pname]
            Rp_c, Rp_n = Wp_c[:3, :3] / sc, Wp_n[:3, :3] / sc
            Rn = Rp_n @ Rp_c.T @ Rc              # carried along with the parent
            pos = Wp_n[:3, 3] + Rp_n @ Rp_c.T @ (Wc[:3, 3] - Wp_c[:3, 3])
            b = rev.get(n)
            if b is not None and b != 'Root':
                pos = to_m(end(b, 'head'))
                t = tail_of(n)
                if t is not None and np.linalg.norm(end(b, 'tail') - end(b, 'head')) > 1e-6:
                    axis_now = Rn @ Rc.T @ (cur[t][:3, 3] - Wc[:3, 3])
                    Rn = rot_between(axis_now, end(b, 'tail') - end(b, 'head')) @ Rn
        M4 = np.eye(4); M4[:3, :3] = Rn * sc; M4[:3, 3] = pos
        new[n] = M4
    # node rest transforms (local = parent^-1 * world) and inverse bind matrices
    for k, n in enumerate(names):
        nd = nodes[joints[k]]; pn = parent.get(joints[k])
        Wp = new[names[joints.index(pn)]] if pn in joints else Wm[pn] if pn is not None else np.eye(4)
        L = np.linalg.inv(Wp) @ new[n]
        s3 = np.linalg.norm(L[:3, :3], axis=0)
        nd['translation'] = L[:3, 3].tolist(); nd['rotation'] = mat_to_quat(L[:3, :3] / s3).tolist(); nd['scale'] = s3.tolist()
    ibm = np.array([np.linalg.inv(new[n]).T for n in names])
    hip_scale = float(new['pelvis'][1, 3] / cur['pelvis'][1, 3])
    print(f'  hips x{hip_scale:.3f} of the animation skeleton')

    nV = len(V)
    WV = np.zeros((nV, len(names)))
    for b, lst in wts.items():
        ours = NAME_MAP.get(b, b)
        if ours not in idx or not lst or b == 'Root': continue
        arr = np.array(lst); WV[arr[:, 0].astype(int), idx[ours]] += arr[:, 1]
    def repose(P, W): return to_m(P)

    parts = []
    hair = mh.get('hair', 'short02')
    clothes = (mh.get('clothes') or [c for c in (mh.get('top'), mh.get('shoes')) if c and c != 'none']) if with_clothes else []
    extra = []
    if hair and hair != 'none': extra.append(('fire_hair', os.path.join(SYS, 'hair', hair, hair + '.mhclo')))
    for c in clothes: extra.append(('mh_outfit', os.path.join(SYS, 'clothes', c, c + '.mhclo')))
    hidden = set(); under_clothes = set()
    for _, path in extra:
        hidden |= read_proxy(path)[0].get('delete', set())
    # Fogline zombies: keep the skin under the clothes only where the uniform is torn (trench.tear_value
    # is the same noise that cuts the holes), so the body shows through the holes and nowhere else
    ts = trench.settings(R)
    if ts['kind'] == 'zombie' and ts['tears'] > 0 and hidden:
        under_clothes = set(hidden)
        hv = np.array(sorted(hidden))
        val = trench.noise3(to_m(V[hv]), 9.0, int(ts['seed']) + 47)
        thr = 1 - ts['tears'] * 0.55
        hidden -= set(hv[val >= thr - 0.12].tolist())   # a margin, so no hole can be seen through
    # body (with UV seams split), minus the skin hidden under clothes
    body_f = [i for i, gg in enumerate(G) if gg == 'body' and not any(v in hidden for v in F[i])]
    key = {}; Pv, UVv, Tris = [], [], []
    for fi in body_f:
        corners = []
        for vi, ti in zip(F[fi], FT[fi]):
            k2 = (vi, ti)
            if k2 not in key: key[k2] = len(Pv); Pv.append(vi); UVv.append(VT[ti])
            corners.append(key[k2])
        for c in range(1, len(corners) - 1): Tris.append([corners[0], corners[c], corners[c + 1]])
    Pv = np.array(Pv)
    parts.append({'name': 'mh_skin', 'P': repose(V[Pv], WV[Pv]), 'W': WV[Pv], 'UV': np.array(UVv), 'T': np.array(Tris),
                  'under': np.array([float(v in under_clothes) for v in Pv])})
    # proxies
    pr = [('fire_eyes', os.path.join(SYS, 'eyes', 'low-poly', 'low-poly.mhclo')),
          ('fire_brows', os.path.join(SYS, 'eyebrows', mh.get('eyebrows', 'eyebrow001'), mh.get('eyebrows', 'eyebrow001') + '.mhclo')),
          ('fire_lashes', os.path.join(SYS, 'eyelashes', 'eyelashes01', 'eyelashes01.mhclo'))] + extra
    for nm, path in pr:
        P, ids, ws, pVT, pF, pFT, meta = fit_proxy(path, V)
        W = (WV[ids] * ws[:, :, None]).sum(1)
        key = {}; Pv2, UV2, Tr2 = [], [], []
        for f, ft in zip(pF, pFT):
            cs = []
            for vi, ti in zip(f, ft):
                k2 = (vi, ti)
                if k2 not in key: key[k2] = len(Pv2); Pv2.append(vi); UV2.append(pVT[ti] if len(pVT) else [0, 0])
                cs.append(key[k2])
            for c in range(1, len(cs) - 1): Tr2.append([cs[0], cs[c], cs[c + 1]])
        Pv2 = np.array(Pv2)
        parts.append({'name': nm, 'P': repose(P[Pv2], W[Pv2]), 'W': W[Pv2], 'UV': np.array(UV2), 'T': np.array(Tr2), 'dir': os.path.dirname(path), 'mat': meta.get('material')})
        if nm == 'mh_outfit' and ts['kind'] == 'soldier' and ts.get('collar', 'closed') == 'closed':
            close_collar(parts[-1], to_m(J['joint-neck']), parts[0])
    j.setdefault('asset', {}).setdefault('extras', {}).update({'forge_rig': 'makehuman', 'hipScale': hip_scale, 'height': float(parts[0]['P'][:, 1].max())})

    return {'g': g, 'j': j, 'skin': skin, 'ibm': ibm, 'parts': parts, 'macro': macro, 'names': names, 'idx': idx,
            'bind_mh': new, 'bind_std': cur, 'hip_scale': hip_scale}


def log(msg):
    if os.environ.get('FORGE_LOG'): open(os.environ['FORGE_LOG'], 'a').write(msg + '\n')


def close_collar(part, neck, skin=None):
    """WW1 tunics button up to the neck: pull the two edges of an open V-neck together (no new triangles,
    the body skin under it stays deleted, so an open V showed a hole)."""
    P, T = part['P'], part['T']
    q = np.round(P / 1e-5).astype(np.int64)
    _, uid = np.unique(q, axis=0, return_inverse=True)
    uid = uid.reshape(-1)
    e = np.sort(np.concatenate([uid[T[:, [0, 1]]], uid[T[:, [1, 2]]], uid[T[:, [2, 0]]]]), 1)
    ue, cnt = np.unique(e, axis=0, return_counts=True)
    edge = np.zeros(uid.max() + 1, bool); edge[ue[cnt == 1].ravel()] = True
    bnd = edge[uid]
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    front = z > neck[2] - 0.01
    lo, hi = neck[1] - 0.3, neck[1] + 0.02
    zone = front & (y > lo) & (y < hi) & (np.abs(x) < 0.14)
    moved = 0
    x = x.copy()   # measure both sides on the original shape (the first side's points cross the middle)
    for side in (1, -1):
        sel = bnd & zone & (np.sign(x) == side) & (np.abs(x) < 0.09)
        if sel.sum() < 3: continue
        by, bx = y[sel], np.abs(x[sel])
        o = np.argsort(by); by, bx = by[o], bx[o]
        # the V edge's distance from the middle at each height (lowest |x| among edge points near that height)
        grid = np.linspace(by.min(), by.max(), 24)
        gx = np.array([bx[np.abs(by - g) < 0.015].min() if np.any(np.abs(by - g) < 0.015) else np.nan for g in grid])
        ok = ~np.isnan(gx)
        if ok.sum() < 2 or grid[ok][-1] - grid[ok][0] < 0.08: continue   # a round neck, not a V
        log(f'  collar side {side:+d}: V edge |x| {gx[ok].min():.3f}..{gx[ok].max():.3f} m over y {grid[ok][0]:.2f}..{grid[ok][-1]:.2f} (neck {neck[1]:.2f})')
        w = 0.08
        v = zone & (np.sign(x) == side)
        b = np.interp(y[v], grid[ok], gx[ok])
        ax = np.abs(x[v])
        # the edges cross the middle by 6 mm, so the two fronts overlap like a buttoned placket
        shift = (b + 0.006) * np.clip(1 - (ax - b) / w, 0, 1) * (ax >= b - 0.01)
        P[np.where(v)[0], 0] = side * (ax - shift)
        moved += int((shift > 0.001).sum())
    log(f'  collar closed: {moved} tunic points moved')
    # the collar stood 2-3 cm off the front of the neck, so you could look down inside it: pull the front
    # of the collar in to sit on the neck (just outside the skin), easing off over 5 cm below its edge
    rim = np.where(bnd & front & (y > neck[1] - 0.09) & (y < neck[1] + 0.03) & (np.abs(x) < 0.1))[0]
    if skin is not None and len(rim):
        S = skin['P']
        sk = S[(S[:, 1] > neck[1] - 0.03) & (S[:, 1] < neck[1] + 0.01) & (S[:, 2] > neck[2])]
        if len(sk):
            r_neck = float(np.percentile(np.hypot(sk[:, 0], sk[:, 2] - neck[2]), 75)) + 0.006
            cand = np.where(front & (y > neck[1] - 0.14) & (y < neck[1] + 0.03) & (np.abs(x) < 0.12))[0]
            d = np.min(np.linalg.norm(P[cand][:, None, :] - P[rim][None, :, :], axis=2), 1)
            w = np.clip(1 - d / 0.05, 0, 1)
            dx, dz = P[cand, 0], P[cand, 2] - neck[2]
            r = np.hypot(dx, dz)
            k = np.where(r > r_neck, (r - (r - r_neck) * w) / np.maximum(r, 1e-6), 1)
            P[cand, 0] = dx * k; P[cand, 2] = neck[2] + dz * k
            log(f'  collar hugs the neck: r {r_neck:.3f} m, {int((w > 0).sum())} points eased in')
            # and stands high enough to hide the skin's ragged cut edge (the skin under clothes is deleted
            # triangle by triangle, so its edge zig-zags): lift the rim to just above that edge, by angle
            def edges(Q, Tq):
                q = np.round(Q / 1e-5).astype(np.int64); _, u = np.unique(q, axis=0, return_inverse=True); u = u.reshape(-1)
                e = np.sort(np.concatenate([u[Tq[:, [0, 1]]], u[Tq[:, [1, 2]]], u[Tq[:, [2, 0]]]]), 1)
                ue, c = np.unique(e, axis=0, return_counts=True); m = np.zeros(u.max() + 1, bool); m[ue[c == 1].ravel()] = True
                return m[u]
            se = S[edges(S, skin['T']) & (S[:, 1] > neck[1] - 0.14) & (S[:, 1] < neck[1] + 0.04) & (S[:, 2] > neck[2] - 0.02)]
            if len(se):
                ang_s = np.arctan2(se[:, 0], se[:, 2] - neck[2])
                ang_r = np.arctan2(P[rim, 0], P[rim, 2] - neck[2])
                top = np.array([se[np.abs(ang_s - a) < 0.3, 1].max() if np.any(np.abs(ang_s - a) < 0.3) else -9 for a in ang_r])
                lift_r = np.clip(top + 0.008 - P[rim, 1], 0, 0.05)
                if lift_r.max() > 0:
                    near = np.argmin(np.linalg.norm(P[cand][:, None, :] - P[rim][None, :, :], axis=2), 1)
                    P[cand, 1] += lift_r[near] * w
                    log(f'  collar raised over the skin edge: up to {lift_r.max() * 100:.1f} cm')


def build(skel_path, out):
    mh = R.get('makehuman', {})
    M = make(skel_path, mh)
    j, skin, ibm, parts, macro = M['j'], M['skin'], M['ibm'], M['parts'], M['macro']
    # ---------------- write: our skeleton + these parts ----------------
    binb = bytearray()
    j['accessors'] = []; j['bufferViews'] = []; j['images'] = []; j['textures'] = []; j['materials'] = []
    j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    def add(arr, typ, comp, target=None, mm=False, normalized=False):
        arr = np.ascontiguousarray(arr)
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(arr.tobytes())
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes}
        if target: v['target'] = target
        j['bufferViews'].append(v)
        a = {'bufferView': len(j['bufferViews']) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        if normalized: a['normalized'] = True
        j['accessors'].append(a); return len(j['accessors']) - 1
    def tex(im, png=False, size=1024):
        im = im.copy(); im.thumbnail((size, size), Image.LANCZOS)
        b = io.BytesIO()
        if png: im.save(b, 'PNG', optimize=True); mime = 'image/png'
        else: im.convert('RGB').save(b, 'JPEG', quality=88, optimize=True); mime = 'image/jpeg'
        data = b.getvalue()
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(data); j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data)})
        j['images'].append({'bufferView': len(j['bufferViews']) - 1, 'mimeType': mime})
        j['textures'].append({'source': len(j['images']) - 1, 'sampler': 0}); return len(j['textures']) - 1
    skin['inverseBindMatrices'] = add(ibm.astype(np.float32).reshape(-1, 16), 'MAT4', 5126)  # new bind
    skin_name = mh.get('skin') or ('young_caucasian_male' if macro['gender'] >= 0.5 else 'young_caucasian_female')
    sd = os.path.join(SYS, 'skins', skin_name)
    diffuse = [f for f in os.listdir(sd) if f.endswith('.png') and 'diffuse' in f.lower()] or [f for f in os.listdir(sd) if f.endswith('.png')]
    eye_png = os.path.join(SYS, 'eyes', 'materials', mh.get('eye_color', 'brown') + '_eye.png')
    prims = []
    H = float(parts[0]['P'][:, 1].max())
    eye_p = next((p['P'] for p in parts if p['name'] == 'fire_eyes'), None)
    eye_centres = [eye_p[eye_p[:, 0] > 0].mean(0), eye_p[eye_p[:, 0] <= 0].mean(0)] if eye_p is not None else []
    for p in parts:
        if p['name'] == 'mh_outfit':
            dif = [f for f in os.listdir(p['dir']) if f.endswith('_diffuse.png')] or [f for f in os.listdir(p['dir']) if f.endswith('.png') and 'normal' not in f and '_ao' not in f]
            aos = [f for f in os.listdir(p['dir']) if f.endswith('_ao.png')]
            p['bones'] = M['names']
            p['image'], keep = trench.outfit(Image.open(os.path.join(p['dir'], dif[0])), p, R, H, os.path.basename(p['dir']), os.path.join(p['dir'], aos[0]) if aos else None)
            if keep is not None: p['T'] = p['T'][keep]
        Pp = p['P'].astype(np.float32); T = p['T'].astype(np.int64)
        fn = np.cross(Pp[T[:, 1]] - Pp[T[:, 0]], Pp[T[:, 2]] - Pp[T[:, 0]])
        N = np.zeros_like(Pp)
        for c in range(3): np.add.at(N, T[:, c], fn)
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
        top = np.argsort(-p['W'], axis=1)[:, :4]
        Wt = np.take_along_axis(p['W'], top, 1); Wt /= Wt.sum(1, keepdims=True) + 1e-12
        UV = p['UV'].astype(np.float32).copy(); UV[:, 1] = 1 - UV[:, 1]
        if p['name'] == 'mh_skin':
            sim = trench.skin(Image.open(os.path.join(sd, diffuse[0])), p, R, H, eye_centres)
            ss = getattr(trench, 'SKIN_SIZE', 1024)   # Blighthold paints 2048 (blight.py); WW1 stays 1024
            mat = {'name': 'mh_skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex(sim, size=ss)}, 'metallicFactor': 0, 'roughnessFactor': 0.55},
                   'normalTexture': {'index': tex(skin_detail_normal(sim, size=ss), size=ss), 'scale': 0.6}, 'extensions': dict(SKIN_SHEEN)}
            if trench.settings(R)['kind'] == 'zombie':   # dead skin: waxy, a little clammy, no warm glow
                mat['pbrMetallicRoughness']['roughnessFactor'] = 0.47
                mat['normalTexture']['scale'] = 0.85
                mat['extensions'] = {'KHR_materials_sheen': {'sheenColorFactor': [0.07, 0.08, 0.07], 'sheenRoughnessFactor': 0.5}}
        elif p['name'] == 'fire_eyes':
            mat = {'name': 'fire_eyes', 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex(trench.eyes(Image.open(eye_png), R), png=True, size=256)}, 'metallicFactor': 0, 'roughnessFactor': 0.15}}
        elif p['name'] == 'mh_outfit':
            im = p['image']
            alpha = im.mode in ('RGBA', 'LA') and np.asarray(im.convert('RGBA'))[..., 3].min() < 250
            rough = 0.62 if 'shoe' in os.path.basename(p['dir']) else 0.93   # boots: polished leather under the mud
            mat = {'name': 'mh_outfit', 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex(im, png=alpha, size=1024)}, 'metallicFactor': 0, 'roughnessFactor': rough}, 'doubleSided': True}
            nm = normal_png(p['dir'])
            if nm or p.get('kit_relief') is not None:   # folds, seams, weave (+ the painted kit's relief)
                mat['normalTexture'] = {'index': tex(trench.combine_normals(nm, p.get('kit_relief')), size=1024)}
            if alpha: mat.update({'alphaMode': 'MASK', 'alphaCutoff': 0.5})
        else:
            pngs = [f for f in os.listdir(p['dir']) if f.endswith('.png') and 'normal' not in f and '_ao' not in f]
            pngs.sort(key=lambda f: 'diffuse' not in f)
            img = Image.open(os.path.join(p['dir'], pngs[0]))
            if p['name'] == 'fire_hair': img = trench.hair(img, R)
            mat = {'name': p['name'], 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex(img, png=True, size=512)}, 'metallicFactor': 0, 'roughnessFactor': 0.6},
                   'alphaMode': 'MASK', 'alphaCutoff': 0.4, 'doubleSided': True}
            nm = normal_png(p['dir'])
            if nm and p['name'] == 'fire_hair':
                mat['normalTexture'] = {'index': tex(Image.open(nm).convert('RGB'), size=512)}            # strands
                mat['extensions'] = {'KHR_materials_sheen': {'sheenColorFactor': [0.25, 0.22, 0.2], 'sheenRoughnessFactor': 0.35}}
        j['materials'].append(mat)
        attrs = {'POSITION': add(Pp, 'VEC3', 5126, 34962, mm=True), 'NORMAL': add(N.astype(np.float32), 'VEC3', 5126, 34962),
                 'TEXCOORD_0': add(UV, 'VEC2', 5126, 34962), 'JOINTS_0': add(top.astype(np.uint8), 'VEC4', 5121, 34962),
                 'WEIGHTS_0': add(np.clip(Wt, 0, 1).astype(np.float32), 'VEC4', 5126, 34962)}
        prims.append({'attributes': attrs, 'indices': add(T.astype(np.uint16 if len(Pp) < 65535 else np.uint32).ravel(), 'SCALAR', 5123 if len(Pp) < 65535 else 5125, 34963), 'material': len(j['materials']) - 1})
        print(f"  {p['name']}: {len(Pp)} vertices, {len(T)} triangles")
    j['meshes'] = [{'name': 'body', 'primitives': prims}]
    if any('KHR_materials_sheen' in (m.get('extensions') or {}) for m in j['materials']):
        j.setdefault('extensionsUsed', [])
        if 'KHR_materials_sheen' not in j['extensionsUsed']: j['extensionsUsed'].append('KHR_materials_sheen')
    j.pop('animations', None)
    write_glb(j, binb, out)


if __name__ == '__main__':
    build(sys.argv[2], sys.argv[3])
