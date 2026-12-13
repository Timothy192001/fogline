# Step 2 of "look like the video": a looping flame flipbook from a small fluid simulation (stable fluids: buoyant
# hot gas, swirled by vorticity, cooling as it rises). Writes public/eras/modern/fx/flame_book.png: COLS x ROWS
# frames, each the heat of the flame (white = hottest) in grey, the alpha the same; the shader colours it.
#   python3 tools/forge/fire/flipbook.py
import numpy as np
from PIL import Image
import os, sys

W, H = 64, 128           # simulation grid (cells)
FW, FH = 128, 256         # one frame in the atlas (px)
COLS, ROWS = 8, 4         # 32 frames
FRAMES = COLS * ROWS
STEP_PER_FRAME = 2
VORT, BUOY = 0.7, 0.085
BLEND = 10                # frames cross-faded so the loop has no seam
rng = np.random.default_rng(7)

u = np.zeros((H, W)); v = np.zeros((H, W)); T = np.zeros((H, W))
yy, xx = np.mgrid[0:H, 0:W].astype(float)

def sample(f, x, y):
    x = np.clip(x, 0, W - 1.001); y = np.clip(y, 0, H - 1.001)
    x0 = x.astype(int); y0 = y.astype(int); fx = x - x0; fy = y - y0
    return (f[y0, x0] * (1 - fx) * (1 - fy) + f[y0, x0 + 1] * fx * (1 - fy) + f[y0 + 1, x0] * (1 - fx) * fy + f[y0 + 1, x0 + 1] * fx * fy)

def advect(f, dt):
    return sample(f, xx - u * dt, yy - v * dt)

def project():
    global u, v
    div = np.zeros((H, W))
    div[1:-1, 1:-1] = 0.5 * (u[1:-1, 2:] - u[1:-1, :-2] + v[2:, 1:-1] - v[:-2, 1:-1])
    p = np.zeros((H, W))
    for _ in range(40):
        p[1:-1, 1:-1] = (p[1:-1, 2:] + p[1:-1, :-2] + p[2:, 1:-1] + p[:-2, 1:-1] - div[1:-1, 1:-1]) / 4
        p[:, 0] = p[:, 1]; p[:, -1] = p[:, -2]; p[-1, :] = p[-2, :]; p[0, :] = 0
    u[1:-1, 1:-1] -= 0.5 * (p[1:-1, 2:] - p[1:-1, :-2])
    v[1:-1, 1:-1] -= 0.5 * (p[2:, 1:-1] - p[:-2, 1:-1])

def vorticity(eps, dt):
    global u, v
    w = np.zeros((H, W))
    w[1:-1, 1:-1] = 0.5 * (v[1:-1, 2:] - v[1:-1, :-2] - u[2:, 1:-1] + u[:-2, 1:-1])
    a = np.abs(w)
    gx = np.zeros((H, W)); gy = np.zeros((H, W))
    gx[1:-1, 1:-1] = 0.5 * (a[1:-1, 2:] - a[1:-1, :-2]); gy[1:-1, 1:-1] = 0.5 * (a[2:, 1:-1] - a[:-2, 1:-1])
    l = np.sqrt(gx * gx + gy * gy) + 1e-5; gx /= l; gy /= l
    u += eps * gy * w * dt; v -= eps * gx * w * dt

# y grows upwards here (row 0 = the bottom of the flame)
src_x = np.exp(-((np.arange(W) - W / 2) / (W * 0.27)) ** 4)
noise = np.zeros(W)
def step(dt=1.0):
    global u, v, T, noise
    # the fuel bed: a flickering, patchy row of heat at the bottom
    n = rng.normal(0, 1, W)
    n = np.convolve(np.concatenate([n[-3:], n, n[:3]]), np.ones(7) / 7, 'valid')  # patches a few cells wide, not stripes
    noise = noise * 0.85 + n * 0.9
    s = np.clip(src_x * (0.75 + noise), 0, 1.6)
    T[1:4, :] = np.maximum(T[1:4, :], s[None, :])
    v[1:4, :] += 0.6 * s[None, :]
    u[1:4, :] += rng.normal(0, 0.25, (3, W))
    v += BUOY * T * dt                       # buoyancy: hot gas rises
    vorticity(VORT, dt)                      # curls: the licking tongues
    u, v = advect(u, dt), advect(v, dt)
    u *= 0.995; v *= 0.995
    u[:, 0] = u[:, -1] = 0
    project()
    T = advect(T, dt)
    T = np.maximum(0, T * 0.982 - 0.009 * T ** 2 - 0.003)  # cooling, faster when hot (radiation)

for i in range(160):
    step()
    if i % 40 == 0: print(i, round(T.max(), 3), round(T.mean(), 4), round(np.abs(v).max(), 2), file=sys.stderr)
frames = []
for i in range(FRAMES + BLEND):
    for _ in range(STEP_PER_FRAME): step()
    frames.append(T.copy())
# cross-fade the end into the start: frame i (i < BLEND) = mix(frame FRAMES+i, frame i)
out = []
for i in range(FRAMES):
    f = frames[i]
    if i < BLEND:
        k = i / BLEND
        f = frames[FRAMES + i] * (1 - k) + f * k
    out.append(f)
atlas = np.zeros((ROWS * FH, COLS * FW), dtype=np.uint8)
for i, f in enumerate(out):
    img = Image.fromarray(np.clip(f[::-1] / 1.25 * 255, 0, 255).astype(np.uint8)).resize((FW, FH), Image.BICUBIC)
    a = np.asarray(img).astype(float) / 255
    a = np.clip(a, 0, 1) ** 0.85
    r, c = divmod(i, COLS)
    atlas[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW] = (a * 255).astype(np.uint8)
dst = sys.argv[1] if len(sys.argv) > 1 else 'public/eras/modern/fx/flame_book.png'
os.makedirs(os.path.dirname(dst), exist_ok=True)
Image.fromarray(atlas, 'L').save(dst, optimize=True)
print(dst, atlas.shape, os.path.getsize(dst) // 1024, 'KB')
