# Fogline's character builder (trimmed copy of Character Forge's forge.py: MakeHuman bodies only).
#
#   python3 tools/forge/forge.py recipes/*.json        build into public/models/
#
# Per recipe: <id>.glb (full detail), <id>.lod.glb (mid distance, ~25% triangles),
# <id>.far.glb (far, ~8%), <id>.json (settings for the game). Steps:
#   mh_body (MakeHuman body + clothes, then trench.py paints uniform / mud / zombie skin) -> paint
#   (hair colour) -> optimize (smaller textures, packed weights) -> pack.mjs (meshopt compress + LODs)
import sys, os, json, shutil, subprocess, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # the fogline folder
sys.path.insert(0, HERE)
import recipe as recipe_mod

OUT = os.path.join(ROOT, 'public', 'models')


def run(step, *args, env):
    t = time.time()
    r = subprocess.run([sys.executable, os.path.join(HERE, step), HERE, *args], env=env, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-3000:]); print(r.stderr[-3000:])
        raise SystemExit(f'step {step} failed')
    print(f'  {step:<12} {time.time() - t:4.1f} s')


def node(*args):
    r = subprocess.run(['node', os.path.join(HERE, 'pack.mjs'), *args], capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-2000:]); print(r.stderr[-2000:]); raise SystemExit('pack.mjs ' + args[0] + ' failed')


def build(recipe_path):
    R = recipe_mod.load(recipe_path)
    cid = R['id']
    if R.get('style') == 'blight': return build_blight(recipe_path, R)  # Blighthold (opt-in, see build_blight)
    print(f'== {R["name"]} ({cid}) ==')
    env = dict(os.environ, FORGE_RECIPE=os.path.abspath(recipe_path))
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        p = lambda n: os.path.join(tmp, n)
        run('mh_body.py', os.path.join(recipe_mod.ASSETS, 'skeleton_base.glb'), p('1.glb'), env=env)
        run('paint.py', p('1.glb'), p('pre.glb'), env=env)
        run('optimize.py', p('pre.glb'), p('final.glb'), env=dict(env, FORGE_TEXLIMIT='1024'))
        node('compress', p('final.glb'), os.path.join(OUT, cid + '.glb'))
        run('optimize.py', p('pre.glb'), p('lodtex.glb'), env=dict(env, FORGE_TEXLIMIT='256'))
        node('lod', p('lodtex.glb'), p('lod.glb'), '0.25')
        node('compress', p('lod.glb'), os.path.join(OUT, cid + '.lod.glb'))
        run('optimize.py', p('pre.glb'), p('fartex.glb'), env=dict(env, FORGE_TEXLIMIT='128'))
        node('lod', p('fartex.glb'), p('far.glb'), '0.08')
        node('compress', p('far.glb'), os.path.join(OUT, cid + '.far.glb'))
        from gltf import GLB
        extras = GLB(p('final.glb')).json.get('asset', {}).get('extras', {})
    h = round(extras.get('height', 1.75), 3)
    meta = {
        'name': R['name'], 'id': cid, 'model': cid + '.glb', 'lod': cid + '.lod.glb', 'far': cid + '.far.glb',
        'animations': 'animations.glb', 'height': h, 'builtHeight': h,
        'rig': 'makehuman', 'hipScale': extras.get('hipScale', 1.0),
        'kind': (R.get('trench') or {}).get('kind', 'soldier'),
        'gear': R.get('gear', {}),
    }
    with open(os.path.join(OUT, cid + '.json'), 'w') as f: json.dump(meta, f, indent=2)
    sizes = [os.path.getsize(os.path.join(OUT, cid + s)) / 1e6 for s in ('.glb', '.lod.glb', '.far.glb')]
    print('  wrote %s.glb %.2f MB, lod %.2f MB, far %.2f MB' % (cid, *sizes))


BLIGHT_OUT = os.path.join(ROOT, 'public', 'blight', 'models')


def blight_budget(cid):
    """Triangle budget for a Blighthold model, by id prefix (tools/blight/budget.json, as npm run size checks it)."""
    b = json.load(open(os.path.join(ROOT, 'tools', 'blight', 'budget.json')))
    pre = next((k for k in b['byPrefix'] if cid.startswith(k)), None)
    return b['byPrefix'][pre] if pre else b['default']


def blight_tool(script, *args):
    subprocess.run(['node', os.path.join(ROOT, 'tools', 'blight', script), *args], check=True)


def blight_fit(inp, out, cap, level):
    blight_tool('fit-budget.mjs', inp, out, str(int(cap)), level)


NAIL_TRIS = 600   # tools/blight/nails.mjs: 10 plates x 60 triangles


def build_blight(recipe_path, R):
    """Blighthold recipe ("style": "blight"): medieval painters (blight.py), output in public/blight/models/:
    <id>.glb (1k textures, Low/Medium), <id>_2k.glb (2k textures, High/Ultra; only if the recipe lists "2k" in
    "texture_tiers"), <id>.lod.glb (256 px), <id>.far.glb (128 px), <id>.json. The game picks the full model
    by tier from the json's "tiers" map."""
    cid = R['id']
    print(f'== {R["name"]} ({cid}) [blight] ==')
    env = dict(os.environ, FORGE_RECIPE=os.path.abspath(recipe_path))
    os.makedirs(BLIGHT_OUT, exist_ok=True)
    out = lambda n: os.path.join(BLIGHT_OUT, n)
    tiers = R.get('texture_tiers', ['1k'])
    with tempfile.TemporaryDirectory() as tmp:
        p = lambda n: os.path.join(tmp, n)
        run('mh_body.py', os.path.join(recipe_mod.ASSETS, 'skeleton_base.glb'), p('1.glb'), env=env)
        run('paint.py', p('1.glb'), p('pre.glb'), env=env)
        cap = blight_budget(cid)  # every level is fitted under its budget (full, .lod 27.5%, .far 8.8%)
        run('optimize.py', p('pre.glb'), p('final.glb'), env=dict(env, FORGE_TEXLIMIT='1024'))
        # Step 32: raised nail plates (mh_nails, NAIL_TRIS) go on the full models after the fit, so the budget keeps room
        # for them and the simplifier never touches them; .lod / .far have none
        # files written by gltf-transform (nails, KTX2, hero skin) share one buffer view for all attributes, which the
        # compressor skips: split them into one view per accessor first (tools/blight/split-views.mjs)
        def packed(a, b):
            blight_tool('split-views.mjs', a, a + '.split.glb'); node('compress', a + '.split.glb', b)
        nails = lambda a, b: blight_tool('nails.mjs', a, b, os.path.abspath(recipe_path))
        blight_fit(p('final.glb'), p('finalfit0.glb'), cap - NAIL_TRIS, 'full')
        nails(p('finalfit0.glb'), p('finalfit.glb'))
        packed(p('finalfit.glb'), out(cid + '.glb'))
        if '2k' in tiers:
            run('optimize.py', p('pre.glb'), p('final2k.glb'), env=dict(env, FORGE_TEXLIMIT='2048'))
            blight_fit(p('final2k.glb'), p('final2kfit0.glb'), cap - NAIL_TRIS, 'full')
            nails(p('final2kfit0.glb'), p('final2kfit.glb'))
            blight_tool('glb-ktx2.mjs', p('final2kfit.glb'), p('final2kktx.glb'), *(['--uastc-normals'] if cid.startswith('player') else []))  # High / Ultra: KTX2
            packed(p('final2kktx.glb'), out(cid + '_2k.glb'))
            if cid.startswith('player'):   # the player's Ultra hero set: 4096 face and hands (tools/blight/hero-skin.mjs)
                blight_tool('hero-skin.mjs', p('final2kfit.glb'), p('final4k.glb'))
                blight_tool('glb-ktx2.mjs', p('final4k.glb'), p('final4kktx.glb'), '--uastc-normals', '--uastc-min=4096')
                packed(p('final4kktx.glb'), out(cid + '_4k.glb'))
            if open(out(cid + '_2k.glb'), 'rb').read() == open(out(cid + '.glb'), 'rb').read():
                # nothing was painted above 1024 px yet (the 2k painters come with Step 29): no duplicate file
                os.remove(out(cid + '_2k.glb')); tiers = [t for t in tiers if t != '2k']
                print('  2k: same as 1k (no texture painted above 1024 px), not written')
        run('optimize.py', p('pre.glb'), p('lodtex.glb'), env=dict(env, FORGE_TEXLIMIT='256'))
        blight_fit(p('lodtex.glb'), p('lod.glb'), cap * 0.275, 'lod')
        node('compress', p('lod.glb'), out(cid + '.lod.glb'))
        run('optimize.py', p('pre.glb'), p('fartex.glb'), env=dict(env, FORGE_TEXLIMIT='128'))
        blight_fit(p('fartex.glb'), p('far.glb'), cap * 0.088, 'far')
        node('compress', p('far.glb'), out(cid + '.far.glb'))
        from gltf import GLB
        extras = GLB(p('final.glb')).json.get('asset', {}).get('extras', {})
    h = round(extras.get('height', 1.75), 3)
    full = {'low': cid + '.glb', 'medium': cid + '.glb', 'high': cid + '.glb', 'ultra': cid + '.glb'}
    if '2k' in tiers: full.update(high=cid + '_2k.glb', ultra=cid + '_2k.glb')
    meta = {
        'name': R['name'], 'id': cid, 'model': cid + '.glb', 'tiers': full, 'lod': cid + '.lod.glb', 'far': cid + '.far.glb',
        'animations': 'anims.glb', 'height': h, 'builtHeight': h,
        'rig': 'makehuman', 'hipScale': extras.get('hipScale', 1.0),
        'kind': (R.get('blight') or {}).get('kind', 'villager'), 'style': 'blight',
        'gear': R.get('gear', {}),
    }
    with open(out(cid + '.json'), 'w') as f: json.dump(meta, f, indent=2)
    # per-tier meta files, read by src/blight/castload.ts: High / Ultra load the 2k (KTX2) set, the player's Ultra the hero set
    for tier, model in (('high', cid + '_2k.glb'), ('ultra', cid + '_4k.glb')):
        if os.path.exists(out(model)):
            with open(out(f'{cid}.{tier}.json'), 'w') as f: json.dump(dict(meta, model=model), f, indent=2)
        elif os.path.exists(out(f'{cid}.{tier}.json')): os.remove(out(f'{cid}.{tier}.json'))
    names = [cid + s for s in ('.glb', '_2k.glb', '_4k.glb', '.lod.glb', '.far.glb') if os.path.exists(out(cid + s))]
    print('  wrote ' + ', '.join('%s %.2f MB' % (n, os.path.getsize(out(n)) / 1e6) for n in names))


if __name__ == '__main__':
    for path in sys.argv[1:]: build(path)
    if all(recipe_mod.load(p).get('style') == 'blight' for p in sys.argv[1:]): raise SystemExit(0)  # WW1 index untouched
    # index of everything built, for the lineup screen and the game
    idx = []
    for f in sorted(os.listdir(OUT)):
        if f.endswith('.json') and f != 'index.json':
            m = json.load(open(os.path.join(OUT, f)))
            if 'kind' in m: idx.append({'id': m['id'], 'name': m['name'], 'kind': m['kind']})
    json.dump(idx, open(os.path.join(OUT, 'index.json'), 'w'), indent=2)
