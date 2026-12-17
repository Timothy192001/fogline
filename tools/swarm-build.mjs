// Build the single-mode site without copying public/ wholesale. Report uncompressed
// response body totals, including the most detailed map and every LOD.
import { build } from 'vite'
import { readdirSync, mkdirSync, copyFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { defineAll } from '../src/engine/sfx.ts'

const outDir = 'dist-swarm'
await build({mode:'swarm', publicDir:false, build:{outDir}})
const totals = {}
function add(group, file, copy = true) {
  const dest = join(outDir,file)
  if (copy) {
    mkdirSync(dirname(dest), {recursive:true})
    copyFileSync(join('public',file),dest)
  }
  totals[group] = (totals[group] ?? 0) + statSync(dest).size
}
for (const file of readdirSync(outDir,{recursive:true})) {
  if (statSync(join(outDir,file)).isFile()) add('code',file,false)
}
for (const file of readdirSync('public/models')) {
  if (/^(fp_arms|animations|soldier_1|zombie_ww_[abc]|zombie_ww_roster)(\.(lod|far))?\.(glb|json)$/.test(file))
    add(file.startsWith('zombie')?'dead':file.startsWith('fp_')?'arms':'living and clips','models/'+file)
}
for (const file of readdirSync('public/textures')) {
  if (/^(hd_|tr_|burlap_|ph_(mud|planks|bark)_|planks_).*jpg$/.test(file)) add('textures','textures/'+file)
}
for (const id of ['fl_field','fl_pass2']) add('field kit','eras/modern/scans/'+id+'.glb')
defineAll({define(){},useFiles(files){
  for (const [name,{n}] of Object.entries(files)) {
    for(let i=1;i<=n;i++) add(name==='music'?'later music':'audio',`audio/${name}_${i}.mp3`)
  }
}},false,true)
const bytes=Object.values(totals).reduce((a,b)=>a+b,0)
console.table(totals)
console.log('All files (bytes)', bytes, 'without later music', bytes-totals['later music'])
if (bytes>16e6) throw Error('Swarm package exceeds 16 MB')
