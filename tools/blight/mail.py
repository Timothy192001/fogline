#!/usr/bin/env python3
# Step 50: riveted mail (European 4-in-1) as textures, not ring geometry. Writes tools/blight/src-textures/mail/
# {diff,nor_gl,arm}.jpg for textures.mjs (set `mail`):
#   diff  steel colour: bright polished ring tops, darker flanks, rust brown in the crevices where rings cross
#   nor   the rings' height field (each ring a tilted wire torus seen from the front, tilt alternating per row,
#         a domed rivet where each ring's ends overlap)
#   arm   R occlusion (crevices), G roughness (tops polished 0.22, rust 0.85), B coverage: 1 on wire, 0 in the gaps
#         (the shader uses it as the alpha mask so the cloth under the mail shows through)
# Everything is made here (original, no source images). Run: python3 tools/blight/mail.py
import os, numpy as np
from PIL import Image

# ---- Tim: tune here ----
SIZE = 1024             # px per tile
D = 0.009               # ring outer diameter (m), 8-10 mm riveted mail
WIRE = 0.0013           # wire thickness (m)
COLS, ROWS = 8, 16      # rings across / down one tile (whole periods: seamless)
PX = D * 0.73           # spacing of rings in a row (m)
PY = D * 0.38           # spacing of rows (m); odd rows shift half a ring
TILT = 0.72             # ring height / width as seen (the ring leans over its neighbours)
RIVET = 0.0007          # rivet head radius (m)
RUST = 0.55             # rust in the crevices (0..1)
SEED = 50
# ------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'src-textures', 'mail')
W, H = COLS * PX, ROWS * PY  # tile size in metres
print(f'mail tile {W*100:.2f} x {H*100:.2f} cm')

rng = np.random.default_rng(SEED)
y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
x = (x + 0.5) / SIZE * W
y = (y + 0.5) / SIZE * H
height = np.full(x.shape, -1.0, np.float32)
cover = np.zeros(x.shape, np.float32)
ring_id = np.zeros(x.shape, np.int32)
R = D / 2 - WIRE / 2  # centre-line radius
for row in range(-2, ROWS + 2):
    for col in range(-2, COLS + 2):
        cx = (col + 0.5 * (row & 1) + 0.25) * PX
        cy = (row + 0.5) * PY
        sgn = 1 if row % 2 == 0 else -1  # rows lean opposite ways
        jitter = rng.normal(0, 0.03)
        for wx in (-W, 0, W):
            for wy in (-H, 0, H):
                dx = x - (cx + wx); dy = (y - (cy + wy)) / TILT
                near = (np.abs(dx) < D) & (np.abs(dy) < D)
                if not near.any(): continue
                r = np.hypot(dx[near], dy[near])
                d = np.abs(r - R) / (WIRE / 2)  # 0 on the wire centre-line, 1 at its edge
                on = d < 1
                prof = np.sqrt(np.clip(1 - d * d, 0, 1)) * WIRE / 2
                # the tilt: one side of the ring rides higher (over the next ring), sides alternate by row
                lean = sgn * dy[near] / R * WIRE * 0.9
                # rivet: a dome where the ends overlap (on the ring's right side)
                rv = np.hypot(dx[near] - R * 0.98, dy[near] * TILT) / RIVET
                rivet = np.where(rv < 1, np.sqrt(np.clip(1 - rv * rv, 0, 1)) * RIVET * 0.8, 0)
                h = np.where(on | (rivet > 0), prof + lean + rivet + jitter * 1e-4, -1)
                cur = height[near]
                better = h > cur
                height[near] = np.where(better, h, cur)
                cover[near] = np.maximum(cover[near], np.where(on | (rivet > 0), np.clip((1 - d) * 3, 0, 1), 0))
                rid = ring_id[near]; ring_id[near] = np.where(better, (row * 131 + col * 7) & 255, rid)

hm = np.where(height > -1, height, np.nan)
lo, hi = np.nanmin(hm), np.nanmax(hm)
hn = np.where(height > -1, (height - lo) / (hi - lo), 0).astype(np.float32)  # 0 deep .. 1 top

# normal from height (OpenGL +Y); the gaps are cut by the mask, keep them flat
gy, gx = np.gradient(np.where(height > -1, height, lo).astype(np.float32), H / SIZE, W / SIZE)
n = np.stack([-gx, gy, np.ones_like(gx)], -1)
n /= np.linalg.norm(n, axis=-1, keepdims=True)

# crevices: the low parts of a ring (where the next ring passes over it) and next to the gaps
crev = np.clip(1 - hn * 1.6, 0, 1) * (cover > 0)
ao = np.clip(1 - crev * 0.7, 0, 1)
noise = rng.random((SIZE // 16, SIZE // 16)).astype(np.float32)
noise = np.asarray(Image.fromarray((noise * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC), np.float32) / 255
rust = np.clip(crev * RUST * (0.6 + 0.8 * noise), 0, 1)
steel = np.array([0.56, 0.57, 0.58], np.float32)
rustc = np.array([0.36, 0.17, 0.07], np.float32)
var = (0.92 + 0.16 * (ring_id / 255.0))[..., None]
col = steel * var * (0.75 + 0.35 * hn[..., None])
col = col * (1 - rust[..., None]) + rustc * rust[..., None]
col = np.where(cover[..., None] > 0, col, steel * 0.25)
rough = np.clip(0.22 + 0.25 * (1 - hn) + rust * 0.6, 0, 1)

os.makedirs(OUT, exist_ok=True)
save = lambda a, p: Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, p), quality=95)
save(col, 'diff.jpg')
save(n * 0.5 + 0.5, 'nor_gl.jpg')
save(np.stack([ao, rough, np.clip(cover, 0, 1)], -1), 'arm.jpg')
with open(os.path.join(OUT, 'tile.txt'), 'w') as f: f.write(f'{W:.5f} {H:.5f}\n')
print('mail written', OUT)
