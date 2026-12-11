# Blighthold's medieval painters for the forge (opt-in: a recipe with "style": "blight").
#
# mh_body.py imports this module in place of trench.py for Blighthold recipes; WW1 recipes never load it, so
# their output is unchanged. The painting machinery (cloth shading, mud, grime, weather, dead skin, wounds, eyes,
# hair) is trench.py's; this module supplies medieval settings and adds a few medieval finishes on top:
#
#   clothes:  natural-dyed wool and linen (undyed, walnut brown, madder red, woad blue, weld yellow, lichen green,
#             greys), a leather belt and nothing else of the WW1 kit (no pockets, webbing, pouches, haversack).
#   legs:     wool hose with leg wraps (wound strips) in the hose colour, from ankle to below the knee.
#   shoes:    turnshoes / boots in dark or tan leather.
#   people:   weather and soot from hearth smoke; the dead keep trench's decay, tears, wounds and blood.
#
# Recipe settings under "blight" (all optional, see DEFAULT). Any trench setting can also be given there.
import trench
from trench import *  # noqa: F401,F403  (the same painter functions mh_body calls)
from recipe import R

# natural-dye palette (named so recipes stay readable)
DYES = {
    'undyed': '#8a7d66', 'linen': '#b9ad93', 'walnut': '#5a4330', 'madder': '#6a2a20', 'madder_faded': '#7a4034',
    'woad': '#3d4f66', 'woad_faded': '#5e6c7c', 'weld': '#a08a3e', 'lichen': '#5f6447', 'grey': '#6b6a63',
    'black': '#2c2a28', 'russet': '#6e4a33',
}
LEATHER = {'dark': '#2a1f17', 'tan': '#5b3f28', 'worn': '#4a3a2c'}

DEFAULT = {
    'kind': 'villager',       # villager | watch | dead (dead = trench's zombie painting)
    'cloth': 'undyed',        # main garment (tunic / gown): a DYES name or #hex
    'hose': 'walnut',         # legs and leg wraps
    'shoes': 'dark',          # LEATHER name or #hex
    'mud': 0.35,              # village lanes, not trenches
    'grime': 0.3,
    'soot': 0.2,              # hearth smoke on face and hands (adds to grime)
    'weather': 0.5,
    'stubble': 0.0,
    'undershirt': 'linen',    # the shirt that shows at the collar
    'scars': [],              # e.g. ["cheek_l", "brow_r"]: SCAR_PLACES, healed pale lines on the face
    'teeth': {},              # e.g. {"missing": ["upper_left_2"], "yellow": 0.5}: used by the mouth step (38)
    'seed': 1,
    # dead only (trench's names)
    'skin': '#8a8a78', 'decay': 0.6, 'tears': 0.3, 'wounds': 5, 'blood': 0.5,
}


def colour(v, table):
    return table.get(v, v)


def to_trench(b):
    """Blighthold settings -> the trench settings the shared painters read."""
    t = dict(b)
    t['kind'] = 'zombie' if b['kind'] == 'dead' else 'soldier'
    if b['kind'] != 'dead':  # trench tears any garment with tears > 0: the living wear whole clothes
        t['tears'] = 0; t['wounds'] = 0; t['blood'] = 0
    t['uniform'] = colour(b['cloth'], DYES)
    t['puttees'] = colour(b['hose'], DYES)       # trench's wrapped strips = medieval leg wraps
    t['boots'] = colour(b['shoes'], LEATHER)
    t['grime'] = min(1.0, b['grime'] + b['soot'] * 0.6)
    # no WW1 kit: plain garment, just a leather belt
    for k in ('tunic', 'pouches', 'braces', 'haversack', 'bottle', 'bayonet', 'tool'):
        t[k] = False
    t['webbing'] = 'none'
    t['belt'] = b.get('belt', True)
    t['shirt_under'] = colour(b.get('undershirt', 'linen'), DYES)  # what shows at the collar: a linen shirt, not WW1 flannel
    return t


def settings_blight(recipe):
    b = dict(DEFAULT); b.update(recipe.get('blight') or {}); return b


# The shared painters read recipe['trench'] through trench.settings(R): fill it from the Blighthold settings
# once, when this module is loaded for a Blighthold recipe.
if R.get('style') == 'blight':
    R['trench'] = to_trench(settings_blight(R))


# ---------- scars ----------
# Healed cuts on the face: a pale, slightly pink line with a darker rim, placed relative to the eyes.
# Each place: start and end offsets (metres) from the midpoint between the eyes (x right of the figure, y up, z out).
# Only x and y are used: the line is projected onto the front of the face (skin within SCAR_DEPTH behind the eyes).
SCAR_PLACES = {
    'cheek_l': ((0.030, -0.020, 0.010), (0.045, -0.060, 0.000)),
    'cheek_r': ((-0.030, -0.020, 0.010), (-0.045, -0.060, 0.000)),
    'brow_l': ((0.020, 0.030, 0.020), (0.040, 0.000, 0.012)),
    'brow_r': ((-0.020, 0.030, 0.020), (-0.040, 0.000, 0.012)),
    'chin': ((-0.010, -0.105, 0.010), (0.012, -0.125, 0.004)),
    'lip': ((0.010, -0.070, 0.022), (0.014, -0.090, 0.020)),
    'forehead': ((-0.030, 0.060, 0.012), (0.020, 0.075, 0.014)),
    'nose': ((-0.006, -0.010, 0.035), (0.008, -0.030, 0.040)),
}
SCAR_WIDTH = 0.0026   # half-width of the pale line (m)
SCAR_RIM = 0.0060     # how far the darker, puckered rim reaches
SCAR_DEPTH = 0.04     # front of the head: skin no further than this behind the eyes (keeps the ears and the back clean)


def seg_dist(P, a, b):
    """Distance from points P (..., k) to the segment a-b (k-vectors)."""
    ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - (a + t[..., None] * ab), axis=-1)


# Skin is painted at SKIN_SIZE (mh_body reads it): trench's painters work at 1024; their change to the skin colour
# is carried onto the full 2048 MakeHuman source (detail transfer), so the 2k set keeps the source's real detail.
SKIN_SIZE = 2048
TRANSFER_MAX = 3.0   # cap on how much a painted pixel may brighten its source pixel (keeps dark source specks sane)


def transfer(src, painted):
    """Apply the 1024 painted change to the full-size source: src * upsampled(painted / src at 1024)."""
    size = src.size[0]
    s_lo = np.asarray(src.resize(painted.size, Image.LANCZOS), np.float32)
    ratio = np.clip(np.asarray(painted, np.float32) / np.maximum(s_lo, 6.0), 0, TRANSFER_MAX)
    up = np.stack([np.asarray(Image.fromarray(ratio[..., c], 'F').resize((size, size), Image.BILINEAR)) for c in range(3)], -1)
    return np.clip(np.asarray(src, np.float32) * up, 0, 255)


def skin(im, p, R, H, eye_centres):
    out = trench.skin(im, p, R, H, eye_centres)
    src = im.convert('RGB')
    if src.size[0] < SKIN_SIZE: src = src.resize((SKIN_SIZE, SKIN_SIZE), Image.LANCZOS)
    elif src.size[0] > SKIN_SIZE: src = src.resize((SKIN_SIZE, SKIN_SIZE), Image.LANCZOS)
    rgb = transfer(src, out)
    relief = out.info.get('anat_relief')
    if relief is not None:  # mh_body.skin_detail_normal reads it at the texture's size
        relief = np.asarray(Image.fromarray(relief.astype(np.float32), 'F').resize((SKIN_SIZE, SKIN_SIZE), Image.BILINEAR))
    places = (R.get('blight') or {}).get('scars') or []
    if places and eye_centres:
        import kit
        size = SKIN_SIZE
        m, cover = kit.raster(p['T'], p['UV'], p['P'], size)
        mid = np.mean(eye_centres, axis=0)
        for name in places:
            a, b = ((mid + np.array(o))[:2] for o in SCAR_PLACES[name])
            front = cover & (m[..., 2] > mid[2] - SCAR_DEPTH) & (m[..., 1] > mid[1] - 0.16) & (m[..., 1] < mid[1] + 0.12)
            d = seg_dist(m[..., :2], a, b)
            d[~front] = 1
            line = np.clip(1 - d / SCAR_WIDTH, 0, 1)
            rim = np.clip(1 - d / SCAR_RIM, 0, 1) - line
            rgb = mix(rgb, rgb * np.array([0.72, 0.62, 0.62]), np.clip(rim, 0, 1) * 0.75)
            # scar tissue: lighter and pinker than the skin around it, by about the same step on any skin tone
            pale = np.minimum(rgb * np.array([1.4, 1.3, 1.3]) + 15, rgb * 0.4 + np.array([232, 196, 186]) * 0.62)
            rgb = mix(rgb, pale, np.clip(line * 1.4, 0, 0.95))
    res = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    res.info.update(out.info)
    if relief is not None: res.info['anat_relief'] = relief
    return res
