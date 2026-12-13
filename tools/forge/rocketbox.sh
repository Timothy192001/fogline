#!/usr/bin/env bash
# Build one Microsoft Rocketbox avatar (MIT) into a Fogline character (Realism stage 12).
#
#   tools/forge/rocketbox.sh <rocketbox_repo> <Folder/Avatar_Name> <ww1|dead|plain> <id> "<game name>" <height_m>
#   e.g. tools/forge/rocketbox.sh ~/Microsoft-Rocketbox Professions/Military_Male_02 ww1 rb_soldier "Private Ashby" 1.74
#
# <rocketbox_repo>: a clone of github.com/microsoft/Microsoft-Rocketbox (sparse checkout of the avatar
# folders is enough). Needs: npm --prefix tools/blight ci (gltf-transform), npm i fbx2gltf somewhere
# (FBX2GLTF=path/to/FBX2glTF), python3 with numpy + Pillow. Writes public/models/<id>.glb/.lod.glb/.far.glb
# (OUT=public/eras/modern/models ANIMS=../../../models/animations.glb ERA=modern for Ridgeway's dead)
# and <id>.json (ww1 -> a soldier wearing the game's helmet, dead -> a shambling zombie), listed in index.json.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"
REPO="$1"; AV="$2"; STYLE="$3"; ID="$4"; GAME_NAME="$5"; HEIGHT="$6"; NAME="$(basename "$AV")"
FBX2GLTF="${FBX2GLTF:-$(command -v FBX2glTF || true)}"
[ -x "$FBX2GLTF" ] || { echo "set FBX2GLTF to the FBX2glTF binary (npm package fbx2gltf)"; exit 1; }
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
"$FBX2GLTF" --binary -i "$REPO/Assets/Avatars/$AV/Export/$NAME.fbx" -o "$W/rb" > /dev/null
node "$HERE/plain.mjs" "$ROOT/public/models/soldier_1.glb" "$W/tpl.glb"
python3 "$HERE/rocketbox.py" "$W/tpl.glb" "$W/rb.glb" "$REPO/Assets/Avatars/$AV/Textures" "$STYLE" "$W" "$ID"
P="$HERE/pack.mjs"; O="$ROOT/${OUT:-public/models}"; ANIMS="${ANIMS:-animations.glb}"; ERA="${ERA:-}"
node "$P" compress "$W/$ID.pre.glb" "$O/$ID.glb"
node "$P" lod "$W/$ID.lodtex.glb" "$W/l.glb" 0.25 && node "$P" compress "$W/l.glb" "$O/$ID.lod.glb"
node "$P" lod "$W/$ID.fartex.glb" "$W/f.glb" 0.08 && node "$P" compress "$W/f.glb" "$O/$ID.far.glb"
python3 - "$W/$ID.fit.json" "$O" "$ID" "$GAME_NAME" "$HEIGHT" "$STYLE" "$ANIMS" "$ERA" <<'PY'
import json, sys
fit, O, cid, name, h, style, anims, era = sys.argv[1:9]; fit = json.load(open(fit))
kind = 'zombie' if style == 'dead' else 'soldier'  # plain: a living person as they are (survivors)
gear = {'helmet': True} if style == 'ww1' else {} if style == 'plain' else {'type': 'shambler'}
json.dump({'name': name, 'id': cid, 'model': cid + '.glb', 'lod': cid + '.lod.glb', 'far': cid + '.far.glb', 'animations': anims,
           'height': float(h), 'builtHeight': round(fit['height'], 3), 'rig': 'makehuman', 'hipScale': fit['hipScale'], 'kind': kind,
           'gear': gear, **({'era': era} if era else {}), 'source': 'Microsoft Rocketbox (MIT), see CREDITS.md'}, open(f'{O}/{cid}.json', 'w'), indent=2)
idx = [e for e in json.load(open(f'{O}/index.json')) if e['id'] != cid] + [{'id': cid, 'name': name, 'kind': kind}]
json.dump(idx, open(f'{O}/index.json', 'w'), indent=2)
print('wrote', cid, fit)
PY
