#!/usr/bin/env python3
# Step 47: fabric library sources. Turns the Poly Haven CC0 cloth scans in tools/blight/src-textures/<scan>/ into
# tiling fabric sets tools/blight/src-textures/fab_<name>/{diff,nor_gl,arm}.jpg, which textures.mjs then ships:
#   - colour becomes neutral grey weave detail (mean 128), so one set serves every dye: the game tints it
#     (src/blight/fabric.ts FABRICS: undyed / bleached linen, madder, woad, walnut wool ...)
#   - quilted gambeson (diamond and vertical channels) is made here from the linen scan: puffed padding between
#     stitched channels, as height -> normal, with occlusion in the stitch lines.
# Run: python3 tools/blight/fabrics.py   (then node tools/blight/textures.mjs fab_linen fab_wool ...)
import os, numpy as np
from PIL import Image

# ---- Tim: tune here ----
SCANS = {'linen': 'linen', 'wool': 'wool', 'felt': 'felt', 'hessian': 'hessian'}  # fab name -> scan folder
# Step 49: leather (Poly Haven brown_leather); its ORM blue channel (unused: leather has no metal) carries a crack
# network the shader shows only where the leather bends (src/blight/leather.ts)
CRACKS = {'cells': 90, 'width': 0.06, 'keep': 0.55, 'seed': 49}
SIZE = 2048                    # working size (px) of one tile; the scans are ~27 cm across
QUILT = {
  'cells': 4,                  # quilting cells across one tile (27 cm / 4 ~ 7 cm, typical padded jack spacing)
  'puff': 6.0,                 # height of the padding between stitch lines (normal strength)
  'stitch_w': 0.035,           # stitch channel width (share of a cell)
  'stitch_ao': 0.55,           # occlusion at the bottom of a stitch line
  'dash': 22,                  # stitches per cell edge (running stitch dashes)
}
# ------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'src-textures')

def load(p, mode='RGB'):
    im = Image.open(p).convert(mode)
    w, h = im.size; s = min(w, h)
    return np.asarray(im.crop((0, 0, s, s)).resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32) / 255.0

def save(a, p):
    Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(p, quality=95)

def neutral(rgb):
    """Weave detail as grey with mean 0.5: the tint gives the colour."""
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    g = np.clip(lum / max(lum.mean(), 1e-3) * 0.5, 0, 1)
    return np.repeat(g[..., None], 3, axis=2)

def quilt_height(kind):
    n = QUILT['cells']
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32) / SIZE * n
    if kind == 'diamond':
        u, v = x + y, x - y  # two diagonal stitch families (whole periods across the tile: seamless)
        du = np.abs(np.mod(u, 1) - 0.5) * 2  # 1 at the stitch line, 0 mid-cell
        dv = np.abs(np.mod(v, 1) - 0.5) * 2
        d = np.maximum(du, dv)
        along = np.where(du > dv, v, u)
        h = np.sqrt(np.clip((1 - du ** 2) * (1 - dv ** 2), 0, 1))  # a soft pillow per diamond, 0 at the stitches
    else:
        d = np.abs(np.mod(x, 1) - 0.5) * 2
        along = y
        h = np.sqrt(np.clip(1 - d ** 2, 0, 1))  # rounded tube between channels
    w = QUILT['stitch_w']
    line = np.clip((d - (1 - w * 2)) / (w * 2), 0, 1)  # 0..1 inside the stitch channel
    dash = (np.mod(along * QUILT['dash'], 1) < 0.6).astype(np.float32)
    return h, line, line * dash

def height_to_normal(h, strength):
    gy, gx = np.gradient(h)
    n = np.stack([-gx * strength * SIZE / 256, gy * strength * SIZE / 256, np.ones_like(h)], axis=-1)  # OpenGL +Y
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def blend_normals(a, b):
    """Reoriented normal mapping: detail b on top of base a (both unit, tangent space)."""
    t = a + np.array([0, 0, 1], dtype=np.float32); u = b * np.array([-1, -1, 1], dtype=np.float32)
    r = t * (t * u).sum(-1, keepdims=True) / t[..., 2:3] - u
    return r / np.linalg.norm(r, axis=-1, keepdims=True)

def write(name, diff, nor, arm):
    d = os.path.join(SRC, 'fab_' + name); os.makedirs(d, exist_ok=True)
    save(diff, os.path.join(d, 'diff.jpg')); save(nor * 0.5 + 0.5, os.path.join(d, 'nor_gl.jpg')); save(arm, os.path.join(d, 'arm.jpg'))
    print('fab_' + name)

for name, scan in SCANS.items():
    s = os.path.join(SRC, scan)
    if not os.path.exists(os.path.join(s, 'diff.jpg')): raise SystemExit(f'{s}: run node tools/blight/fetch-textures.mjs first')
    write(name, neutral(load(os.path.join(s, 'diff.jpg'))), load(os.path.join(s, 'nor_gl.jpg')) * 2 - 1, load(os.path.join(s, 'arm.jpg')))

# quilted gambeson on the linen weave
s = os.path.join(SRC, 'linen')
base_d, base_n, base_a = neutral(load(os.path.join(s, 'diff.jpg'))), load(os.path.join(s, 'nor_gl.jpg')) * 2 - 1, load(os.path.join(s, 'arm.jpg'))
for kind in ('diamond', 'vertical'):
    h, line, stitch = quilt_height(kind)
    nor = blend_normals(height_to_normal(h, QUILT['puff']), base_n)
    ao = base_a[..., 0] * (1 - QUILT['stitch_ao'] * line) * (0.82 + 0.18 * h)
    diff = base_d * (0.9 + 0.1 * h)[..., None] * (1 - 0.25 * stitch)[..., None]
    arm = np.stack([ao, np.clip(base_a[..., 1] + 0.05 * line, 0, 1), np.zeros_like(ao)], axis=-1)
    write('gambeson_' + kind[0], diff, nor, arm)

# ---- Step 49: leather, with a fine crack network in the ORM blue channel ----
def cracks():
    n, rng = CRACKS['cells'], np.random.default_rng(CRACKS['seed'])
    pts = rng.random((n, n, 2)).astype(np.float32)
    keep = rng.random((n, n)) < CRACKS['keep']
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32) / SIZE * n
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    f1 = np.full(x.shape, 9.0, np.float32); f2 = f1.copy(); k1 = np.zeros(x.shape, bool)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx, cy = (ix + ox) % n, (iy + oy) % n
            px = ix + ox + pts[cy, cx, 0]; py = iy + oy + pts[cy, cx, 1]
            d = np.hypot(px - x, py - y)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d)); k1 = np.where(closer, keep[cy, cx], k1); f1 = np.where(closer, d, f1)
    edge = np.clip(1 - (f2 - f1) / CRACKS['width'], 0, 1) ** 2
    return edge * k1  # only some cells' borders crack: a broken network, not a grid

s = os.path.join(SRC, 'leather')
if os.path.exists(os.path.join(s, 'diff.jpg')):
    arm = load(os.path.join(s, 'arm.jpg')); arm[..., 2] = cracks()
    write('leather', neutral(load(os.path.join(s, 'diff.jpg'))), load(os.path.join(s, 'nor_gl.jpg')) * 2 - 1, arm)
