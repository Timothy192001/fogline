# Makes Fogline's map textures (all original, generated here): colour + normal maps.
#   python3 tools/textures.py      -> public/textures/*.jpg
# planks:   weathered, mud-stained revetment boards (grain, knots, gaps, nail rust)
# burlap:   sandbag hessian (weave, stains, wet bottom)
# mud:      wet churned trench mud (lumps, boot prints, water sheen in the roughness map)
# bark:     dead shell-blasted tree bark
import numpy as np, os
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'textures')
rng = np.random.default_rng(7)


def noise(shape, scale, seed, octaves=5):
    r = np.random.default_rng(seed)
    h, w = shape
    v = np.zeros(shape, np.float32); a = 1; tot = 0
    for o in range(octaves):
        s = max(1, scale / 2 ** o)
        gh, gw = int(h / s) + 3, int(w / s) + 3
        g = r.random((gh, gw)).astype(np.float32)
        # tile: copy edges so the texture repeats without seams
        g[:, -3:] = g[:, :3]; g[-3:, :] = g[:3, :]
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((int(gw * s), int(gh * s)), Image.BICUBIC)
        arr = np.asarray(im, np.float32)[:h, :w] / 255
        v += a * arr; tot += a; a *= 0.5
    return v / tot


def normal_from_height(hgt, strength):
    gy, gx = np.gradient(hgt)
    n = np.stack([-gx * strength, -gy * strength, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))


def save(name, col, hgt, strength, rough=None):
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '_col.jpg'), quality=88)
    normal_from_height(hgt, strength).save(os.path.join(OUT, name + '_nor.jpg'), quality=90)
    if rough is not None:
        Image.fromarray(np.clip(rough * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '_rough.jpg'), quality=90)
    print('wrote', name)


def planks(S=1024, boards=6):
    h = np.zeros((S, S), np.float32); col = np.zeros((S, S, 3), np.float32)
    bw = S // boards
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    base = np.array([96, 78, 58], np.float32)
    for b in range(boards):
        r = np.random.default_rng(100 + b)
        y0 = b * bw
        sl = slice(y0, y0 + bw)
        # grain: stretched noise along x, wavy
        g = noise((bw, S), 6, 200 + b, 4)
        stretch = Image.fromarray((g * 255).astype(np.uint8)).resize((S * 4, bw)).crop((0, 0, S, bw))
        g = np.asarray(stretch, np.float32) / 255
        rings = 0.5 + 0.5 * np.sin((yy[sl] - y0) * 0.35 + g * 9 + r.random() * 6)
        tone = base * (0.75 + r.random() * 0.45)
        c = tone[None, None, :] * (0.78 + 0.3 * rings[..., None] * 0.6 + 0.2 * g[..., None])
        # knots
        for _ in range(r.integers(0, 3)):
            kx, ky = r.integers(0, S), y0 + r.integers(10, bw - 10)
            d = np.sqrt((xx[sl] - kx) ** 2 * 0.4 + (yy[sl] - ky) ** 2)
            k = np.clip(1 - d / r.uniform(8, 16), 0, 1)
            c *= (1 - 0.55 * k[..., None])
        col[sl] = c
        hb = 0.6 + 0.25 * rings + 0.15 * g
        # bevelled, dented edges and a dark gap between boards
        e = np.minimum(yy[sl] - y0, y0 + bw - 1 - yy[sl])
        hb *= np.clip(e / 6, 0, 1) ** 0.5
        col[sl] *= (0.35 + 0.65 * np.clip(e / 4, 0, 1))[..., None]
        h[sl] = hb
    # weathering: grey silvering, mud splashes rising from the bottom of the texture, water stains
    n = noise((S, S), 64, 11)
    grey = col.mean(-1, keepdims=True) * np.array([1.0, 1.0, 1.02])
    col = col * (1 - 0.35 * n[..., None]) + grey * 0.35 * n[..., None]
    mud = noise((S, S), 24, 12)
    m = np.clip((yy / S - 0.55) * 2.2 + (mud - 0.5) * 1.5, 0, 1)
    col = col * (1 - 0.7 * m[..., None]) + np.array([52, 42, 32]) * 0.7 * m[..., None]
    # nail heads with rust streaks
    for b in range(boards):
        for nx in (int(S * 0.08), int(S * 0.92)):
            cy = b * bw + bw // 2
            d = np.sqrt((xx - nx) ** 2 + (yy - cy) ** 2)
            col[d < 4] = [40, 34, 30]
            streak = np.clip(1 - np.abs(xx - nx) / 4, 0, 1) * np.clip((yy - cy) / 60, 0, 1) * np.clip(1 - (yy - cy) / 60, 0, 1)
            col = col * (1 - 0.4 * streak[..., None]) + np.array([92, 48, 24]) * 0.4 * streak[..., None]
    save('planks', col, h, 6)


def burlap(S=512):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    f = 2 * np.pi / 6  # thread every 6 px
    wx = 0.5 + 0.5 * np.sin(xx * f + noise((S, S), 16, 21) * 3)
    wy = 0.5 + 0.5 * np.sin(yy * f + noise((S, S), 16, 22) * 3)
    weave = np.where(((xx // 6 + yy // 6) % 2) == 0, wx, wy)
    fuzz = noise((S, S), 2, 23, 2)
    h = weave * 0.8 + fuzz * 0.2
    base = np.array([138, 118, 86], np.float32)
    n = noise((S, S), 48, 24)
    col = base[None, None, :] * (0.7 + 0.35 * weave[..., None] + 0.15 * fuzz[..., None]) * (0.75 + 0.35 * n[..., None])
    # mud and damp stains
    st = noise((S, S), 40, 25)
    m = np.clip((st - 0.48) * 3, 0, 1)
    col = col * (1 - 0.6 * m[..., None]) + np.array([60, 48, 36]) * 0.6 * m[..., None]
    save('burlap', col, h, 3)


def mud(S=1024):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    lumps = noise((S, S), 40, 31)
    fine = noise((S, S), 5, 32, 3)
    clods = np.clip((noise((S, S), 10, 33) - 0.55) * 4, 0, 1)
    h = lumps * 0.6 + fine * 0.25 + clods * 0.3
    # boot prints / ruts
    r = np.random.default_rng(34)
    for _ in range(26):
        cx, cy, a = r.integers(0, S), r.integers(0, S), r.random() * np.pi
        dx, dy = xx - cx, yy - cy
        u = dx * np.cos(a) + dy * np.sin(a); v = -dx * np.sin(a) + dy * np.cos(a)
        foot = np.clip(1 - ((u / 34) ** 2 + (v / 13) ** 2), 0, 1)
        h -= foot * 0.25
    wet = np.clip((0.42 - lumps) * 5, 0, 1)   # low spots hold water
    base = np.array([66, 54, 42], np.float32)
    col = base[None, None, :] * (0.75 + 0.45 * h[..., None])
    col = col * (1 - 0.35 * wet[..., None]) + np.array([40, 34, 28]) * 0.35 * wet[..., None]
    rough = np.clip(0.95 - wet * 0.7 - (1 - h) * 0.1, 0.12, 1)
    save('mud', col, h, 5, rough)


def bark(S=512):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    n = noise((S, S), 8, 41)
    st = Image.fromarray((n * 255).astype(np.uint8)).resize((S, S * 6)).crop((0, 0, S, S))
    v = np.asarray(st, np.float32) / 255
    ridges = np.abs(np.sin(xx * 0.09 + v * 6))
    h = ridges * 0.7 + noise((S, S), 3, 42, 2) * 0.3
    col = np.array([62, 56, 50], np.float32)[None, None, :] * (0.5 + 0.7 * h[..., None])
    char = np.clip((noise((S, S), 60, 43) - 0.55) * 3, 0, 1)
    col *= (1 - 0.6 * char[..., None])
    save('bark', col, h, 5)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    planks(); burlap(); mud(); bark()
