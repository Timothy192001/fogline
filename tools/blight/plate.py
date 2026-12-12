#!/usr/bin/env python3
# Step 51: plate and steel. Original textures made by code (no source images), two sets for textures.mjs:
#   plate  forged steel: col faint warm/cool variation; nrm faint hammer marks (overlapping shallow dimples of a
#          round-faced hammer); ORM R occlusion, G roughness (uneven polish: rubbed bright patches, duller in the
#          dents), B the rust field (where rust starts first: low values = in the dents and pits, used as a threshold)
#   rust   the rust itself: col orange bloom to dark brown scale; nrm deep pits and lifted flakes; ORM rough, B = flake
#          mask (raised flakes the shader shows only at the heaviest rust stage)
# Run: python3 tools/blight/plate.py   (then node tools/blight/textures.mjs plate rust)
import os, numpy as np
from PIL import Image

# ---- Tim: tune here ----
SIZE = 1024
TILE = 0.3            # m per repeat (src/blight/plate.ts PLATE.tile must match)
DENTS = 900           # hammer marks per tile
DENT_R = (0.006, 0.016)  # m, radius range of a hammer mark
DENT_DEPTH = 0.6      # relative
PITS = 2600           # rust pits per tile
FLAKES = 140          # flakes per tile
SEED = 51
# ------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'src-textures')
rng = np.random.default_rng(SEED)
yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32) / SIZE  # 0..1 over the tile

def blur(a, r):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    from PIL import ImageFilter
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255

def fbm(octaves=5, base=4):
    out = np.zeros((SIZE, SIZE), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        n = base * 2 ** o
        g = rng.random((n, n)).astype(np.float32)
        # tileable: resize a 3x3 tiling and keep the middle (the cubic filter wraps across the tile edge)
        g3 = np.tile(g, (3, 3))
        g = np.asarray(Image.fromarray(g3).resize((SIZE * 3, SIZE * 3), Image.BICUBIC), np.float32)[SIZE:2 * SIZE, SIZE:2 * SIZE]
        out += g * amp; tot += amp; amp *= 0.5
    out /= tot
    return (out - out.min()) / (out.max() - out.min())

def dimples(n, rmin, rmax, depth, sign=-1):
    h = np.zeros((SIZE, SIZE), np.float32)
    for _ in range(n):
        cx, cy = rng.random(2); r = rng.uniform(rmin, rmax) / TILE
        d = rng.uniform(0.4, 1.0) * depth
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                x0, y0 = cx + ox, cy + oy
                if x0 + r < 0 or x0 - r > 1 or y0 + r < 0 or y0 - r > 1: continue
                i0, i1 = max(0, int((y0 - r) * SIZE)), min(SIZE, int((y0 + r) * SIZE) + 1)
                j0, j1 = max(0, int((x0 - r) * SIZE)), min(SIZE, int((x0 + r) * SIZE) + 1)
                if i0 >= i1 or j0 >= j1: continue
                dx = xx[i0:i1, j0:j1] - x0; dy = yy[i0:i1, j0:j1] - y0
                q = np.clip(1 - (dx * dx + dy * dy) / (r * r), 0, 1)
                h[i0:i1, j0:j1] += sign * d * q * q  # a smooth round dent
    return h

def normal(h, strength):
    gy, gx = np.gradient(h)
    n = np.stack([-gx * strength, gy * strength, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def save(a, d, p):
    os.makedirs(os.path.join(SRC, d), exist_ok=True)
    Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(SRC, d, p), quality=95)

# ---- plate ----
dent = dimples(DENTS, *DENT_R, DENT_DEPTH)
dent = dent - dent.min(); dent /= dent.max()  # 0 deepest .. 1 flat
big = fbm(4, 3)
fine = fbm(3, 64)
h = dent * 0.85 + fine * 0.15
nrm = normal(h, 9.0)  # faint: a planished plate, the marks only show in a raking light
rub = np.clip((big - 0.45) * 2.5, 0, 1)                      # rubbed bright patches
rough = np.clip(0.34 - 0.16 * rub + 0.16 * (1 - dent) + 0.06 * fine, 0.12, 0.7)
ao = np.clip(0.75 + 0.25 * dent, 0, 1)
field = np.clip(0.55 * dent + 0.45 * fbm(5, 6), 0, 1)       # rust starts in the dents and in patches
col = np.stack([np.full_like(h, 0.62), np.full_like(h, 0.62), np.full_like(h, 0.63)], -1)
col *= (0.92 + 0.12 * big)[..., None]
col[..., 0] *= 1 + 0.03 * (fine - 0.5); col[..., 2] *= 1 - 0.03 * (fine - 0.5)
save(col, 'plate', 'diff.jpg'); save(nrm * 0.5 + 0.5, 'plate', 'nor_gl.jpg'); save(np.stack([ao, rough, field], -1), 'plate', 'arm.jpg')

# ---- rust ----
pits = dimples(PITS, 0.0006, 0.0025, 1.0)
pits = (pits - pits.min()) / (pits.max() - pits.min())
flake = np.zeros((SIZE, SIZE), np.float32)
for _ in range(FLAKES):
    cx, cy = rng.random(2); r = rng.uniform(0.006, 0.02) / TILE
    a = rng.uniform(0, np.pi)
    dx = (xx - cx + 0.5) % 1 - 0.5; dy = (yy - cy + 0.5) % 1 - 0.5
    u = dx * np.cos(a) + dy * np.sin(a); v = -dx * np.sin(a) + dy * np.cos(a)
    ang = np.arctan2(v, u); rr = r * (0.7 + 0.3 * np.sin(ang * 5 + rng.uniform(0, 6)))
    flake = np.maximum(flake, (np.hypot(u, v * 1.4) < rr).astype(np.float32))
grain = fbm(4, 48)
rh = pits * 0.6 + grain * 0.2 + flake * 0.35
rnrm = normal(rh, 30.0)
bloom = np.array([0.55, 0.27, 0.10], np.float32); deep = np.array([0.22, 0.09, 0.04], np.float32)
t = np.clip(1 - pits * 0.9 + 0.3 * (grain - 0.5), 0, 1)[..., None]
rcol = bloom * (1 - t) + deep * t
rcol = rcol * (1 - 0.25 * flake[..., None]) + np.array([0.42, 0.2, 0.08]) * 0.25 * flake[..., None]
rrough = np.clip(0.82 + 0.12 * grain, 0, 1)
rao = np.clip(0.6 + 0.4 * pits, 0, 1)
save(rcol, 'rust', 'diff.jpg'); save(rnrm * 0.5 + 0.5, 'rust', 'nor_gl.jpg'); save(np.stack([rao, rrough, flake], -1), 'rust', 'arm.jpg')
print('plate and rust written')
