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


if __name__ == '__main__':
    for path in sys.argv[1:]: build(path)
    # index of everything built, for the lineup screen and the game
    idx = []
    for f in sorted(os.listdir(OUT)):
        if f.endswith('.json') and f != 'index.json':
            m = json.load(open(os.path.join(OUT, f)))
            if 'kind' in m: idx.append({'id': m['id'], 'name': m['name'], 'kind': m['kind']})
    json.dump(idx, open(os.path.join(OUT, 'index.json'), 'w'), indent=2)
