# Fogline: the WW1 British-style kit painted onto a MakeHuman garment (no extra triangles).
#
# Everything is painted through the garment's own UV map, using where each texel sits on the body.
# Positions come from a smooth (interpolated) bake, so lines stay straight and crisp instead of
# following the triangles. Painted (all original shapes, generic period kit):
#
#   tunic:    five brass buttons, button placket, two breast pockets (box pleat, pointed flap, button),
#             tunic skirt hem over the hips, rank chevrons on both sleeves (recipe "rank" 1..3)
#   webbing:  waist belt + brass buckle, 2 x 3 upper and 2 x 2 lower ammo pouches, braces that run up
#             over the shoulders and cross on the back, haversack on the back (battle order),
#             entrenching tool carrier, water bottle on the right hip, bayonet scabbard on the left
#             ("web" cotton webbing or "leather" equipment)
#
# Besides the colour it returns a height map (metres). trench.py turns that into a normal map added
# to the garment's own folds, so straps, pouches and buttons catch the light like raised kit.
import math, numpy as np
from PIL import Image, ImageFilter


# ---------- bake per-vertex values into texture space (interpolated) ----------
def raster(T, UV, vals, size):
    """vals: (nverts, k). Returns ((size, size, k) float32, covered mask). Pixels outside the islands are
    filled from their neighbours a few pixels out, so texture filtering at seams finds sensible values."""
    k = vals.shape[1]
    out = np.zeros((size, size, k), np.float32)
    cov = np.zeros((size, size), bool)
    u = UV[:, 0] * size - 0.5
    v = (1 - UV[:, 1]) * size - 0.5          # MakeHuman UV (v up) -> image rows
    vals = vals.astype(np.float32)
    for a, b, c in T:
        xs_ = (u[a], u[b], u[c]); ys_ = (v[a], v[b], v[c])
        x0 = max(int(math.floor(min(xs_))), 0); x1 = min(int(math.ceil(max(xs_))), size - 1)
        y0 = max(int(math.floor(min(ys_))), 0); y1 = min(int(math.ceil(max(ys_))), size - 1)
        if x1 < x0 or y1 < y0: continue
        det = (ys_[1] - ys_[2]) * (xs_[0] - xs_[2]) + (xs_[2] - xs_[1]) * (ys_[0] - ys_[2])
        if abs(det) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float32), np.arange(y0, y1 + 1, dtype=np.float32))
        l1 = ((ys_[1] - ys_[2]) * (X - xs_[2]) + (xs_[2] - xs_[1]) * (Y - ys_[2])) / det
        l2 = ((ys_[2] - ys_[0]) * (X - xs_[2]) + (xs_[0] - xs_[2]) * (Y - ys_[2])) / det
        l3 = 1 - l1 - l2
        m = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
        if not m.any(): continue
        yy = Y[m].astype(int); xx = X[m].astype(int)
        out[yy, xx] = l1[m, None] * vals[a] + l2[m, None] * vals[b] + l3[m, None] * vals[c]
        cov[yy, xx] = True
    return grow(out, cov, 6), cov


def grow(img, cov, n):
    out = img.copy(); c = cov.copy()
    for _ in range(n):
        acc = np.zeros_like(out); cnt = np.zeros(c.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(out * c[..., None], (dy, dx), (0, 1)); cnt += np.roll(c, (dy, dx), (0, 1))
        new = (~c) & (cnt > 0)
        out[new] = acc[new] / cnt[new, None]; c |= new
    return out


def vertex_normals(P, T):
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    N = np.zeros_like(P)
    for i in range(3): np.add.at(N, T[:, i], fn)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def texel_size(P, T, UV, size):
    """Metres per texel (median over the garment's edges)."""
    e3 = np.linalg.norm(P[T[:, 1]] - P[T[:, 0]], axis=1)
    e2 = np.linalg.norm((UV[T[:, 1]] - UV[T[:, 0]]) * size, axis=1)
    ok = e2 > 0.5
    return float(np.median(e3[ok] / e2[ok])) if ok.any() else 0.001


# ---------- small shape helpers (all distances in metres) ----------
def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)


def box(u, y, u0, u1, y0, y1, r=0.006):
    """Signed distance to a rounded rectangle (negative inside)."""
    cu, cy = (u0 + u1) / 2, (y0 + y1) / 2
    hu, hy = (u1 - u0) / 2 - r, (y1 - y0) / 2 - r
    qx, qy = np.abs(u - cu) - hu, np.abs(y - cy) - hy
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def seg(u, y, a, b):
    """Distance to the segment a-b in the (u, y) plane."""
    ax, ay = a; bx, by = b
    dx, dy = bx - ax, by - ay
    t = np.clip(((u - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy + 1e-12), 0, 1)
    return np.hypot(u - (ax + t * dx), y - (ay + t * dy))


def fill(d, soft):
    """Coverage 0..1 from a signed distance, anti-aliased over `soft` metres."""
    return np.clip(0.5 - d / soft, 0, 1)


def hex_rgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


KIT_DEFAULT = {
    'tunic': True,
    'webbing': 'web',            # web | leather | none
    'web_colour': '',            # '' = by type
    'belt': True, 'pouches': True, 'braces': True, 'haversack': True, 'bottle': True, 'bayonet': True, 'tool': True,
    'rank': 0,                   # 0 none, 1 lance corporal, 2 corporal, 3 sergeant (chevrons)
    'kit_loss': 0.0,             # zombies: share of the kit torn off / missing (0..1)
}
WEB = '#7b7454'
LEATHER = '#4a3624'
BRASS = np.array([128, 104, 58], np.float32)


def surface(p, H, size):
    """Per-texel body coordinates of the garment: x, y, z, normal, arm / leg weights, upper-arm axes."""
    P, T, UV, W = p['P'], p['T'], p['UV'], p['W']
    names = p.get('bones') or []
    col = lambda pred: [i for i, n in enumerate(names) if pred(n)]
    arm_i = col(lambda n: any(k in n for k in ('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb')))
    leg_i = col(lambda n: any(k in n for k in ('thigh', 'calf', 'foot', 'ball')))
    arm = W[:, arm_i].sum(1) if arm_i else np.zeros(len(P))
    leg = W[:, leg_i].sum(1) if leg_i else np.zeros(len(P))
    N = vertex_normals(P, T)
    # upper-arm coordinates for chevrons: along the arm (0 shoulder .. 1 elbow), across (front-back)
    # and how much the surface faces outward-up (the outer side of the sleeve in the A pose)
    extra = np.zeros((len(P), 3), np.float32)
    for side in ('l', 'r'):
        if f'upperarm_{side}' not in names: continue
        w = W[:, names.index(f'upperarm_{side}')]
        sel = w > 0.6
        if sel.sum() < 10: continue
        Q = P[sel]; c = Q.mean(0)
        axis = np.linalg.svd(Q - c, full_matrices=False)[2][0]
        if axis[0] * c[0] < 0: axis = -axis                    # points from the shoulder out to the elbow
        t = (P - c) @ axis
        lo, hi = np.percentile(t[sel], 2), np.percentile(t[sel], 98)
        up = np.array([0, 1, 0]) - axis * axis[1]; up /= np.linalg.norm(up)   # outer side in the A pose
        m = w > 0.25
        extra[m, 0] = (t[m] - lo) / max(hi - lo, 1e-6)
        extra[m, 1] = (P[m] - c) @ np.array([0, 0, 1.0])
        extra[m, 2] = (N[m] @ up) * np.minimum(1, w[m] * 2)
    vals = np.concatenate([P, N, arm[:, None], leg[:, None], extra], 1)
    m, cov = raster(T, UV, vals, size)
    S = {k: m[..., i] for i, k in enumerate(('x', 'y', 'z', 'nx', 'ny', 'nz', 'arm', 'leg', 'at', 'aw', 'aout'))}
    S['h'] = S['y'] / H
    S['cover'] = cov
    S['ps'] = texel_size(P, T, UV, size)
    # torso centre and girth per height (2 cm bands) for wrap-around coordinates
    torso = cov & (S['arm'] < 0.3)
    yb = np.clip((S['y'] / 0.02).astype(int), 0, 200)
    zc = np.zeros(201, np.float32); R = np.full(201, 0.14, np.float32)
    for b in np.unique(yb[torso]):
        s = torso & (yb == b)
        zs = S['z'][s]; xs = S['x'][s]
        if len(zs) < 20: continue
        zc[b] = (np.percentile(zs, 99) + np.percentile(zs, 1)) / 2
        R[b] = max(0.05, np.median(np.hypot(xs, zs - zc[b])))
    # smooth over neighbouring bands
    k = np.array([1, 2, 3, 2, 1], np.float32) / 9
    zc = np.convolve(np.pad(zc, 2, mode='edge'), k, 'valid'); R = np.convolve(np.pad(R, 2, mode='edge'), k, 'valid')
    # linear between bands (a stepped centre would put stair-steps into anything drawn across it)
    fy = np.clip(S['y'] / 0.02 - 0.5, 0, 199.999); b0 = fy.astype(int); fr = fy - b0
    S['zc'] = zc[b0] * (1 - fr) + zc[b0 + 1] * fr; S['R'] = R[b0] * (1 - fr) + R[b0 + 1] * fr
    # u: arc length around the body from the front centre (+ = the model's +x side); ub: from the back centre
    S['front'] = S['z'] >= S['zc']
    S['u'] = np.arctan2(S['x'], S['z'] - S['zc']) * S['R']
    S['ub'] = np.arctan2(S['x'], -(S['z'] - S['zc'])) * S['R']
    S['torso'] = np.clip(1 - S['arm'] * 2.5, 0, 1)
    return S


def paint(col, S, H, t, seed):
    """Paint the kit over the uniform colour `col` (size, size, 3). Returns (col, height in metres)."""
    k = dict(KIT_DEFAULT); k.update({key: t[key] for key in KIT_DEFAULT if key in t})
    rng = np.random.default_rng(seed + 71)
    has = lambda name: k[name] and rng.random() >= k['kit_loss']
    size = col.shape[0]
    u, ub, y, h = S['u'], S['ub'], S['y'], S['h']
    front = S['front']; torso = S['torso'] * S['cover']
    ps = S['ps']; soft = max(0.0012, ps * 1.5)
    height = np.zeros(col.shape[:2], np.float32)
    wid = float(np.median(np.abs(S['x'][(np.abs(h - 0.6) < 0.02) & (torso > 0.5)])) if ((np.abs(h - 0.6) < 0.02) & (torso > 0.5)).any() else 0.11)
    sx = np.clip(wid / 0.11, 0.8, 1.35)                 # wider bodies: kit spaced out a little
    rnd = lambda shape_seed: value_noise((size, size), 3, seed + shape_seed)

    mats = {'cloth': np.ones(col.shape[:2], np.float32), 'web': np.zeros(col.shape[:2], np.float32),
            'leather': np.zeros(col.shape[:2], np.float32), 'brass': np.zeros(col.shape[:2], np.float32)}
    cur = ['cloth']

    def lay(alpha, colour, hgt=0.0, mat=None):
        nonlocal col, height
        a = np.clip(alpha, 0, 1)[..., None]
        for key in mats: mats[key] *= 1 - a[..., 0]
        mats[mat or cur[0]] += a[..., 0]
        c = colour if colour.ndim == 3 else np.broadcast_to(colour, col.shape)
        col = col * (1 - a) + c * a
        height = np.maximum(height, a[..., 0] * hgt) if np.ndim(hgt) == 0 else height * (1 - a[..., 0]) + hgt * a[..., 0]

    def line(d, w, dark=0.55, mask=1.0):
        """Darken along a seam right away (later layers cover it): d = distance to the line, w = half width."""
        nonlocal col
        col = col * (1 - (1 - dark) * fill(np.abs(d) - w, soft) * mask)[..., None]

    def darken(amount):
        nonlocal col
        col = col * (1 - np.clip(amount, 0, 1))[..., None]

    def stud(cu, cy, r, on, uu, colour=BRASS):
        d = np.hypot(uu - cu, y - cy) - r
        a = fill(d, soft) * on
        hl = np.clip(1 - np.hypot(uu - cu + r * 0.3, y - cy - r * 0.3) / r, 0, 1) ** 2
        lay(a, colour[None, None, :] * (0.75 + 0.6 * hl[..., None]), 0.004 + 0.003 * hl, 'brass')

    # ---------------- tunic ----------------
    if k['tunic']:
        tf = torso * front
        # skirt hem over the hips: a turned edge with a shadow under it
        hem = 0.455 * H
        legs = S['cover'] * (S['arm'] < 0.3)
        line(y - hem, 0.0012, 0.5, legs)
        darken(0.3 * ss(0.0, 0.02, hem - y) * ss(0.07, 0.0, hem - y) * legs)        # the skirt's shadow
        darken(0.08 * (y < hem) * legs)                                              # trousers a shade darker
        height += 0.0015 * ss(hem - 0.004, hem + 0.004, y) * (S['arm'] < 0.3)
        # front opening + placket
        top = 0.845 * H
        on = tf * (y > hem) * (y < top)
        line(u, 0.0007, 0.5, on); line(np.abs(u) - 0.017, 0.0006, 0.75, on)
        # breast pockets: patch with box pleat, pointed flap and a button
        for s in (-1, 1):
            cu = s * 0.078 * sx; hw = 0.055 * sx
            p0, p1 = 0.728 * H, 0.802 * H
            d = box(u, y, cu - hw, cu + hw, p0, p1, 0.006)
            pk = fill(d, soft) * tf
            line(d, 0.0008, 0.5, tf)                         # outline
            line(d + 0.0035, 0.0005, 0.7, tf)                # stitching just inside
            line(u - cu, 0.0009, 0.7, pk)                    # box pleat
            line(np.abs(u - cu) - 0.016, 0.0006, 0.75, pk)
            height += pk * 0.0025
            # flap: pointed at the centre
            fb = p1 - 0.03 - 0.01 * np.clip(1 - np.abs(u - cu) / hw, 0, 1)
            fl = fill(box(u, y, cu - hw - 0.002, cu + hw + 0.002, p1 - 0.045, p1 + 0.006, 0.004), soft) * fill(fb - y, soft) * tf
            line(y - fb, 0.0009, 0.5, tf * (np.abs(u - cu) < hw))
            darken(0.3 * tf * ss(0.008, 0.0, fb - y) * (fb - y > 0) * (np.abs(u - cu) < hw))   # shadow under the flap
            height += fl * 0.0015
            stud(cu, fb + 0.007, 0.0065, tf, u)
        # five buttons down the front
        for i, hb in enumerate((0.818, 0.775, 0.732, 0.689, 0.646)):
            stud(0.0, hb * H, 0.0075, tf, u)
        # rank chevrons on both upper sleeves (point down)
        if k['rank']:
            on = (S['at'] > 0.15) * (S['at'] < 0.95) * ss(0.05, 0.35, S['aout']) * (S['arm'] > 0.3)
            for i in range(int(k['rank'])):
                d = np.abs((S['at'] - 0.42 - i * 0.075) * 0.28 - np.abs(S['aw']) * 0.55) - 0.0045
                a = fill(d, soft) * on * (np.abs(S['aw']) < 0.045)
                lay(a, hex_rgb('#8e8560')[None, None, :] * (0.9 + 0.2 * rnd(80 + i))[..., None], 0.0015)
                line(d - 0.0045, 0.0006, 0.6, on * (np.abs(S['aw']) < 0.046))

    # ---------------- webbing ----------------
    kind = k['webbing']
    if kind != 'none':
        cur[0] = 'leather' if kind == 'leather' else 'web'
        base = hex_rgb(k['web_colour'] or (LEATHER if kind == 'leather' else WEB))
        tex = (0.9 + 0.2 * value_noise((size, size), 1.5, seed + 81)) * (0.93 + 0.14 * value_noise((size, size), 30, seed + 83))
        if kind == 'web':  # woven: faint ribs
            tex = tex * (0.95 + 0.05 * np.sin((y / 0.0016) * math.pi))
        web = base[None, None, :] * tex[..., None]
        edge_dark = lambda d, w: 1 - 0.3 * fill((w - 0.0025) - np.abs(d), 0.002)     # darker strap edges
        yb = 0.597 * H; bw = 0.026

        def strap(d, w, on, hgt=0.003):
            a = fill(d - w, soft) * on
            lay(a, web * edge_dark(d, w)[..., None], hgt)
            line(d - w, 0.0006, 0.6, on)            # a crisp edge line
            line(d - (w - 0.0035), 0.0004, 0.8, a)  # stitching along both edges

        # braces: up the front from the pouches, over the shoulders, crossing on the back
        if k['braces'] and has('braces'):
            sh = 0.836 * H
            for s in (-1, 1):
                f_d = seg(u, y, (s * 0.098 * sx, yb + bw + 0.10), (s * 0.108 * sx, sh + 0.04))
                b_d = seg(ub, y, (s * 0.108 * sx, sh + 0.04), (-s * 0.105 * sx, yb + bw))
                # front texels use the front run, back texels the back run; over the shoulder (where the
                # body's front and back meet) whichever is nearer, so the strap passes over smoothly
                dz = S['z'] - S['zc']
                d = np.minimum(np.where(dz > -0.03, f_d, 9.0), np.where(dz < 0.03, b_d, 9.0))
                strap(d, 0.02, torso)
        # belt + buckle
        if k['belt'] and has('belt'):
            dbelt = np.abs(y - yb)
            strap(dbelt, bw, torso * (S['leg'] < 0.6), 0.004)
            bk = box(u, y, -0.033, 0.033, yb - bw - 0.004, yb + bw + 0.004, 0.003)
            a = fill(bk, soft) * torso * front
            lay(a, BRASS[None, None, :] * (0.7 + 0.25 * rnd(85))[..., None], 0.006, 'brass')
            inner = fill(box(u, y, -0.022, 0.022, yb - bw + 0.006, yb + bw - 0.006, 0.002), soft) * a
            lay(inner, web * 0.85, 0.005)
            line(bk, 0.0007, 0.45, torso * front)
        # ammunition pouches: 3 above the belt and 2 below on each side of the buckle
        if k['pouches'] and has('pouches'):
            tf = torso * front
            for s in (-1, 1):
                rows = [(yb + bw - 0.004, yb + bw + 0.105, 3, 0.036, 0.175), (yb - bw - 0.075, yb - bw + 0.004, 2, 0.05, 0.17)]
                for (p0, p1, n, a0, a1) in rows:
                    a0 *= sx; a1 *= sx
                    wd = (a1 - a0) / n
                    for i in range(n):
                        if not has('pouches') and k['kit_loss'] > 0: continue
                        c0 = s * (a0 + i * wd) ; c1 = s * (a0 + (i + 1) * wd)
                        lo, hi = min(c0, c1) + 0.0015, max(c0, c1) - 0.0015
                        d = box(u, y, lo, hi, p0, p1, 0.007)
                        a = fill(d, soft) * tf
                        bulge = np.clip(-d / 0.012, 0, 1)
                        flap_y = p1 - (p1 - p0) * 0.42
                        lay(a, web * (0.82 + 0.18 * bulge)[..., None], 0.004 + 0.012 * bulge)
                        line(d, 0.0008, 0.5, tf)
                        line(y - flap_y, 0.0009, 0.6, a)
                        darken(0.25 * a * ss(0.009, 0.0, flap_y - y) * (y < flap_y))   # under the flap
                        stud((lo + hi) / 2, flap_y + 0.008, 0.005, a, u, BRASS * 0.8)
        # back: haversack (battle order), entrenching tool carrier under it
        back = torso * (~front)
        if k['haversack'] and has('haversack'):
            p0, p1 = 0.655 * H, 0.775 * H; hw = 0.125 * sx
            d = box(ub, y, -hw, hw, p0, p1, 0.015)
            a = fill(d, soft) * back
            bulge = np.clip(-d / 0.03, 0, 1)
            lay(a, web * (0.8 + 0.22 * bulge)[..., None], 0.006 + 0.025 * bulge)
            line(d, 0.001, 0.5, back)
            fy = p1 - (p1 - p0) * 0.45
            line(y - fy, 0.001, 0.55, a)
            darken(0.3 * a * ss(0.012, 0.0, fy - y) * (y < fy))
            for s in (-1, 1):   # two small straps and buckles on the flap
                sd = np.abs(ub - s * 0.06 * sx)
                st = fill(sd - 0.009, soft) * a * (y > fy - 0.025)
                lay(st, web * 0.72, 0.03)
                stud(s * 0.06 * sx, fy - 0.018, 0.006, a, ub, BRASS * 0.75)
        if k['tool'] and has('tool'):
            d = box(ub, y, -0.07 * sx, 0.07 * sx, yb - bw - 0.06, yb + bw + 0.02, 0.012)
            a = fill(d, soft) * back
            lay(a, web * (0.85 + 0.15 * np.clip(-d / 0.015, 0, 1))[..., None], 0.012)
            line(d, 0.0009, 0.5, back)
        # water bottle (felt-covered, in a web carrier) on the right hip, a little to the back
        side = np.arctan2(S['x'], S['z'] - S['zc']) * S['R']          # arc length from the front centre
        if k['bottle'] and has('bottle'):
            uc = 0.56 * np.pi * S['R']                                   # three-fifths round to the back
            dd = np.hypot((side + uc) / 0.05, (y - (yb - bw - 0.075)) / 0.08) - 1
            a = fill(dd * 0.05, soft) * (S['arm'] < 0.3) * (S['x'] < 0)
            lay(a, hex_rgb('#5e4d36')[None, None, :] * (0.8 + 0.3 * rnd(87))[..., None] * (0.85 + 0.2 * np.clip(-dd, 0, 1))[..., None], 0.02, 'cloth')
            line(dd * 0.05, 0.0008, 0.55, (S['arm'] < 0.3) * (S['x'] < 0))
            for yy in (yb - bw - 0.04, yb - bw - 0.11):   # carrier straps round it
                lay(fill(np.abs(y - yy) - 0.007, soft) * a, web * 0.8, 0.022)
        # bayonet in its scabbard on the left hip, hanging down the thigh
        if k['bayonet'] and has('bayonet'):
            uc = 0.5 * np.pi * S['R']
            d = seg(side, y, (uc, yb - bw), (uc + 0.03, yb - 0.40))
            a = fill(d - 0.014, soft) * (S['arm'] < 0.3) * (S['x'] > 0)
            lay(a, hex_rgb('#2c2119')[None, None, :] * (0.85 + 0.3 * rnd(89))[..., None], 0.012, 'leather')
            line(d - 0.014, 0.0007, 0.5, (S['arm'] < 0.3) * (S['x'] > 0))
            fr = fill(box(side, y, uc - 0.02, uc + 0.02, yb - bw - 0.06, yb - bw, 0.004), soft) * (S['arm'] < 0.3) * (S['x'] > 0)
            lay(fr, web * 0.8, 0.014)      # the frog it hangs from
    return col, height, mats


def value_noise(shape, scale, seed):
    rng = np.random.default_rng(seed)
    h, w = shape
    gh, gw = max(2, int(h / scale) + 2), max(2, int(w / scale) + 2)
    g = rng.random((gh, gw)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255


def relief(height, ps, cover, strength=1.0):
    """Normal-map (tangent space, as a float array -1..1) from a height map in metres."""
    hm = Image.fromarray(np.clip(height / 0.05 * 255, 0, 255).astype(np.uint8))
    hb = np.asarray(hm.filter(ImageFilter.GaussianBlur(max(1.0, 0.0015 / ps))), np.float32) / 255 * 0.05
    gx = (np.roll(hb, -1, 1) - np.roll(hb, 1, 1)) / (2 * ps)
    gy = (np.roll(hb, -1, 0) - np.roll(hb, 1, 0)) / (2 * ps)
    gx = np.clip(gx * strength, -2, 2); gy = np.clip(gy * strength, -2, 2)
    N = np.stack([-gx, gy, np.ones_like(gx)], -1)
    return N / np.linalg.norm(N, axis=-1, keepdims=True)


def cavity(height, ps):
    """0..1 contact shadow where a surface sits lower than its surroundings (round straps, pouches)."""
    hm = Image.fromarray(np.clip(height / 0.05 * 255, 0, 255).astype(np.uint8))
    hb = np.asarray(hm.filter(ImageFilter.GaussianBlur(max(1.0, 0.006 / ps))), np.float32) / 255 * 0.05
    return np.clip((hb - height) / 0.006, 0, 1)


# ---------- real CC0 surface detail (Poly Haven photo-scans, see CREDITS.md) ----------
CC0 = __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), 'cc0')
DETAIL = {   # name: (files, real width of one tile in metres)
    'cloth': ('wool_caban', 0.274),
    'web': ('webbing_rough_linen', 0.271),
    'leather': ('leather_brown', 0.40),
}
_cache = {}


def _load(name):
    if name not in _cache:
        f, tile = DETAIL[name]
        d = np.asarray(Image.open(f'{CC0}/{f}_diff.jpg').convert('L'), np.float32)
        d = d / d.mean()
        n = np.asarray(Image.open(f'{CC0}/{f}_nor_gl.jpg').convert('RGB'), np.float32) / 127.5 - 1
        _cache[name] = (d, n, tile)
    return _cache[name]


def tiled(name, size, ps, seed=0):
    """The detail tile repeated over a size x size texture at its real scale (ps = metres per texel).
    Returns (brightness factor ~1, normal xy)."""
    d, n, tile = _load(name)
    N = d.shape[0]
    step = ps / (tile / N)
    off = (seed * 37) % N
    idx = ((np.arange(size) * step + off) % N).astype(int)
    return d[idx[:, None], idx[None, :]], n[idx[:, None], idx[None, :], :2]


def detail(col, mats, size, ps, seed, strength=None):
    """Lay the photo detail over each material's area: colour (brightness only, keeps our colours) and
    the normal (returned as an xy offset to add to the relief)."""
    strength = strength or {'cloth': (0.55, 0.8), 'web': (0.45, 0.7), 'leather': (0.22, 0.3)}
    nxy = np.zeros(col.shape[:2] + (2,), np.float32)
    for name, (cs, ns) in strength.items():
        w = mats.get(name)
        if w is None or not w.any(): continue
        d, n = tiled(name, size, ps, seed)
        col = col * (1 + (d - 1) * cs * w)[..., None]
        nxy += n * (ns * w)[..., None]
    return col, nxy
