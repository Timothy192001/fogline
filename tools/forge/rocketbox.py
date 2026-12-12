# Microsoft Rocketbox avatar (MIT) -> a Fogline character on our UAL skeleton.
#
#   python3 tools/forge/rocketbox.py <template_plain.glb> <rocketbox.glb> <textures_dir> <style> <out_dir> <id>
#
# <rocketbox.glb>: the avatar's FBX converted with FBX2glTF (npm fbx2gltf), textures not embedded.
# <template_plain.glb>: one of our forge characters with meshopt removed (tools/forge/plain.mjs), used for
#   its skeleton (joint names, rest rotations, hierarchy) so the shared animations.glb clips play on it.
# <style>: 'ww1' (soldier: uniform re-dyed to khaki wool, helmet and knife dropped, the game's helmet goes on)
#          'dead' (civilian as a zombie: grey dead skin, dirt and dried blood on the clothes)
#          'plain' (a living person as they come: survivors; Realism stage 14)
# Writes <id>.pre.glb / <id>.lodtex.glb / <id>.fartex.glb (1024 / 256 / 128 px textures) into <out_dir>;
# rocketbox.sh packs them (pack.mjs lod + compress) and writes the json.
#
# Fitting is the forge's mh_body.py method: every joint of our skeleton is moved onto the matching
# Rocketbox (3ds Max Biped) joint and turned the least amount that points it at its child, so clips made
# for our skeleton keep their meaning. The Rocketbox mesh is not moved at all; its skin weights are
# summed onto our joints (face bones -> Head, 2-joint fingers -> 3-joint fingers).
import sys, os, io, json, math, struct, numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gltf import GLB, world_mats

# (copied from mh_body.py / arms.py: importing those needs the full Character Forge assets)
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




def write_glb(j, binb, out):
    j['buffers'] = [{'byteLength': len(binb)}]
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    while len(binb) % 4: binb.append(0)
    open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(binb)) + struct.pack('<II', len(js), 0x4E4F534A) + js
                          + struct.pack('<II', len(binb), 0x004E4942) + bytes(binb))
    print('  wrote', out, (28 + len(js) + len(binb)) // 1024, 'KB')


SIDES = (('l', 'L'), ('r', 'R'))
def bip_map():
    m = {'pelvis': 'Bip01 Pelvis', 'spine_01': 'Bip01 Spine', 'spine_02': 'Bip01 Spine1', 'spine_03': 'Bip01 Spine2',
         'neck_01': 'Bip01 Neck', 'Head': 'Bip01 Head'}
    for s, S in SIDES:
        for a, b in (('clavicle', 'Clavicle'), ('upperarm', 'UpperArm'), ('lowerarm', 'Forearm'), ('hand', 'Hand'),
                     ('thigh', 'Thigh'), ('calf', 'Calf'), ('foot', 'Foot'), ('ball', 'Toe0')):
            m[f'{a}_{s}'] = f'Bip01 {S} {b}'
        for f, k in (('thumb', 0), ('index', 1), ('middle', 2), ('ring', 3), ('pinky', 4)):
            m[f'{f}_01_{s}'] = f'Bip01 {S} Finger{k}'; m[f'{f}_02_{s}'] = f'Bip01 {S} Finger{k}1'
            m[f'{f}_03_{s}'] = f'Bip01 {S} Finger{k}2'
    return m

def weight_target(rb_name, inv):
    if rb_name in inv: return inv[rb_name]
    if rb_name in ('Bip01', 'Bip01 Footsteps'): return 'root'
    return 'Head'  # face bones (jaw, lips, brows, eyes...)

def main(tpl_path, rb_path, tex_dir, style, out_dir, cid):
    BIP = bip_map(); INV = {v: k for k, v in BIP.items()}
    # ---- the Rocketbox avatar ----
    rb = GLB(rb_path); rj = rb.json
    RW, _ = world_mats(rb)
    mnode = next(i for i, n in enumerate(rj['nodes']) if 'mesh' in n and 'skin' in n)
    M = RW[mnode]                                       # mesh space (Z up) -> world (Y up), metres
    rsk = rj['skins'][0]; rjoints = [rj['nodes'][n]['name'] for n in rsk['joints']]
    ribm = rb.acc(rsk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    P = {nm: (M @ np.linalg.inv(ribm[k]))[:3, 3] for k, nm in enumerate(rjoints)}   # bind joint positions

    # ---- our skeleton (template) ----
    g = GLB(tpl_path); j = g.json; nodes = j['nodes']
    skin = j['skins'][0]; joints = skin['joints']
    names = [nodes[n]['name'] for n in joints]; idx = {n: k for k, n in enumerate(names)}
    Wm, parent = world_mats(g)
    cur = {names[k]: Wm[n] for k, n in enumerate(joints)}
    sc = float(np.linalg.norm(cur['pelvis'][:3, 0]))
    want = {u: P[b] for u, b in BIP.items() if b in P}
    for s, S in SIDES:                                 # finger tips: one more segment past the last joint
        for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
            a, b = want.get(f'{f}_02_{s}'), want.get(f'{f}_03_{s}')
            if a is not None and b is not None: want[f'{f}_04_leaf_{s}'] = b + (b - a) * 0.85
    want['root'] = np.array([want['pelvis'][0], 0.0, want['pelvis'][2]])
    TAIL = {'hand': 'middle_01', 'pelvis': 'spine_01', 'spine_03': 'neck_01', 'clavicle': 'upperarm'}
    def tail_of(n):
        side = n[-2:] if n[-2:] in ('_l', '_r') else ''
        base = n[:-2] if side else n
        if base in TAIL: return TAIL[base] + side
        kids = [names[joints.index(c)] for c in nodes[joints[idx[n]]].get('children', []) if c in joints]
        kids = [c for c in kids if 'leaf' not in c] or kids
        return kids[0] if kids else None
    new = {}
    for k in sorted(range(len(joints)), key=lambda k: len(_chain(joints[k], parent))):
        n = names[k]; Wc = cur[n]; Rc = Wc[:3, :3] / sc
        pn = parent.get(joints[k]); pname = names[joints.index(pn)] if pn in joints else None
        if pname is None:
            Rn = Rc; pos = want['root']
        else:
            Rp_c, Rp_n = cur[pname][:3, :3] / sc, new[pname][:3, :3] / sc
            Rn = Rp_n @ Rp_c.T @ Rc
            pos = new[pname][:3, 3] + Rp_n @ Rp_c.T @ (Wc[:3, 3] - cur[pname][:3, 3])
            if n in want:
                pos = want[n]
                t = tail_of(n)
                if t is not None and t in want and n != 'Head':
                    axis_now = Rn @ Rc.T @ (cur[t][:3, 3] - Wc[:3, 3])
                    Rn = rot_between(axis_now, want[t] - want[n]) @ Rn
        M4 = np.eye(4); M4[:3, :3] = Rn * sc; M4[:3, 3] = pos
        new[n] = M4
    for k, n in enumerate(names):
        nd = nodes[joints[k]]; pn = parent.get(joints[k])
        Wp = new[names[joints.index(pn)]] if pn in joints else Wm[pn] if pn is not None else np.eye(4)
        L = np.linalg.inv(Wp) @ new[n]
        s3 = np.linalg.norm(L[:3, :3], axis=0)
        nd['translation'] = L[:3, 3].tolist(); nd['rotation'] = mat_to_quat(L[:3, :3] / s3).tolist(); nd['scale'] = s3.tolist()
    ibm = np.array([np.linalg.inv(new[n]).T for n in names]).astype(np.float32)
    hip_scale = float(new['pelvis'][1, 3] / (cur['pelvis'][1, 3] / float(j['asset']['extras']['hipScale'])))

    # ---- the mesh: Rocketbox parts, weights moved onto our joints ----
    jmap = np.array([idx[weight_target(nm, INV)] for nm in rjoints])
    R3 = M[:3, :3]
    parts = []
    for p in rj['meshes'][rj['nodes'][mnode]['mesh']]['primitives']:
        mname = rj['materials'][p['material']]['name']
        role = role_of(mname, style)
        if role is None: continue
        a = p['attributes']
        V = rb.acc(a['POSITION']).astype(np.float64) @ R3.T + M[:3, 3]
        N = rb.acc(a['NORMAL']).astype(np.float64) @ R3.T
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        UV = rb.acc(a['TEXCOORD_0']).astype(np.float32)
        J = rb.acc(a['JOINTS_0']).astype(int); Wt = rb.acc(a['WEIGHTS_0']).astype(np.float64)
        J2, W2 = remap_weights(jmap[J], Wt, len(names))
        T = rb.acc(p['indices']).astype(np.uint32).ravel()
        parts.append(dict(role=role, src=mname, V=V.astype(np.float32), N=N.astype(np.float32), UV=UV, J=J2, W=W2, T=T))
        print(f'  part {mname:<28} -> {role:<10} {len(V):6d} verts {len(T) // 3:6d} tris')
    top = max(float(pp['V'][:, 1].max()) for pp in parts if pp['role'] == 'skin')
    print('  height %.3f  hipScale %.4f  triangles %d' % (top, hip_scale, sum(len(pp['T']) for pp in parts) // 3))

    for tag, size in (('pre', 1024), ('lodtex', 256), ('fartex', 128)):
        write(j, g, ibm, parts, tex_dir, style, size, os.path.join(out_dir, f'{cid}.{tag}.glb'), hip_scale, top)
    json.dump({'hipScale': hip_scale, 'height': top}, open(os.path.join(out_dir, cid + '.fit.json'), 'w'))

def role_of(mname, style):
    n = mname.lower()
    if 'helmet' in n or 'knife' in n: return None      # the game's own helmet goes on; no knife
    if 'head' in n: return 'skin'
    if 'opacity' in n: return 'lashes'
    if 'equipment' in n: return 'kit'
    return 'outfit'

def remap_weights(J, W, nj):
    n = len(J); acc = np.zeros((n, nj))
    np.add.at(acc, (np.repeat(np.arange(n), J.shape[1]), J.ravel()), W.ravel())
    top = np.argsort(-acc, axis=1)[:, :4]
    w = np.take_along_axis(acc, top, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    w[w < 1e-4] = 0; w /= w.sum(1, keepdims=True)
    return top.astype(np.uint16), w.astype(np.float32)

# ---------------- textures ----------------
def load_tex(tex_dir, src, kind):
    stem = src  # e.g. sm002_body -> sm002_body_color(_acu).tga
    for cand in (f'{stem}_{kind}_acu.tga', f'{stem}_{kind}.tga'):
        f = os.path.join(tex_dir, cand)
        if os.path.exists(f): return Image.open(f)
    return None

def noise(size, scale, seed):
    r = np.random.default_rng(seed)
    small = r.random((max(2, size // scale), max(2, size // scale))).astype(np.float32)
    return np.asarray(Image.fromarray((small * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC), np.float32) / 255

def lum(a): return a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11

def restyle(im, role, style, size, seed, acu=False):
    a = np.asarray(im.convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255
    L = lum(a)[..., None]
    if style == 'ww1' and role in ('outfit', 'kit'):
        # modern camouflage -> plain khaki wool / webbing: keep the light and shade, lose the pattern
        # (a wide blur wipes out the digital pattern; seams, collars and baked shading survive softly)
        L = np.asarray(Image.fromarray((L[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(size / 45)), np.float32)[..., None] / 255
        base = np.array([0.40, 0.34, 0.22]) if role == 'outfit' else np.array([0.46, 0.41, 0.29])
        k = np.clip(L / max(float(L.mean()), 1e-3), 0.55, 1.3) ** 0.8
        a = base * k * (0.92 + 0.16 * noise(size, 24, seed)[..., None])
        mud = noise(size, 48, seed + 1)[..., None]
        a = a * (1 - 0.25 * np.clip((mud - 0.55) * 3, 0, 1)) + np.array([0.18, 0.14, 0.09]) * 0.25 * np.clip((mud - 0.55) * 3, 0, 1)
    elif style == 'ww1' and role == 'skin' and acu:
        # the patrol cap baked into the head (it shows as a band under the game's helmet): grey camo -> khaki
        sat = a.max(-1) - a.min(-1)
        cap = (np.clip((0.12 - sat) * 25, 0, 1) * np.clip((L[..., 0] - 0.12) * 10, 0, 1) * np.clip((0.72 - L[..., 0]) * 10, 0, 1))[..., None]
        cap = np.asarray(Image.fromarray((cap[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.5)), np.float32)[..., None] / 255
        a = a * (1 - cap) + np.array([0.40, 0.34, 0.22]) * (0.75 + 0.3 * L / max(float(L.mean()), 1e-3)) * cap
    elif style == 'dead' and role == 'skin':
        # waxy grey-green dead skin, darker blotches; hair/eyes (darker, less red) keep more of their own colour
        red = np.clip((a[..., 0] - a[..., 2]) * 4, 0, 1)[..., None]      # skin is the reddish part
        dead = L * np.array([0.92, 0.98, 0.86]) * 1.05
        blot = noise(size, 40, seed)[..., None]
        dead = dead * (1 - 0.3 * np.clip((blot - 0.5) * 3, 0, 1)) + np.array([0.25, 0.22, 0.25]) * 0.3 * np.clip((blot - 0.5) * 3, 0, 1)
        a = a * (1 - red * 0.85) + dead * red * 0.85
    elif style == 'dead' and role in ('outfit', 'kit'):
        dirt = noise(size, 30, seed)[..., None]; blood = noise(size, 64, seed + 7)[..., None]
        # modern colours (blue shirt, denim) -> faded period cloth: mostly grey-brown, a hint of the old hue
        a = a * 0.25 + L * np.array([1.0, 0.92, 0.78]) * 0.75
        a = a * 0.72 + np.array([0.2, 0.17, 0.12]) * 0.28
        dk = np.clip((dirt - 0.5) * 2.5, 0, 1) * 0.55
        a = a * (1 - dk) + np.array([0.16, 0.13, 0.09]) * dk
        bk = np.clip((blood - 0.72) * 6, 0, 1) * 0.8
        a = a * (1 - bk) + np.array([0.22, 0.04, 0.03]) * bk
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))

def jpeg(im, q=86):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True); return b.getvalue()

def png(im):
    b = io.BytesIO(); im.save(b, 'PNG', optimize=True); return b.getvalue()

MAT = {'skin': ('mh_skin', 0.55, 0.6), 'outfit': ('mh_outfit', 0.92, 1.0), 'kit': ('mh_outfit', 0.8, 1.0), 'lashes': ('rb_lashes', 0.6, None)}

def write(tj, g, ibm, parts, tex_dir, style, size, out, hip_scale, height):
    j = json.loads(json.dumps(tj))
    binb = bytearray(); acc = []; views = []
    def add(arr, typ, comp, target=None, mm=False, norm=False):
        arr = np.ascontiguousarray(arr)
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(arr.tobytes())
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes}
        if target: v['target'] = target
        views.append(v)
        a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ}
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        if norm: a['normalized'] = True
        acc.append(a); return len(acc) - 1
    def add_img(data, mime):
        while len(binb) % 4: binb.append(0)
        off = len(binb); binb.extend(data); views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data)})
        j['images'].append({'bufferView': len(views) - 1, 'mimeType': mime}); j['textures'].append({'sampler': 0, 'source': len(j['images']) - 1})
        return len(j['textures']) - 1
    j['images'] = []; j['textures'] = []; j['materials'] = []; j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]
    j.pop('extensionsRequired', None); j['extensionsUsed'] = ['KHR_materials_sheen']
    prims = []; mats = {}
    for i, p in enumerate(parts):
        key = p['src']
        if key not in mats:
            name, rough, nscale = MAT[p['role']]
            col = load_tex(tex_dir, p['src'], 'color')
            m = {'name': name, 'pbrMetallicRoughness': {'roughnessFactor': rough, 'metallicFactor': 0}}
            if p['role'] == 'lashes':
                rgba = col.convert('RGBA').resize((min(size, 512),) * 2, Image.LANCZOS)
                m['pbrMetallicRoughness']['baseColorTexture'] = {'index': add_img(png(rgba), 'image/png')}
                m.update(alphaMode='MASK', alphaCutoff=0.4, doubleSided=True)
            else:
                m['pbrMetallicRoughness']['baseColorTexture'] = {'index': add_img(jpeg(restyle(col, p['role'], style, size, 11 + i, getattr(col, 'filename', '').endswith('_acu.tga'))), 'image/jpeg')}
                nm = load_tex(tex_dir, p['src'], 'normal')
                if nm is not None and size >= 256:
                    m['normalTexture'] = {'index': add_img(jpeg(nm.convert('RGB').resize((size, size), Image.LANCZOS), 90), 'image/jpeg'), 'scale': nscale}
                if p['role'] == 'outfit': m['doubleSided'] = True
                if p['role'] == 'skin': m['extensions'] = {'KHR_materials_sheen': {'sheenColorFactor': [0.16, 0.06, 0.05] if style != 'dead' else [0.08, 0.08, 0.07], 'sheenRoughnessFactor': 0.45}}
            j['materials'].append(m); mats[key] = len(j['materials']) - 1
        T = p['T'].astype(np.uint16) if len(p['V']) < 65536 else p['T']
        prims.append({'attributes': {
            'POSITION': add(p['V'], 'VEC3', 5126, 34962, mm=True), 'NORMAL': add(p['N'], 'VEC3', 5126, 34962),
            'TEXCOORD_0': add(p['UV'], 'VEC2', 5126, 34962), 'JOINTS_0': add(p['J'].astype(np.uint8), 'VEC4', 5121, 34962),
            'WEIGHTS_0': add(p['W'], 'VEC4', 5126, 34962)},
            'indices': add(T, 'SCALAR', 5123 if T.dtype == np.uint16 else 5125, 34963), 'material': mats[key]})
    j['meshes'] = [{'name': 'body', 'primitives': prims}]
    j['skins'][0]['inverseBindMatrices'] = add(ibm.reshape(-1, 16), 'MAT4', 5126)
    j['accessors'] = acc; j['bufferViews'] = views
    j['asset'] = {'version': '2.0', 'generator': 'fogline rocketbox.py', 'extras': {'forge_rig': 'makehuman', 'hipScale': hip_scale, 'height': height,
                  'source': 'Microsoft Rocketbox (MIT)'}}
    write_glb(j, binb, out)

if __name__ == '__main__':
    main(*sys.argv[1:7])
