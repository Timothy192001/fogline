# Holdfast's modern clothes painter, loaded into Fogline's forge steps (tools/genre/forge_modern.py puts this
# folder on PYTHONPATH). Fogline's trench.outfit repaints every garment as WW1 wool with puttees; a recipe with
# a "modern" section keeps the garment's own colours instead (jeans, hoodies, work clothes), with an optional
# tint, light grime and, for the dead, the same blood / stains / tears as Fogline's zombies.
# tools/forge/ itself is not edited.
import os, sys, json
_HERE = os.path.dirname(os.path.abspath(__file__))
_FORGE = os.path.join(os.path.dirname(os.path.dirname(_HERE)), 'forge')   # tools/forge
_RECIPE = os.environ.get('FORGE_RECIPE', '')

# this file hides any other sitecustomize.py (Python loads only the first): run that one too
for _d in sys.path:
    _f = os.path.join(_d, 'sitecustomize.py')
    if _d and os.path.abspath(_d) != _HERE and os.path.isfile(_f):
        exec(compile(open(_f).read(), _f, 'exec'), {'__file__': _f, '__name__': 'sitecustomize_chained'})
        break


def _modern():
    try:
        return json.load(open(_RECIPE)).get('modern')
    except Exception:
        return None


if _RECIPE and _modern() is not None and os.path.isdir(_FORGE):
    sys.path.insert(0, _FORGE)
    try:
        import numpy as np
        from PIL import Image
        import trench, kit

        def _hex(h):
            h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)

        def outfit(im, p, R, H, clothes_name, ao_path=None):
            t = trench.settings(R); seed = int(t['seed'])
            mo = dict(R.get('modern') or {})
            is_shoes = 'shoe' in clothes_name
            size = 1024
            im = im.convert('RGBA').resize((size, size), Image.LANCZOS)
            a = np.asarray(im, np.float32); col = a[..., :3].copy(); alpha = a[..., 3]
            P, T, UV = p['P'], p['T'], p['UV']
            S = kit.surface(p, H, size)
            m = np.stack([np.clip(S['h'], 0, 1), np.clip(S['x'] / 0.6 + 0.5, 0, 1), np.clip(S['z'] / 0.6 + 0.5, 0, 1)], -1)
            h = m[..., 0]
            lum = col @ np.array([0.299, 0.587, 0.114]) / 255
            # tints: whole garment, the top half (jacket / vest), the bottom half (trousers); keep the light/dark
            def tint(where, hexc, amt):
                c = _hex(hexc)[None, None, :] * np.clip(0.45 + 1.1 * lum, 0.3, 1.5)[..., None]
                return trench.mix(col, c, where * amt)
            top = np.clip((h - 0.575) / 0.01, 0, 1)
            if not is_shoes:
                if mo.get('tint'): col = tint(np.ones_like(h), mo['tint'], mo.get('tintAmt', 0.85))
                if mo.get('top'): col = tint(top, mo['top'], mo.get('topAmt', 0.85))
                if mo.get('legs'): col = tint(1 - top, mo['legs'], mo.get('legsAmt', 0.85))
                if mo.get('vest'):   # a padded vest over the torso (not the arms)
                    v = top * np.clip((h - 0.0) * 10, 0, 1) * np.clip(1 - S['arm'] * 3, 0, 1) * np.clip((0.83 - h) / 0.02, 0, 1)
                    col = tint(v, mo['vest'], 0.95)
            elif mo.get('shoes'):
                col = tint(np.ones_like(h), mo['shoes'], 0.8)
            # weeks without a wash: dust low down, a darker drift, faded high points
            n1 = trench.fbm((size, size), 40, seed + 31)
            n2 = trench.fbm((size, size), 12, seed + 37)
            grime = float(mo.get('grime', 0.4))
            dust = np.clip((0.3 - h) / 0.25 + (n1 - 0.5) * 1.5, 0, 1) * grime
            col = trench.mix(col, col * 0.62 + np.array([30, 26, 20]), np.clip(dust, 0, 0.8))
            col = col * (1 - 0.25 * grime * np.clip((n2 - 0.55) * 3, 0, 1))[..., None]
            keep = None
            if t['kind'] == 'zombie':
                col, keep = trench.zombie_outfit(col, P, T, UV, h, m, t, size, seed, is_shoes)
            out = np.concatenate([np.clip(col, 0, 255), alpha[..., None]], -1).astype(np.uint8)
            return Image.fromarray(out, 'RGBA'), keep

        trench.outfit = outfit
    except Exception as e:  # the build still runs; it just paints the WW1 way (and says so)
        print('genre forge shim off:', e, file=sys.stderr)
elif _RECIPE and _modern() is not None:
    print('genre forge shim off: no tools/forge at ' + _FORGE, file=sys.stderr)
