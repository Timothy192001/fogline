# Build Holdfast's modern people and dead with Fogline's character forge (tools/forge/, not edited).
#
#   FORGE_ASSETS=/path/to/character-forge/assets python3 tools/genre/forge_modern.py recipes/genre/modern/*.json
#
# Output: public/eras/modern/models/<id>.glb / .lod.glb / .far.glb / .json and an index.json. Animations are
# shared with Fogline (public/models/animations.glb). The modern painter is tools/genre/forge_shim/.
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'forge'))
os.environ['PYTHONPATH'] = os.path.join(HERE, 'forge_shim') + os.pathsep + os.environ.get('PYTHONPATH', '')
import forge
OUT = os.path.join(ROOT, 'public', 'eras', 'modern', 'models')
forge.OUT = OUT
FAR = '0.072'   # Tim: the far level's share of triangles (Fogline's 0.08 put two models just over the far budget)
_node = forge.node
def _lod(*a):
    if a and a[0] == 'lod' and a[-1] == '0.08': a = (*a[:-1], FAR)
    _node(*a)
forge.node = _lod

def shim_ok(recipe):
    import subprocess
    env = dict(os.environ, FORGE_RECIPE=os.path.abspath(recipe))
    r = subprocess.run([sys.executable, '-c', 'import trench; print(trench.outfit.__module__)'], cwd=os.path.join(ROOT, 'tools', 'forge'), env=env, capture_output=True, text=True)
    return r.stdout.strip() == 'sitecustomize'


if __name__ == '__main__':
    if not shim_ok(sys.argv[1]): raise SystemExit('the modern painter (tools/genre/forge_shim) did not load: nothing built')
    for path in sys.argv[1:]:
        forge.build(path)
        R = json.load(open(path))
        mp = os.path.join(OUT, R['id'] + '.json')
        meta = json.load(open(mp))
        meta['animations'] = '../../../models/animations.glb'
        meta['era'] = 'modern'
        meta['kind'] = (R.get('trench') or {}).get('kind', 'survivor')
        json.dump(meta, open(mp, 'w'), indent=2)
    idx = []
    for f in sorted(os.listdir(OUT)):
        if f.endswith('.json') and f != 'index.json':
            m = json.load(open(os.path.join(OUT, f)))
            idx.append({'id': m['id'], 'name': m['name'], 'kind': m['kind']})
    json.dump(idx, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
    print('index: %d models' % len(idx))
