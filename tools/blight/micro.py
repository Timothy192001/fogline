#!/usr/bin/env python3
"""Blighthold skin micro detail (Step 31): one tiling 512 px height map, procedural (no outside art).
R: pores (dips, varied size), G: fine cross-hatch skin lines (back of the hand), B: fine creases (knuckles).
0.5 = flat. Tiles seamlessly (everything is built on the torus). Usage: python3 tools/blight/micro.py [out.png]"""
import sys
import numpy as np
from PIL import Image

# ---- tuning ----
SIZE = 512
SEED = 31
PORES = 2600            # pores per tile (the tile covers ~2.5 cm of skin)
PORE_R = (1.4, 3.2)     # pore radius in px (min, max)
LINE_FREQ = (22, 17)    # cross-hatch line counts across the tile (two directions)
LINE_ANGLES = (0.35, -0.85)  # radians
CREASES = 140           # short fine creases
# ----------------

rng = np.random.default_rng(SEED)
y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)


def blur_wrap(a, r):
    """Box blur 3 times on the torus (about gaussian)."""
    for _ in range(3):
        for ax in (0, 1):
            acc = np.zeros_like(a)
            for d in range(-r, r + 1):
                acc += np.roll(a, d, axis=ax)
            a = acc / (2 * r + 1)
    return a


def value_noise(cells):
    g = rng.random((cells, cells)).astype(np.float32)
    u, v = x / SIZE * cells, y / SIZE * cells
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b = g[j % cells, i % cells], g[j % cells, (i + 1) % cells]
    c, d = g[(j + 1) % cells, i % cells], g[(j + 1) % cells, (i + 1) % cells]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv


# pores: gaussian dips at random points, with a tiny raised rim
pores = np.zeros((SIZE, SIZE), np.float32)
for _ in range(PORES):
    cx, cy = rng.random(2) * SIZE
    r = rng.uniform(*PORE_R)
    dx = (x - cx + SIZE / 2) % SIZE - SIZE / 2
    dy = (y - cy + SIZE / 2) % SIZE - SIZE / 2
    m = (np.abs(dx) < r * 3) & (np.abs(dy) < r * 3)
    d2 = (dx[m] ** 2 + dy[m] ** 2) / (r * r)
    pores[m] += -np.exp(-d2 * 1.6) + 0.18 * np.exp(-(np.sqrt(d2) - 1.4) ** 2 * 3)
pores = pores * (0.75 + 0.5 * value_noise(8)) + (value_noise(64) - 0.5) * 0.25

# cross-hatch lines: two sets of thin grooves, warped, broken up by noise
warp = (value_noise(6) - 0.5) * 18
lines = np.zeros_like(pores)
for f, a in zip(LINE_FREQ, LINE_ANGLES):
    # integer frequency along each axis keeps it tiling
    kx, ky = round(f * np.cos(a)), round(f * np.sin(a))
    ph = 2 * np.pi * (kx * (x + warp) + ky * (y - warp)) / SIZE
    lines -= np.clip(np.cos(ph), 0.75, 1) - 0.75
lines = lines * 4 * (0.4 + 0.6 * value_noise(12)) + (value_noise(48) - 0.5) * 0.2

# creases: short curved grooves
creases = np.zeros_like(pores)
for _ in range(CREASES):
    cx, cy = rng.random(2) * SIZE
    ang, ln, bend = rng.uniform(0, np.pi), rng.uniform(10, 40), rng.uniform(-0.02, 0.02)
    dx = (x - cx + SIZE / 2) % SIZE - SIZE / 2
    dy = (y - cy + SIZE / 2) % SIZE - SIZE / 2
    u = dx * np.cos(ang) + dy * np.sin(ang)
    v = -dx * np.sin(ang) + dy * np.cos(ang) - bend * u * u
    m = (np.abs(u) < ln) & (np.abs(v) < 4)
    creases[m] -= np.exp(-v[m] ** 2 * 0.9) * (1 - (u[m] / ln) ** 2)
creases = blur_wrap(creases, 1) + (value_noise(32) - 0.5) * 0.15


def norm(a):
    a = a - a.mean()
    return np.clip(0.5 + a / (np.abs(a).max() + 1e-6) * 0.5, 0, 1)


rgb = np.stack([norm(blur_wrap(pores, 1)), norm(lines), norm(creases)], -1)
out = sys.argv[1] if len(sys.argv) > 1 else 'public/blight/textures/medium/skin_detail_h.png'
Image.fromarray((rgb * 255).astype(np.uint8)).save(out, optimize=True)
print('wrote', out)
