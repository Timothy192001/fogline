# Fogline anatomy painter (main chat): fine, per-body-part skin detail painted into the baked skin texture,
# plus a height map for the skin's normal map, so creases are cut in and veins and tendons stand up.
#
# Every body part is found from the skeleton's skin weights, so each detail sits on the right finger joint,
# knuckle, wrist or neck muscle whatever the body shape. Steps (Tim, 11 Dec: "from the very fingers to the back
# of the neck, every little thing"):
#   1 fingers   nails (plate, half-moon, cuticle, side folds, free edge with dirt under it), joint creases on
#               both sides, fingertip pads
#   2 hands     knuckles, tendons and veins on the back, palm lines, calluses, grime worked into every crease
#   3 wrists    bracelet creases, inner-wrist veins, the tan line at the cuff, forearm hair
#   4 neck      Adam's apple, the neck muscles, collar chafe, nape hairline (clipped short), ears
# Zombies get the graphic version of each: nails torn off to the raw bed, split fingertips down to bone,
# knuckles flayed open, black engorged veins, torn and degloved skin, a ragged bite in the neck.
import math, numpy as np
from PIL import Image, ImageFilter
import kit
from trench import fbm, value_noise, ridged, mix, hex_rgb, MUD, BLOOD_DRY

FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')
SIDES = ('l', 'r')


def _vnormals(P, T):
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    N = np.zeros_like(P)
    for c in range(3): np.add.at(N, T[:, c], fn)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def _unit(v): return v / (np.linalg.norm(v) + 1e-12)


def _blur(a, r):
    """Gaussian blur of a float image (PIL only blurs 8-bit images, so go through 0..255 of its range)."""
    if r <= 0: return a
    lo, hi = float(a.min()), float(a.max())
    if hi - lo < 1e-9: return a
    im = Image.fromarray(((a - lo) / (hi - lo) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im, np.float32) / 255 * (hi - lo) + lo


class Ctx:
    """Per-texel body-part data for the skin texture: where each texel is on the body and on which part."""

    def __init__(self, p, names, H, eye_centres, size, seed):
        P = p['P'].astype(np.float64); T = p['T']; W = p['W']
        self.size, self.seed, self.H = size, seed, H
        col = {n: i for i, n in enumerate(names)}
        w = lambda n: W[:, col[n]] if n in col else np.zeros(len(P))
        N = _vnormals(P, T)
        nv = len(P)
        ch = {}
        ch['px'], ch['py'], ch['pz'] = P[:, 0], P[:, 1], P[:, 2]
        ch['nx'], ch['ny'], ch['nz'] = N[:, 0], N[:, 1], N[:, 2]
        ch['neck'] = w('neck_01')
        ch['head'] = w('Head')
        ch['chest'] = w('spine_03') + w('clavicle_l') + w('clavicle_r')
        ch['arm'] = w('lowerarm_l') + w('lowerarm_r') + w('upperarm_l') + w('upperarm_r')
        hand = np.zeros(nv); fing = np.zeros(nv); dors = np.zeros(nv); crease = np.zeros(nv)
        mcp = np.zeros(nv); dist_s = np.full(nv, -1.0); distal = np.zeros(nv); fid = np.zeros(nv)
        ha = np.zeros(nv); hb = np.zeros(nv); wrist = np.zeros(nv); tip = np.zeros(nv); seg = np.zeros(nv)
        for side in SIDES:
            wh = w('hand_' + side); wl = w('lowerarm_' + side)
            segs = {f: [w(f'{f}_0{k}_{side}') for k in (1, 2, 3)] + [w(f'{f}_04_leaf_{side}')] for f in FINGERS}
            allf = sum(sum(s) for s in segs.values())
            hand += wh; fing += allf
            sidev = wh + allf
            # the hand's frame: wrist (hand / forearm boundary) -> knuckles (hand / first finger bones)
            wr = 4 * wh * wl
            wrist += wr
            kn = {f: 4 * wh * segs[f][0] for f in FINGERS}
            def ctr(m):
                m = m / (m.sum() + 1e-12); return (P * m[:, None]).sum(0)
            c_wrist = ctr(wr)
            c_kn = {f: ctr(kn[f]) for f in FINGERS}
            c_mcp = (c_kn['index'] + c_kn['middle'] + c_kn['ring'] + c_kn['pinky']) / 4
            c_tip = {f: ctr(segs[f][3] + 0.3 * segs[f][2]) for f in FINGERS}
            along = _unit(c_mcp - c_wrist)
            thumbv = _unit(c_tip['thumb'] - c_wrist)
            # back of the hand: left: thumb x fingers; right: fingers x thumb (see notes in the main chat's log)
            dn = np.cross(thumbv, along) if side == 'l' else np.cross(along, thumbv)
            dn = _unit(dn - along * (dn @ along))
            across = _unit(c_kn['index'] - c_kn['pinky'])
            m = sidev > 0.05
            d = N @ dn
            dors[m] += (d * sidev)[m]
            # back-of-hand coordinates: a = 0 at the wrist .. 1 at the knuckles, b = 0 pinky side .. 1 index side
            L = max(np.linalg.norm(c_mcp - c_wrist), 1e-6)
            a_ = ((P - c_wrist) @ along) / L
            span = max((c_kn['index'] - c_kn['pinky']) @ across, 1e-6)
            b_ = ((P - c_kn['pinky']) @ across) / span
            mh = (wh + wl * 0.6 + allf) > 0.05
            ha[mh] = a_[mh]; hb[mh] = b_[mh]
            for fi, f in enumerate(FINGERS):
                s1, s2, s3, s4 = segs[f]
                mcp += 4 * wh * s1
                crease += 4 * s1 * s2 + 4 * s2 * s3
                # distal segment: 0 at the last joint .. 1 at the tip, along the finger
                dw = s3 + s4
                fm = (s1 + s2 + dw) > 0.3
                fid[fm] = fi
                seg[fm] = (s2 + 2 * dw)[fm] / (s1 + s2 + dw)[fm]
                dj = ctr(4 * s2 * s3)
                tp = c_tip[f]
                ax = _unit(tp - dj)
                lo = 0.0
                hi = max(((P[dw > 0.5] - dj) @ ax).max() if (dw > 0.5).any() else 0.02, 1e-3)
                sv = ((P - dj) @ ax) / hi
                dm = dw > 0.3
                dist_s[dm] = sv[dm]
                distal += dw
                tip += s4
        crease += 0.0
        ch.update(hand=hand, fing=fing, dors=dors, crease=crease, mcp=mcp, dist_s=dist_s, distal=distal, fid=fid,
                  ha=ha, hb=hb, wrist=wrist, tip=tip, seg=seg)
        # the neck: a centre line (x, z) from the neck bone's skin, so angles round it can be measured
        nm = ch['neck'] > 0.5
        self.neck_c = ((P[nm, 0].min() + P[nm, 0].max()) / 2, (P[nm, 2].min() + P[nm, 2].max()) / 2) if nm.any() else (0.0, 0.02)
        keys = list(ch)
        vals = np.stack([np.asarray(ch[k], np.float32) for k in keys], 1)
        m, cover = kit.raster(T, p['UV'], vals, size)
        self.t = {k: m[..., i] for i, k in enumerate(keys)}
        self.cover = cover
        self.head_y = max(e[1] for e in eye_centres) if eye_centres else H * 0.93
        self.rng = np.random.default_rng(seed + 401)

    def __getitem__(self, k): return self.t[k]


def _band(x, c, w):
    """1 at x = c, falling to 0 at |x - c| = w (smooth)."""
    t = np.clip(1 - np.abs(x - c) / w, 0, 1)
    return t * t * (3 - 2 * t)


def _step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 1 fingers
def fingers(rgb, hgt, c, zombie, t):
    size = c.size; seed = c.seed
    fing = np.clip(c['fing'], 0, 1); dors = c['dors']; s = c['dist_s']; distal = np.clip(c['distal'], 0, 1)
    back = _step(dors, 0.15, 0.55)          # back of the finger
    palm = _step(-dors, 0.15, 0.55)         # palm side
    # nail: on the back of the last segment, from ~40% along to the tip, about a third of the way round
    across = np.clip((dors - 0.45) / 0.55, 0, 1)                     # 0 at the nail's side edge .. 1 in the middle
    base = 0.40
    nail = _step(s, base, base + 0.06) * _step(dors, 0.42, 0.56) * (distal > 0.35) * (s < 1.12)
    # rounded nail base: the corners sit further toward the tip
    nail *= _step(s - base - 0.08 * (1 - across), 0.0, 0.05)
    lunula = nail * _band(s, base + 0.075, 0.05) * _step(dors, 0.6, 0.8)
    cuticle = _band(s, base + 0.01, 0.035) * _step(dors, 0.45, 0.6) * (distal > 0.35)
    sidefold = _band(dors, 0.47, 0.07) * _step(s, base + 0.02, base + 0.1) * (distal > 0.35) * (s < 1.05)
    free = nail * _step(s, 0.9, 0.97)                                   # white free edge at the tip
    under = _band(s, 0.98, 0.06) * _step(dors, 0.1, 0.4) * (distal > 0.35)   # dirt packed under the nail
    n = fbm((size, size), 3, seed + 411)
    ridges = np.sin(dors * 90 + n * 2) * 0.5 + 0.5                     # fine lengthwise ridges on the plate
    if not zombie:
        plate = rgb * np.array([1.06, 0.97, 0.94]) + np.array([18, 10, 10])
        plate = plate * (0.92 + 0.08 * ridges)[..., None]
        rgb = mix(rgb, plate, nail * 0.85)
        rgb = mix(rgb, rgb * np.array([1.08, 1.06, 1.05]) + 12, lunula * 0.6)
        rgb = mix(rgb, np.array([235, 225, 205.0]) * (0.85 + 0.1 * n)[..., None], free * 0.7)
        rgb = mix(rgb, rgb * np.array([0.82, 0.62, 0.6]) + np.array([20, 0, 0]), cuticle * 0.55)   # ragged, a bit raw
        rgb = mix(rgb, rgb * 0.7, sidefold * 0.45)
        grime = t.get('grime', 0.4) + t.get('mud', 0.5) * 0.4
        rgb = mix(rgb, np.array([28, 20, 14.0]), np.clip(under * (0.6 + 0.6 * grime), 0, 0.95))
        # dirt in the cuticles and side folds too
        rgb = mix(rgb, rgb * 0.55 + MUD * 0.15, np.clip((cuticle + sidefold) * grime * 0.6, 0, 0.6))
        hgt += nail * 0.35 - cuticle * 0.4 - sidefold * 0.3 + nail * ridges * 0.05
    else:
        # torn off on some fingers (raw, dark wet nail bed), black and split on the rest
        fid = np.rint(c['fid']).astype(int)
        side = np.sign(c['px'])
        key = (fid * 2 + (side > 0)).astype(int)
        r = np.random.default_rng(seed + 413).random(16)
        gone = r[np.clip(key, 0, 15)] < 0.45
        bed = nail * gone
        jag = fbm((size, size), 2, seed + 415)
        bed_edge = np.clip(bed * (1 - _step(s, base + 0.02 + jag * 0.08, base + 0.12 + jag * 0.08)) + _band(s, 0.95 - jag * 0.1, 0.05) * nail * gone, 0, 1)
        rgb = mix(rgb, np.array([92, 22, 22.0]) * (0.7 + 0.5 * jag)[..., None], bed * 0.95)
        rgb = mix(rgb, np.array([40, 8, 8.0]), bed_edge * 0.8)
        kept = nail * (~gone)
        dead = rgb * 0.35 + np.array([40, 38, 30.0])
        rgb = mix(rgb, dead * (0.8 + 0.4 * ridges)[..., None], kept * 0.85)
        split = kept * (np.abs(np.sin(dors * 18 + jag * 6)) < 0.08) * _step(s, 0.6, 0.9)
        rgb = mix(rgb, np.array([20, 12, 10.0]), split)
        rgb = mix(rgb, np.array([18, 12, 8.0]), np.clip(under * 1.2, 0, 1))
        rgb = mix(rgb, np.array([60, 20, 18.0]), cuticle * 0.7)
        hgt += kept * 0.3 - bed * 0.5 - split * 0.4
        # skin split at the fingertip down to the bone on a couple of fingers
        bone_f = r[np.clip(key, 0, 15)] > 0.8
        tipm = _step(s, 0.85, 1.0) * palm * bone_f * (distal > 0.35)
        rgb = mix(rgb, np.array([110, 30, 26.0]), _step(tipm, 0.1, 0.4) * 0.9)
        rgb = mix(rgb, np.array([205, 196, 170.0]) * (0.85 + 0.2 * n)[..., None], _step(tipm, 0.55, 0.8))
        hgt -= _step(tipm, 0.1, 0.4) * 0.6
    # joint creases on both sides of each finger: a few fine wrinkles over the knuckles (back), one or two sharp
    # lines on the palm side, and grime worked into them
    cr = np.clip(c['crease'], 0, 1)
    seg = c['seg']
    # back: two or three concentric wrinkle lines round the joint; they follow the joint's own blend, so they are
    # continuous lines across the finger rather than dashes
    jit = (fbm((size, size), 6, seed + 417) - 0.5) * 0.08
    back_w = back * (_band(cr + jit, 0.93, 0.045) + _band(cr + jit, 0.74, 0.04) * 0.8 + _band(cr + jit, 0.55, 0.035) * 0.5)
    palm_w = palm * (_band(seg, 0.5, 0.05) + _band(seg, 1.5, 0.04) + _band(seg, 1.56, 0.03)) * fing
    lines = np.clip(back_w * 0.8 + palm_w, 0, 1)
    dirt = t.get('grime', 0.4) + (0.5 if zombie else 0)
    rgb = mix(rgb, rgb * np.array([0.62, 0.55, 0.52]), lines * (0.45 + 0.35 * dirt))
    hgt -= lines * 0.5
    # finger pads: a little shinier-looking and dirtier on the palm side of the tips
    pad = palm * _step(s, 0.2, 0.7) * (distal > 0.35)
    rgb = mix(rgb, rgb * 0.8 + MUD * 0.1, pad * 0.3 * dirt)
    return rgb, hgt


# ---------------------------------------------------------------- 2 hands
def hands(rgb, hgt, c, zombie, t):
    size = c.size; seed = c.seed
    hand = np.clip(c['hand'] + c['fing'] * 0.3, 0, 1)
    back = _step(c['dors'], 0.2, 0.6) * hand
    palm = _step(-c['dors'], 0.2, 0.6) * hand
    a, b = c['ha'], c['hb']
    n = fbm((size, size), 6, seed + 421)
    # tendons: from the middle of the wrist fanning out to each knuckle (b = 0 pinky .. 1 index)
    ten = np.zeros_like(a)
    for kb in (0.02, 0.35, 0.66, 0.98):
        cb = 0.5 + (kb - 0.5) * np.clip(a, 0, 1.1)
        ten = np.maximum(ten, _band(b, cb, 0.05) * _step(a, 0.05, 0.3) * (1 - _step(a, 0.85, 1.0)))
    # veins: wandering lines from the wrist over the back of the hand, joining in an arch near the knuckles
    w1 = fbm((size, size), 40, seed + 423)
    vein = np.zeros_like(a)
    for k, cb in enumerate((0.18, 0.45, 0.78)):
        wob = (w1 - 0.5) * 0.25 + 0.05 * np.sin(a * 9 + k)
        vein = np.maximum(vein, _band(b, cb + wob + (a - 0.3) * (0.15 if k == 0 else -0.1 if k == 2 else 0), 0.035) * _step(a, -0.1, 0.15) * (1 - _step(a, 0.7, 0.8)))
    arch = _band(a, 0.68 + (w1 - 0.5) * 0.1, 0.03) * _step(b, 0.1, 0.25) * (1 - _step(b, 0.8, 0.9))
    vein = np.maximum(vein, arch) * back
    ten = ten * back
    # knuckles (where the hand meets the fingers, on the back): rounder, redder, chapped
    kn = _step(np.clip(c['mcp'], 0, 1), 0.55, 0.95) * _step(c['dors'], 0.25, 0.65)
    pip = _step(np.clip(c['crease'], 0, 1), 0.6, 0.95) * _step(c['dors'], 0.25, 0.65)
    # palm lines: three main creases (heart, head, life) as curves in the palm's own (a, b) frame
    heart = _band(a - (0.86 - 0.12 * (1 - b) ** 2), 0, 0.014) * _step(b, -0.05, 0.1) * (1 - _step(b, 0.75, 0.85))
    head = _band(a - (0.62 + 0.15 * (b - 0.2)), 0, 0.014) * _step(b, 0.15, 0.3) * (1 - _step(b, 0.98, 1.05))
    life = _band(b - (0.95 - 0.45 * np.clip(1 - a, 0, 1) ** 1.6), 0, 0.016) * _step(a, 0.08, 0.2) * (1 - _step(a, 0.62, 0.7))
    plines = np.clip(heart + head + life, 0, 1) * palm
    # calluses: at the base of the fingers and the heel of the hand, from rifle and spade
    cal = (_step(a, 0.82, 0.92) * (1 - _step(a, 1.0, 1.08)) * _step(fbm((size, size), 10, seed + 425), 0.45, 0.6)
           + _step(0.25 - a, 0.0, 0.12) * _step(0.45 - b, 0.0, 0.2) * 0.6) * palm
    grime = t.get('grime', 0.4) + t.get('mud', 0.5) * 0.3 + (0.4 if zombie else 0)
    if not zombie:
        rgb = mix(rgb, rgb * np.array([1.08, 1.06, 1.04]) + 6, ten * 0.25)
        rgb = mix(rgb, rgb * np.array([0.8, 0.86, 0.98]), vein * 0.45)
        hgt += ten * 0.35 + vein * 0.45
        rgb = mix(rgb, rgb * np.array([1.1, 0.86, 0.82]) + np.array([10, 0, 0]), kn * 0.5)
        # chapped, cracked skin and small scabs on the knuckles (cold, wet, barbed wire)
        cn = fbm((size, size), 5, seed + 426)
        crack = _band(cn, 0.5, 0.012) * (kn + pip * 0.6)
        rgb = mix(rgb, np.array([110, 45, 38.0]), np.clip(crack, 0, 1) * 0.6)
        r = _blur(np.random.default_rng(seed + 427).random((size, size)).astype(np.float32), 1.5)
        scab = _step(r, 0.6, 0.63) * np.clip(kn + pip * 0.4, 0, 1)
        rgb = mix(rgb, np.array([70, 26, 20.0]), scab * 0.8)
        hgt += scab * 0.3 - crack * 0.3
        rgb = mix(rgb, rgb * np.array([1.04, 1.0, 0.86]), cal * 0.55)
        hgt += cal * 0.2
    else:
        # black-purple swollen veins, skin slipping off in a sheet, knuckles flayed to the bone
        sv = _blur(vein, 1.1) * 1.6 * (0.55 + 0.6 * fbm((size, size), 18, seed + 433))     # swollen, blotchy, under the skin
        rgb = mix(rgb, rgb * np.array([0.5, 0.46, 0.62]), np.clip(sv, 0, 1) * 0.6)
        hgt += sv * 0.45 + ten * 0.4
        rgb = mix(rgb, rgb * 0.8, ten * 0.3)
        r = np.random.default_rng(seed + 429).random(16)
        fid = np.rint(c['fid']).astype(int)
        side = (c['px'] > 0).astype(int)
        flay = kn * (r[np.clip(fid * 2 + side, 0, 15)] > 0.5)
        rgb = mix(rgb, np.array([120, 34, 30.0]) * (0.7 + 0.5 * n)[..., None], _step(flay, 0.2, 0.45))
        rgb = mix(rgb, np.array([214, 204, 178.0]), _step(flay, 0.65, 0.85) * 0.9)     # bone through the split
        rgb = mix(rgb, np.array([30, 8, 8.0]), _band(flay, 0.22, 0.06) * 0.8)
        hgt -= _step(flay, 0.2, 0.45) * 0.5
        slip = _step(fbm((size, size), 12, seed + 431), 0.6, 0.66) * back
        rgb = mix(rgb, rgb * np.array([1.18, 1.08, 1.02]) + np.array([20, 10, 8]), slip * 0.6)
        rgb = mix(rgb, np.array([66, 22, 20.0]), _blur(_band(fbm((size, size), 12, seed + 431), 0.6, 0.012), 0.8) * back * 0.45)
        plines = _blur(plines, 0.9) * 0.6     # dead palms: the lines fade, swollen and waxy
    # dirt ground into the palm lines, the knuckle creases and round the nails
    rgb = mix(rgb, rgb * 0.55 + MUD * 0.15, np.clip(plines * (0.4 + 0.3 * grime), 0, 0.7))
    hgt -= plines * 0.45
    rgb = mix(rgb, rgb * 0.62 + MUD * 0.14, np.clip(hand * _step(n, 0.5, 0.75) * grime * 0.5, 0, 0.6))
    return rgb, hgt


# ---------------------------------------------------------------- 3 wrists
def wrists(rgb, hgt, c, zombie, t):
    size = c.size; seed = c.seed
    w = np.clip(c['wrist'], 0, 1)
    a, b = c['ha'], c['hb']
    inner = _step(-c['dors'], 0.1, 0.5)
    outer = _step(c['dors'], 0.1, 0.5)
    arm = np.clip(c['arm'] + w, 0, 1) * (a < 0.15)
    jit = (fbm((size, size), 8, seed + 441) - 0.5) * 0.06
    # bracelet creases: two or three fine lines across the inside of the wrist
    br = inner * (_band(w + jit, 0.96, 0.03) + _band(w + jit, 0.8, 0.025) * 0.7 + _band(w + jit, 0.62, 0.02) * 0.4)
    # the inside of the wrist: thin skin, blue-green veins running up the arm
    wv = fbm((size, size), 30, seed + 443)
    veins = np.zeros_like(a)
    for cb in (0.3, 0.55, 0.72):
        veins = np.maximum(veins, _band(b, cb + (wv - 0.5) * 0.2, 0.03))
    veins *= inner * _step(-a, -0.08, 0.05) * arm
    # hair on the back of the forearm and wrist: fine dark specks, thinning toward the hand
    hr = np.random.default_rng(seed + 445).random((size, size)).astype(np.float32)
    hair = _step(hr, 0.965, 0.99) * outer * arm * _step(-a, -0.1, 0.2)
    if not zombie:
        rgb = mix(rgb, rgb * np.array([0.62, 0.56, 0.54]), np.clip(br, 0, 1) * 0.5)
        rgb = mix(rgb, rgb * np.array([0.78, 0.86, 1.0]), veins * 0.45)
        rgb = mix(rgb, rgb * 0.45 + np.array([12, 9, 7]), hair * 0.6)
        hgt += veins * 0.35 - br * 0.4
    else:
        # dead: the wrist veins stand out black-violet; the skin of the inner wrist torn where it was grabbed
        sv = _blur(veins, 1.4)
        rgb = mix(rgb, rgb * np.array([0.5, 0.46, 0.62]), np.clip(sv, 0, 1) * 0.6)
        rgb = mix(rgb, rgb * 0.6, np.clip(br, 0, 1) * 0.45)
        hgt += sv * 0.45 - br * 0.35
        tear = _step(fbm((size, size), 14, seed + 447), 0.66, 0.7) * inner * w
        rgb = mix(rgb, np.array([105, 28, 24.0]), tear * 0.85)
        rgb = mix(rgb, np.array([34, 8, 8.0]), _band(fbm((size, size), 14, seed + 447), 0.665, 0.006) * inner * w * 0.8)
        hgt -= tear * 0.4
    return rgb, hgt


# ---------------------------------------------------------------- 4 neck (front, sides, nape)
def neck(rgb, hgt, c, zombie, t):
    size = c.size; seed = c.seed
    cx, cz = c.neck_c
    dx = c['px'] - cx; dz = c['pz'] - cz
    ry = c['py'] - c.head_y                                   # height below the eyes (m)
    ang = np.arctan2(dx, dz)                                   # 0 = throat, +-pi = nape
    aa = np.abs(ang)
    r = np.hypot(dx, dz)
    zone = _step(-ry, 0.035, 0.06) * (1 - _step(-ry, 0.2, 0.23)) * (1 - _step(r, 0.085, 0.1)) * (1 - np.clip(c['hand'] + c['fing'] + c['arm'], 0, 1))
    n = fbm((size, size), 10, seed + 451)
    jit = (n - 0.5) * 0.006
    # Adam's apple: a bump on the throat just under the chin, lit on top and shadowed under
    adam = np.exp(-((ang / 0.28) ** 2) - (((ry + 0.125) / 0.016) ** 2)) * zone * (0.0 if t.get('female') else 1.0)
    under_adam = np.exp(-((ang / 0.3) ** 2) - (((ry + 0.145) / 0.01) ** 2)) * zone
    # the two big neck muscles (sternocleidomastoid): from behind each ear down and forward to the collarbone notch
    k = np.clip((-0.07 - ry) / 0.1, 0, 1)
    scm_a = 1.95 + (0.28 - 1.95) * k
    scm = _band(aa, scm_a, 0.28) * zone * _step(-ry, 0.06, 0.09)
    hollow = _band(aa, scm_a - 0.42, 0.14) * zone * _step(-ry, 0.08, 0.11) * (aa < 1.6)   # groove beside the windpipe
    # neck lines: two soft rings round the front and sides; folds across the back of the neck
    rings = (_band(ry + jit, -0.1, 0.0022) + _band(ry + jit, -0.137, 0.002) * 0.8) * (aa < 1.9) * zone
    folds = (_band(ry + jit, -0.112, 0.0025) + _band(ry + jit, -0.124, 0.002) * 0.7) * _step(aa, 2.3, 2.6) * zone
    # the nape: clipped short back and sides, the hair fading to stubble down the back of the neck
    nape = _step(aa, 1.7, 2.2) * zone
    fade = np.clip((ry + 0.105) / 0.05, 0, 1) ** 1.3
    dots = _blur(np.random.default_rng(seed + 453).random((size, size)).astype(np.float32), 0.45)
    stub = np.clip((dots - 0.56) * 7, 0, 1) * nape * fade
    # behind the ears: dirt that never gets washed
    ears = _band(aa, 1.85, 0.25) * _band(ry, -0.05, 0.025) * zone
    # the collar: a tide line of dirt all round, and skin rubbed raw by wet wool at the sides and back
    collar = _band(ry + jit * 2, -0.158, 0.009) * zone
    chafe = _band(ry + jit * 2, -0.15, 0.012) * _step(aa, 0.9, 1.4) * zone
    if not zombie:
        rgb = mix(rgb, rgb * np.array([1.1, 1.07, 1.04]) + 6, adam * 0.35)
        rgb = mix(rgb, rgb * 0.75, under_adam * 0.35 + hollow * 0.25)
        hgt += adam * 0.9 + scm * 0.45 - hollow * 0.35 - rings * 0.5 - folds * 0.45
        rgb = mix(rgb, rgb * np.array([0.76, 0.7, 0.68]), np.clip(rings + folds, 0, 1) * 0.3)
        # sun and wind on the nape: weathered, a little redder; then the clipped hair
        rgb = mix(rgb, rgb * np.array([1.05, 0.88, 0.8]), nape * 0.35 * t.get('weather', 0.5))
        rgb = mix(rgb, rgb * 0.6 + np.array([12, 10, 8]), stub * 0.5 + nape * fade * 0.18)
        rgb = mix(rgb, rgb * 0.6 + MUD * 0.15, ears * 0.5)
        # razor rash and nicks under the jaw (cold water, a blunt blade)
        jaw = _step(aa, -0.1, 0.1) * (1 - _step(aa, 1.1, 1.4)) * _band(ry, -0.085, 0.03) * zone
        rr = np.random.default_rng(seed + 455).random((size, size)).astype(np.float32)
        rgb = mix(rgb, rgb * np.array([1.12, 0.8, 0.76]), _step(_blur(rr, 1.0), 0.53, 0.6) * jaw * 0.6)
        rgb = mix(rgb, np.array([90, 20, 18.0]), _step(rr, 0.9993, 1.0) * jaw)
        rgb = mix(rgb, rgb * 0.5 + MUD * 0.2, collar * (0.5 + 0.4 * t.get('grime', 0.4)))
        rgb = mix(rgb, rgb * np.array([1.12, 0.78, 0.74]) + np.array([8, 0, 0]), chafe * 0.55)
        hgt -= collar * 0.2
    else:
        hgt += scm * 0.7 - hollow * 0.6 - rings * 0.6 - folds * 0.6     # wasted: every cord stands out
        rgb = mix(rgb, rgb * 0.62, hollow * 0.45 + np.clip(rings + folds, 0, 1) * 0.5)
        rgb = mix(rgb, rgb * 0.55 + MUD * 0.1, nape * 0.3 + ears * 0.5)
        rgb = mix(rgb, rgb * 0.4 + np.array([14, 12, 10]), stub * 0.5)
        # the swollen jugular: a dark rope down the side of the neck
        jv = fbm((size, size), 25, seed + 457)
        jug = _band(ang, 1.25 + (jv - 0.5) * 0.3, 0.13) * zone * _step(-ry, 0.08, 0.13)
        rgb = mix(rgb, rgb * np.array([0.55, 0.52, 0.66]), jug * 0.55)
        hgt += jug * 0.6
        # THE BITE: a mouthful torn out of the side of the neck. Bruised halo, tooth marks round the rim,
        # yellow fat at the torn edge, raw muscle, the windpipe's pale rings, a black wet hole.
        side = 1 if np.random.default_rng(seed + 459).random() < 0.5 else -1
        ba = (ang - side * 0.95) * 0.05 / 0.05                  # arc length round the neck, in bite radii
        by = (ry + 0.128) / 0.032
        rr = np.hypot(ba, by)
        ragged = rr * (0.8 + 0.45 * fbm((size, size), 6, seed + 461))
        bite = (1 - _step(ragged, 0.85, 1.0)) * zone
        halo = (1 - _step(ragged, 1.0, 1.9)) * zone
        rgb = mix(rgb, rgb * np.array([0.62, 0.42, 0.55]), halo * 0.75)
        rgb = mix(rgb, np.array([140, 24, 22.0]), _band(ragged, 1.0, 0.12) * zone * 0.8)      # fresh-torn rim
        teeth = _band(ragged, 1.15, 0.06) * (np.cos(np.arctan2(by, ba) * 9) > 0.55) * zone
        rgb = mix(rgb, np.array([50, 14, 16.0]), teeth * 0.9)
        rgb = mix(rgb, np.array([190, 160, 90.0]), _band(ragged, 0.9, 0.06) * zone * 0.85)        # fat
        fib = np.sin(by * 14 + ba * 3 + fbm((size, size), 4, seed + 469) * 6) * 0.5 + 0.5     # torn muscle fibres
        meat = np.array([150, 28, 26.0]) * (0.45 + 0.55 * fib)[..., None]
        rgb = mix(rgb, meat, bite)
        trachea = bite * _step(-side * ba, 0.1, 0.4) * (np.sin(by * 9) > 0.2)
        rgb = mix(rgb, np.array([200, 175, 160.0]), trachea * 0.7)
        hole = (1 - _step(ragged, 0.16, 0.36)) * zone
        rgb = mix(rgb, np.array([22, 5, 6.0]), hole * 0.95)
        hgt += halo * 0.3 - bite * 0.8 - hole * 0.6 + trachea * 0.3 + teeth * -0.3
        # dried blood run down from the bite to the collar
        runs = _step(np.cos(ba * 4.5 + 0.7), 0.6, 0.95) * (np.abs(ba) < 1.3) * (by > 0.6) * np.exp(-(by - 0.6) / 2.5)
        rgb = mix(rgb, BLOOD_DRY * (0.8 + 0.4 * n)[..., None], np.clip(runs * zone * 0.85, 0, 0.85))
        rgb = mix(rgb, rgb * 0.55 + BLOOD_DRY * 0.3, collar * 0.7)
    return rgb, hgt


STEPS = [fingers, hands, wrists, neck]


def joint_names():
    """Bone names in the order of the skin weights' columns (the skeleton's joints)."""
    import os
    from gltf import GLB
    from recipe import ASSETS
    j = GLB(os.path.join(ASSETS, 'skeleton_base.glb')).json
    return [j['nodes'][n]['name'] for n in j['skins'][0]['joints']]


def paint(rgb, p, R, H, eye_centres, t, size=1024, names=None):
    """Paint every step onto rgb (float, size x size x 3). Returns (rgb, height) - height feeds the normal map."""
    zombie = t.get('kind') == 'zombie'
    names = names or joint_names()
    c = Ctx(p, names, H, eye_centres, size, int(t.get('seed', 1)))
    hgt = np.zeros((size, size), np.float32)
    rgb0 = rgb.copy()
    for st in STEPS:
        rgb, hgt = st(rgb, hgt, c, zombie, t)
    # only inside the UV islands: the padding round them keeps the painter's colours (no dark bleed at seams)
    cov = _blur(c.cover.astype(np.float32), 0.7)
    rgb = mix(rgb0, rgb, np.clip(cov * 1.5, 0, 1))
    hgt *= cov
    return rgb, hgt
