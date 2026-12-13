# Re-encode one texture for the web: at most `max` px on a side; PNG only if the alpha is really used, else JPEG.
# Prints "<outfile> <mime>". Used by scans.mjs.
import sys
from PIL import Image
src, cap = sys.argv[1], int(sys.argv[2])
im = Image.open(src)
im.load()
if max(im.size) > cap:
    k = cap / max(im.size)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
alpha = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
if alpha:
    out = src + '.png'
    im.convert('RGBA').save(out, optimize=True)
    print(out, 'image/png')
else:
    out = src + '.jpg'
    im.convert('RGB').save(out, quality=84, optimize=True)
    print(out, 'image/jpeg')
