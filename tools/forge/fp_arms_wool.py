# Khaki service-dress wool for the first-person sleeves (fp_arms.mjs), from the Poly Haven "caban" wool
# scan (CC0, tools/forge/cc0/). python3 tools/forge/fp_arms_wool.py <out folder>
import sys
import numpy as np
from PIL import Image
out = sys.argv[1]
d = Image.open('tools/forge/cc0/wool_caban_diff.jpg').convert('L').resize((512, 512), Image.LANCZOS)
a = np.asarray(d).astype(np.float32) / 255.0
a = (a - a.mean()) * 1.2 + 0.5
base = np.array([0.33, 0.29, 0.19])  # khaki serge, sRGB (worn and grimy)
rgb = np.clip(base[None, None, :] * (0.55 + 0.9 * a[..., None]), 0, 1)
Image.fromarray((rgb * 255).astype(np.uint8)).save(out + '/wool_khaki.jpg', quality=88)
Image.open('tools/forge/cc0/wool_caban_nor_gl.jpg').resize((512, 512), Image.LANCZOS).save(out + '/wool_nor.jpg', quality=90)
