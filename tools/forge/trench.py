# Fogline's "trench" pass on a MakeHuman body, called from mh_body.py while it builds.
# Everything here paints into the textures through the body's own UV map, using where each triangle
# sits on the body (height above the feet, left/right, front/back) to decide what goes where:
#
#   uniform: the clothing's own folds and seams are kept, its pattern (denim, prints) is smoothed away
#            and replaced by wool: recipe colour + fine fibre noise + wear.
#   puttees: wrapped cloth strips from ankle to below the knee (diagonal bands).
#   mud:     caked on boots and shins, splashes up the legs, knee patches.
#   grime:   sweat and dirt on the face and hands.
#   zombie:  grey-green dead skin, mottling and veins, sunken dark eyes, clouded eyes, wounds,
#            blood down the chin and the tunic, torn holes in the uniform (skin shows through).
#
# Recipe settings (all optional) under "trench": see DEFAULT below.
import math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
import kit

DEFAULT = {
    'kind': 'soldier',          # soldier | zombie
    'uniform': '#5c5638',       # wool colour
    'puttees': '#6b6247',
    'boots': '#2b2118',
    'mud': 0.6,                 # 0..1 how muddy
    'grime': 0.4,               # face / hands dirt
    'stubble': 0.0,             # 0..1 beard shadow (1 = full short beard)
    'weather': 0.6,             # 0..1 months outdoors: wind-reddened cheeks and nose, tired shadowed eyes
    'sleeves_rolled': False,
    'seed': 1,
    # zombie only
    'skin': '#7d8570',
    'decay': 0.7,
    'tears': 0.35,              # share of the uniform torn away (0..1, holes)
    'wounds': 6,
    'blood': 0.6,
}

MUD = np.array([58, 47, 36], float)
MUD_WET = np.array([38, 31, 24], float)
BLOOD = np.array([92, 12, 10], float)
BLOOD_DRY = np.array([55, 16, 12], float)


def hex_rgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def settings(R):
    t = dict(DEFAULT); t.update(R.get('trench') or {}); return t


# ---------- small noise helpers (deterministic) ----------
def value_noise(shape, scale, seed):
    """Smooth 2-D noise image 0..1 of the given shape, features about `scale` pixels wide."""
    rng = np.random.default_rng(seed)
    h, w = shape
    gh, gw = max(2, int(h / scale) + 2), max(2, int(w / scale) + 2)
    g = rng.random((gh, gw)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255


def fbm(shape, scale, seed, octaves=4):
    v = np.zeros(shape, np.float32); a = 0.5; tot = 0
    for o in range(octaves):
        v += a * value_noise(shape, max(1.5, scale / (2 ** o)), seed + o * 17); tot += a; a *= 0.5
    return v / tot


def noise3(P, freq, seed):
    """Cheap smooth 3-D noise at points P (n,3): sum of a few random sine waves (0..1)."""
    rng = np.random.default_rng(seed)
    v = np.zeros(len(P))
    for _ in range(6):
        d = rng.normal(size=3); d /= np.linalg.norm(d)
        f = freq * (0.6 + rng.random() * 0.8)
        v += np.sin(P @ d * f + rng.random() * 6.28)
    return 0.5 + v / 12


# ---------- rasterise per-triangle values into texture space ----------
def bake(T, UV, vals, size):
    """Paint value(s) per triangle into a size x size map through the UVs. vals: (ntri, k) in 0..1.
    Returns (map (size,size,k), covered mask)."""
    k = vals.shape[1]
    out = np.zeros((size, size, k), np.float32)
    layers = [Image.new('L', (size, size), 0) for _ in range(k)]
    cover = Image.new('L', (size, size), 0)
    dr = [ImageDraw.Draw(l) for l in layers]
    dc = ImageDraw.Draw(cover)
    uv = UV.copy(); uv[:, 0] *= size; uv[:, 1] = (1 - uv[:, 1]) * size   # MakeHuman UV (v up) -> image pixels
    for ti, tri in enumerate(T):
        pts = [tuple(uv[c]) for c in tri]
        for i in range(k): dr[i].polygon(pts, fill=int(vals[ti, i] * 255))
        dc.polygon(pts, fill=255)
    # grow a few pixels past the islands so filtering at seams doesn't pick up black
    for i in range(k):
        l = layers[i]
        grown = l.filter(ImageFilter.MaxFilter(5))
        l = Image.composite(l, grown, cover)
        out[..., i] = np.asarray(l, np.float32) / 255
    return out, np.asarray(cover) > 0


def tri_attrs(P, T, H):
    """Per triangle: height above feet (0..1 of body height), side x, front/back (z) in metres."""
    c = P[T].mean(1)
    return c[:, 1] / H, c[:, 0], c[:, 2]


def smooth_pattern(rgb, radius):
    """Keep the large shading (folds, seams) but drop the fine pattern (denim weave, prints)."""
    lum = rgb @ np.array([0.299, 0.587, 0.114])
    im = Image.fromarray(np.clip(lum, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))
    shade = np.asarray(im, np.float32)
    return shade / max(1.0, np.percentile(shade[shade > 10], 60) if (shade > 10).any() else 128)


def wool(shape, seed):
    """Fine wool fibre texture, mean ~1."""
    a = value_noise(shape, 1.6, seed) * 0.5 + value_noise(shape, 4, seed + 5) * 0.3 + value_noise(shape, 14, seed + 9) * 0.2
    return 0.86 + a * 0.28


def mix(a, b, w):
    return a * (1 - w[..., None]) + b * w[..., None]


# ---------- outfit ----------
def outfit(im, p, R, H, clothes_name, ao_path=None):
    """Repaint one clothing item. Returns (image, triangles to keep mask or None)."""
    t = settings(R); seed = int(t['seed'])
    is_shoes = 'shoe' in clothes_name
    size = 1024
    im = im.convert('RGBA').resize((size, size), Image.LANCZOS)
    a = np.asarray(im, np.float32); rgb = a[..., :3]; alpha = a[..., 3]
    P, T, UV = p['P'], p['T'], p['UV']
    S = kit.surface(p, H, size)
    m = np.stack([np.clip(S['h'], 0, 1), np.clip(S['x'] / 0.6 + 0.5, 0, 1), np.clip(S['z'] / 0.6 + 0.5, 0, 1)], -1)
    h = m[..., 0]
    if ao_path:
        # folds and seams from the garment's ambient-occlusion map (no prints, no denim), plus a faint
        # trace of the original's broad light / dark areas so collars, pockets and belts still read
        ao = np.asarray(Image.open(ao_path).convert('L').resize((size, size), Image.LANCZOS), np.float32) / 255
        broad = smooth_pattern(rgb, 24)
        shade = (0.55 + 0.55 * ao) * np.clip(0.8 + 0.2 * broad, 0.7, 1.15)
    else:
        shade = smooth_pattern(rgb, 2.5 if is_shoes else 5)
    if is_shoes:
        base = hex_rgb(t['boots'])
        col = base[None, None, :] * np.clip(shade, 0.25, 1.6)[..., None]
        # boots: leather a bit glossier where clean, mud caked from the sole up
        mud_h = 0.045 + 0.04 * t['mud']
    else:
        base = hex_rgb(t['uniform'])
        # slight colour drift across the garment (faded on the shoulders, darker low down)
        drift = fbm((size, size), 90, seed + 3)
        tint = base[None, None, :] * (0.92 + drift[..., None] * 0.16)
        if t.get('shirt'):   # shirt sleeves: the top half (and the sleeves) in the shirt's colour
            top = np.clip((h - 0.575) / 0.01, 0, 1)
            top = np.maximum(top, np.clip(S['arm'] * 2 - 0.6, 0, 1))
            tint = mix(tint, hex_rgb(t['shirt'])[None, None, :] * (0.92 + drift[..., None] * 0.16), top)
        col = tint * np.clip(shade, 0.35, 1.5)[..., None] * (0.5 + 0.5 * wool((size, size), seed + 11))[..., None]
        # worn: lighter on high points (shoulders, elbows) via the shading's bright parts
        col = mix(col, col * 1.12 + 6, np.clip((shade - 1.05) * 2, 0, 1) * 0.5)
        # puttees: wrapped strips from just above the boot to below the knee
        pt_lo, pt_hi = 0.045, 0.27
        band = np.clip((h - pt_lo) / 0.01, 0, 1) * np.clip((pt_hi - h) / 0.012, 0, 1)
        yy = np.arange(size)[:, None].astype(np.float32); xx = np.arange(size)[None, :].astype(np.float32)
        # wrapped strips spiralling up the leg: each turn overlaps the one below, so it is lighter at its
        # top edge, darker underneath, with a thin shadow line where it laps over (about 3.5 cm a turn)
        lx = S['x'] - np.sign(S['x']) * 0.085
        turn = np.arctan2(lx, S['z'] - 0.01) / (2 * math.pi)
        phase = h * H / 0.034 + turn * np.sign(S['x'])
        f = phase - np.floor(phase)
        lap = np.clip(1 - np.abs(f - 0.0) / 0.06, 0, 1) + np.clip(1 - np.abs(f - 1.0) / 0.06, 0, 1)
        pcol = hex_rgb(t['puttees'])[None, None, :] * np.clip(shade, 0.5, 1.3)[..., None] * wool((size, size), seed + 21)[..., None]
        pcol *= (0.84 + 0.2 * f - 0.38 * lap)[..., None]
        col = mix(col, pcol, band)
        mud_h = 0.12 + 0.12 * t['mud']
        # tunic details and webbing (kit.py), with a contact shadow round the raised kit and a relief
        # map that mh_body adds to the garment's normal map
        col, kh, mats = kit.paint(col, S, H, t, seed)
        col = col * (1 - 0.5 * kit.cavity(kh, S['ps']))[..., None]
        # real wool / webbing / leather texture (Poly Haven CC0) at true scale, colour + bump
        col, nxy = kit.detail(col, mats, size, S['ps'], seed)
        rel = kit.relief(kh, S['ps'], S['cover'])
        rel[..., :2] += nxy
        p['kit_relief'] = rel / np.linalg.norm(rel, axis=-1, keepdims=True)
    # mud: solid caked layer near the ground, splashes higher up, knee patches
    n1 = fbm((size, size), 40, seed + 31)
    n2 = fbm((size, size), 10, seed + 37)
    caked = np.clip((mud_h - h) / 0.06 + (n1 - 0.5) * 2.2, 0, 1) * t['mud'] * (1.0 if is_shoes else 1.15)
    splash = np.clip((n2 - 0.6) * 2.2, 0, 1) * np.clip((0.45 - h) / 0.3, 0, 1) * t['mud'] * 0.55
    knee = np.exp(-((h - 0.29) / 0.035) ** 2) * np.clip((m[..., 2] - 0.5) * 6, 0, 1) * np.clip((n1 - 0.3) * 2.5, 0, 1) * t['mud']
    mudw = np.clip(caked + splash + knee * 0.9, 0, 1)
    mudc = mix(np.broadcast_to(MUD, rgb.shape).copy(), np.broadcast_to(MUD_WET, rgb.shape).copy(), n2) * (0.85 + 0.3 * n1)[..., None]
    col = mix(col, mudc, np.clip(mudw, 0, 0.95))
    if is_shoes:
        leather = {'cloth': np.zeros((size, size), np.float32), 'leather': (1 - np.clip(mudw, 0, 1)).astype(np.float32)}
        col, nxy = kit.detail(col, leather, size, S['ps'], seed, {'leather': (0.3, 0.4)})
        rel = np.zeros((size, size, 3), np.float32); rel[..., 2] = 1; rel[..., :2] = nxy
        p['kit_relief'] = rel / np.linalg.norm(rel, axis=-1, keepdims=True)
    keep = None
    if t['kind'] == 'zombie':
        col, keep = zombie_outfit(col, P, T, UV, h, m, t, size, seed, is_shoes)
    out = np.concatenate([np.clip(col, 0, 255), alpha[..., None]], -1).astype(np.uint8)
    return Image.fromarray(out, 'RGBA'), keep


def zombie_outfit(col, P, T, UV, h, m, t, size, seed, is_shoes):
    # older, darker, stained
    col = col * 0.8
    n = fbm((size, size), 60, seed + 41)
    stains = np.clip((n - 0.55) * 3, 0, 1)
    col = mix(col, col * 0.55, stains * 0.6)
    # blood: down the chest from the collar, splashes
    nb = fbm((size, size), 25, seed + 43)
    chest = np.clip((h - 0.62) / 0.15, 0, 1) * np.clip((0.86 - h) / 0.05, 0, 1) * np.clip((m[..., 2] - 0.5) * 5, 0, 1)
    bw = np.clip(chest * (nb - 0.35) * 2.5 + np.clip((nb - 0.72) * 4, 0, 1) * 0.6, 0, 1) * t['blood']
    bcol = mix(np.broadcast_to(BLOOD_DRY, col.shape).copy(), np.broadcast_to(BLOOD, col.shape).copy(), n)
    col = mix(col, bcol * 0.9, np.clip(bw, 0, 0.92))
    keep = None
    if not is_shoes and t['tears'] > 0:
        # holes: smooth 3-D noise over the body; the frayed edge darkens first
        v = noise3(P[T].mean(1), 9.0, seed + 47)
        thr = 1 - t['tears'] * 0.55
        keep = v < thr
        # frayed edge: darken around the holes in texture space
        edge, _ = bake(T, UV, np.clip((v - (thr - 0.06)) / 0.06, 0, 1)[:, None], size)
        col = mix(col, col * 0.4, np.clip(edge[..., 0], 0, 1) * 0.8)
    return col, keep


# ---------- skin ----------
def ridged(shape, scale, seed, octaves=3):
    """Thin branching lines (vein / marbling network), 0..1."""
    v = np.zeros(shape, np.float32); a = 1.0; tot = 0
    for o in range(octaves):
        f = value_noise(shape, scale / (2 ** o), seed + o * 13)
        v += a * (1 - np.abs(f * 2 - 1)) ** 6; tot += a; a *= 0.55
    return np.clip(v / tot * 1.6, 0, 1)


def zombie_skin(rgb, t, seed, size, cover, pos, h, eye_d, mouthm, handm, head_y, H, P, n, nf, underm=None):
    """Dead skin: a bloodless base tone with blotchy variation, lividity pooled low and on the back,
    marbled veins, rot patches, slipped skin, sunken bruised eyes, dark crusted lips, torn wounds and
    bullet holes. All placed by body position, so nothing breaks at the texture seams."""
    decay = t['decay']
    lum = rgb @ np.array([0.299, 0.587, 0.114])
    ref = max(1.0, np.median(lum[cover]) if cover.any() else np.median(lum))
    target = hex_rgb(t['skin'])
    # base: the living skin's light/dark kept (pores, features), its colour moved to the dead tone;
    # a little of the original hue stays so faces don't all look alike
    tone = target[None, None, :] * np.clip(0.68 + 0.32 * lum / ref, 0.5, 1.15)[..., None]
    patch = fbm((size, size), 70, seed + 63)
    tone = tone * (0.88 + 0.24 * n)[..., None]
    tone = mix(tone, tone * np.array([1.05, 1.02, 0.86]), np.clip((patch - 0.5) * 3, 0, 1) * 0.6)   # yellowed
    tone = mix(tone, tone * np.array([0.9, 0.95, 1.06]), np.clip((0.5 - patch) * 3, 0, 1) * 0.6)    # grey-blue
    rgb = mix(rgb, tone, np.full(lum.shape, 0.78 + 0.18 * decay))
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    face = np.clip((y - (head_y - 0.16)) / 0.03, 0, 1)
    body = 1 - face
    # lividity: purple-red blood settled in the lower and back parts
    liv = fbm((size, size), 24, seed + 65)
    low = np.clip((0.55 - h) / 0.25, 0, 1) + np.clip(-z / 0.08, 0, 1) * 0.8
    w = np.clip((liv - 0.42) * 2.5, 0, 1) * np.clip(low, 0, 1) * t.get('livor', 0.6)
    rgb = mix(rgb, rgb * np.array([0.78, 0.55, 0.68]) + np.array([12, 0, 10]), w * 0.8)
    # marbling: dark green-brown vein network, strongest on the chest, shoulders, neck and thighs
    veins = ridged((size, size), 40, seed + 67)
    where = np.clip((0.86 - h) / 0.08, 0, 1) * (0.4 + 0.6 * fbm((size, size), 60, seed + 69))
    rgb = mix(rgb, rgb * np.array([0.42, 0.47, 0.38]), veins * where * decay * 0.75)
    # face veins: finer and fainter, round the temples and neck
    rgb = mix(rgb, rgb * np.array([0.55, 0.55, 0.65]), ridged((size, size), 14, seed + 71) * face * decay * 0.35)
    # rot: dark green-black soft blotches, and slipped skin (paler patches with a dark raw rim)
    rot = fbm((size, size), 20, seed + 73)
    rw = np.clip((rot - 0.62) * 4, 0, 1) * decay * (0.5 + 0.5 * body)
    rgb = mix(rgb, np.array([46, 50, 34], float) * (0.8 + 0.4 * nf)[..., None], rw * 0.85)
    slip = fbm((size, size), 16, seed + 75)
    sl = np.clip((slip - 0.66) * 6, 0, 1) * decay * body
    rim = np.clip(1 - np.abs(slip - 0.66) / 0.02, 0, 1) * decay * body
    rgb = mix(rgb, rgb * np.array([1.12, 1.0, 0.96]) + np.array([14, 6, 6]), sl * 0.6)
    rgb = mix(rgb, np.array([70, 32, 28], float), rim * 0.6)
    # sunken, bruised eye sockets and a red-rimmed lid line
    sock = np.clip(1 - eye_d, 0, 1) ** 1.4
    rgb = mix(rgb, rgb * np.array([0.3, 0.22, 0.27]), sock * 0.9)
    rgb = mix(rgb, np.array([95, 35, 38], float), np.clip(1 - np.abs(eye_d - 0.42) / 0.06, 0, 1) * 0.35)
    # lips: dark, dried, pulled back; crusted old blood round the mouth and dribbled down the chin
    lips = np.clip(mouthm * 3 - 1.4, 0, 1)
    rgb = mix(rgb, np.array([48, 26, 30], float), lips * 0.9)
    my = head_y - 0.085
    crust = np.clip(mouthm ** 2 * 1.5, 0, 1) * np.clip((nf - 0.3) * 2.5, 0, 1)
    streaks = (np.sin(x / 0.0035 + nf * 5) > 0.6) * np.clip((my - y) / 0.004, 0, 1) * np.clip(1 - (my - y) / 0.075, 0, 1) \
        * np.clip(1 - np.abs(x) / 0.028, 0, 1) * (z > 0.03)
    rgb = mix(rgb, BLOOD_DRY * 0.8 * (0.7 + 0.3 * nf)[..., None], np.clip(crust + streaks * 0.8, 0, 1) * t['blood'] * 0.85)
    # wounds (placed in 3-D so they wrap round seams): torn ones with a bruised halo, a raw red ring,
    # yellowish fat at the edge and a dark wet hole; small bullet holes with a dark rim
    rng = np.random.default_rng(seed + 59)
    hv = P[:, 1] / H
    ok = np.where((hv > 0.25) & (P[:, 1] < head_y - 0.12) & (np.abs(P[:, 0]) < 0.36))[0]   # not the face or hands
    jag = fbm((size, size), 6, seed + 77)
    for i in range(int(t['wounds'])):
        if not len(ok): break
        ctr = P[ok[rng.integers(len(ok))]]
        bullet = i % 3 == 2
        r = rng.uniform(0.006, 0.01) if bullet else rng.uniform(0.018, 0.04)
        stretch = np.array([1.0, rng.uniform(0.6, 1.8), 1.0])           # some long gashes
        d = np.linalg.norm((pos - ctr) / stretch, axis=-1) / r * (0.75 + 0.5 * jag)
        halo = np.clip(1.9 - d, 0, 1) * 0.6
        rgb = mix(rgb, rgb * np.array([0.55, 0.42, 0.5]), halo)
        if not bullet:
            fat = np.clip(1 - np.abs(d - 1.15) * 5, 0, 1)
            rgb = mix(rgb, np.array([150, 128, 82], float), fat * 0.5)
        ring = np.clip(1 - np.abs(d - 1.0) * 3.5, 0, 1)
        rgb = mix(rgb, np.array([78, 20, 16], float) * (0.75 + 0.4 * jag)[..., None], ring * 0.8)
        core = np.clip((1.0 - d) * 3, 0, 1)
        rgb = mix(rgb, np.array([26, 6, 6], float) + np.array([40, 6, 4], float) * jag[..., None], core)
        # a run of blood down from it
        run = np.clip(1 - np.abs(x - ctr[0]) / (r * 0.6), 0, 1) * np.clip((ctr[1] - y) / 0.004, 0, 1) * np.clip(1 - (ctr[1] - y) / (r * 4), 0, 1) * (np.abs(z - ctr[2]) < r)
        rgb = mix(rgb, BLOOD_DRY, run * 0.7 * t['blood'])
    # scalp: grey, filthy, with old scabs (shows where the hair has fallen out)
    scalp = np.clip((y - (head_y + 0.01)) / 0.03, 0, 1)
    rgb = mix(rgb, rgb * 0.55 + MUD * 0.22, scalp * (0.55 + 0.35 * n))
    rgb = mix(rgb, np.array([60, 30, 26], float), scalp * np.clip((nf - 0.68) * 5, 0, 1) * 0.7)
    # hands: dirty nails and knuckles, grazed
    rgb = mix(rgb, rgb * 0.5 + MUD * 0.2, np.clip(handm * (nf - 0.3) * 2, 0, 1) * 0.7)
    # the body (not the face) is filthier and darker: it's been in the mud for months
    rgb = mix(rgb, rgb * 0.74 + MUD * 0.1, body * np.clip((0.84 - h) / 0.04, 0, 1) * (0.7 + 0.3 * n))
    # skin that was under the uniform (seen only through the tears): in the shadow of the cloth, filthy,
    # soaked in old blood. Without this it is lit like open skin and reads as a pale sticker on the chest.
    # Not every patch is flagged (some garments cover skin without deleting it), so all of the torso counts
    # when a tunic is worn. Bruised, filthy and bloodied rather than near-black: a whole sleeve torn away
    # read as a black sleeve when it was darkened to a third.
    u = np.clip(underm, 0, 1) if underm is not None else np.zeros_like(h)
    if t.get('tunic', True):
        # hips up to the base of the neck (measured down from the eyes, so it fits any height)
        torso = np.clip((h - 0.5) / 0.03, 0, 1) * np.clip(((head_y - 0.17) - y) / 0.02, 0, 1) * np.clip((0.19 - np.abs(x)) / 0.03, 0, 1)
        u = np.maximum(u, torso)
    if u.any():
        rgb = mix(rgb, rgb * np.array([0.6, 0.52, 0.58]) + MUD * 0.08, u * (0.75 + 0.25 * n))
        if t.get('tunic', True):   # torso skin is only ever seen through a hole in the tunic: deep in its shadow
            rgb = mix(rgb, rgb * np.array([0.5, 0.42, 0.44]), torso * (0.8 + 0.2 * n))
        rgb = mix(rgb, BLOOD_DRY * (0.6 + 0.5 * nf)[..., None], u * np.clip((liv - 0.35) * 2.2, 0, 1) * 0.55 * t['blood'])
    return rgb


def hair(im, R):
    """Zombie hair: thinned and patchy (fallen out in clumps), matted and dull."""
    t = settings(R)
    if t['kind'] != 'zombie' or not t.get('hair_loss', 0.4): return im
    a = np.asarray(im.convert('RGBA'), np.float32).copy()
    sz = a.shape[:2]
    loss = t.get('hair_loss', 0.4)
    patch = fbm(sz, sz[0] / 6, int(t['seed']) + 91)
    thin = value_noise(sz, 1.5, int(t['seed']) + 93)
    keep = (patch > loss * 0.55) & (thin > loss * 0.6)
    a[..., 3] *= keep
    a[..., :3] *= 0.7 + 0.3 * fbm(sz, 8, int(t['seed']) + 95)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')


# ---------- skin (soldier and zombie) ----------
def skin(im, p, R, H, eye_centres):
    t = settings(R); seed = int(t['seed'])
    size = 1024
    im = im.convert('RGB').resize((size, size), Image.LANCZOS)
    rgb = np.asarray(im, np.float32)
    P, T, UV = p['P'], p['T'], p['UV']
    c = P
    hgt = c[:, 1] / H
    # distance to the nearest eye (m), and is this the lower face (stubble) or a hand
    de = np.min([np.linalg.norm(c - e, axis=1) for e in eye_centres], axis=0) if eye_centres else np.full(len(T), 9.0)
    head_y = max(e[1] for e in eye_centres) if eye_centres else H * 0.93
    jaw = np.clip(((head_y - 0.045) - c[:, 1]) / 0.025, 0, 1) * np.clip((c[:, 1] - (head_y - 0.15)) / 0.02, 0, 1) * np.clip(c[:, 2] / 0.04 + 0.5, 0, 1)
    hand = np.clip((0.55 - hgt) / 0.05, 0, 1) * (np.abs(c[:, 0]) > 0.18)
    mouth = np.exp(-(((c[:, 1] - (head_y - 0.085)) / 0.02) ** 2)) * np.exp(-((c[:, 0] / 0.03) ** 2)) * (c[:, 2] > 0.05)
    under = p.get('under', np.zeros(len(c)))   # 1 = this skin was under the clothes (kept only to fill a tear)
    m, cover = kit.raster(T, UV, np.stack([np.clip(de / 0.06, 0, 1), jaw, hand, np.clip(hgt, 0, 1), mouth, c[:, 0], c[:, 1], c[:, 2], under], 1), size)
    eye_d, jawm, handm, h, mouthm = m[..., 0], m[..., 1], m[..., 2], m[..., 3], m[..., 4]
    pos = m[..., 5:8]
    n = fbm((size, size), 30, seed + 51)
    nf = fbm((size, size), 4, seed + 53)
    if t['kind'] == 'zombie':
        rgb = zombie_skin(rgb, t, seed, size, cover, pos, h, eye_d, mouthm, handm, head_y, H, P, n, nf, m[..., 8])
        grime = 0.75
    else:
        grime = t['grime']
        # the skin below the neck only shows where the tunic gapes at the collar: paint it as the grey-khaki
        # flannel shirt worn under it (so a gap reads as shirt, not a ragged edge of bare chest)
        py, px, pz = pos[..., 1], pos[..., 0], pos[..., 2]
        chest = np.clip(((head_y - 0.185) - py) / 0.012, 0, 1) * (py > head_y - 0.45) * (np.abs(px) < 0.16) * cover
        if chest.any():
            sh = hex_rgb(t.get('shirt_under', '#6e6754'))[None, None, :] * (0.78 + 0.3 * wool((size, size), seed + 81))[..., None]
            rgb = mix(rgb, sh, chest)
        wx = t['weather']
        if wx > 0:
            # tired eyes: a soft shadow round the sockets, heavier underneath
            py = pos[..., 1]; pz = pos[..., 2]
            ring = np.exp(-((eye_d - 0.55) / 0.3) ** 2) * (1 + 0.6 * (py < head_y - 0.005)) * cover
            rgb = mix(rgb, rgb * np.array([0.7, 0.66, 0.7]), np.clip(ring * wx * 0.45, 0, 0.6))
            # wind and cold: ruddy cheeks and nose on the front of the face
            front = np.clip((pz - 0.04) / 0.03, 0, 1) * np.clip((py - (head_y - 0.1)) / 0.02, 0, 1) * np.clip(((head_y + 0.01) - py) / 0.02, 0, 1)
            ruddy = front * np.clip(eye_d - 0.6, 0, 1)
            rgb = mix(rgb, rgb * np.array([1.08, 0.9, 0.86]), np.clip(ruddy * wx * 0.6, 0, 0.5))
        # stubble / short beard on the jaw
        if t['stubble'] > 0:
            # a few days' growth: a soft blue-grey shadow plus fine dark whisker dots (not blotches)
            st = min(1, t['stubble']); jm = np.clip(jawm, 0, 1) ** 0.8
            rgb = mix(rgb, rgb * np.array([0.72, 0.72, 0.76]), jm * st * 0.55)
            dots = np.random.default_rng(seed + 61).random((size, size)).astype(np.float32)
            dots = np.asarray(Image.fromarray((dots * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)), np.float32) / 255
            hair = np.clip((dots - 0.5) * 8, 0, 1) * jm
            rgb = mix(rgb, rgb * 0.4 + np.array([14, 12, 11]), hair * st * 0.7)
    # dirt and sweat: patchy darkening, more on hands
    d = np.clip((n - 0.45) * 2, 0, 1) * grime * 0.45 + handm * grime * 0.35 * np.clip(nf * 1.5, 0, 1)
    rgb = mix(rgb, rgb * 0.55 + MUD * 0.25, np.clip(d, 0, 0.8))
    # [main chat hook] fine anatomy per body part (nails, knuckles, veins, neck...): anatomy.py
    import anatomy
    rgb, relief = anatomy.paint(rgb, p, R, H, eye_centres, t, size)
    out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    out.info['anat_relief'] = relief       # raised veins / cut creases, read by mh_body.skin_detail_normal
    return out


def eyes(im, R):
    """Zombie eyes: milky, clouded."""
    t = settings(R)
    if t['kind'] != 'zombie': return im
    a = np.asarray(im.convert('RGBA'), np.float32)
    lum = a[..., :3] @ np.array([0.299, 0.587, 0.114])
    milky = np.stack([lum * 0.5 + 110, lum * 0.5 + 108, lum * 0.45 + 92], -1)
    a[..., :3] = mix(a[..., :3], milky, np.full(lum.shape, 0.8))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')


def combine_normals(path, relief):
    """The garment's own normal map (folds, seams) with the kit's relief laid over it (whiteout blend)."""
    if relief is None: return Image.open(path).convert('RGB')
    size = relief.shape[0]
    if path:
        a = np.asarray(Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 127.5 - 1
    else:
        a = np.zeros((size, size, 3), np.float32); a[..., 2] = 1
    n = np.stack([a[..., 0] + relief[..., 0], a[..., 1] + relief[..., 1], a[..., 2] * relief[..., 2]], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    return Image.fromarray(np.clip((n + 1) * 127.5, 0, 255).astype(np.uint8))
