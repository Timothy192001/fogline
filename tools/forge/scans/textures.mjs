#!/usr/bin/env node
// Poly Haven (CC0) surface textures for Holdfast's town: the 1k colour map, re-saved as a 1024 JPEG into
// public/textures/ph_<name>_col.jpg (the names the town shaders load).
//   node tools/forge/scans/textures.mjs
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

/** our name → Poly Haven id */
export const TEXTURES = {
  rust: 'rusty_metal_02', // burnt-out cars
  conc: 'concrete_wall_008', // walls and houses
  plaster: 'worn_plaster_wall',
}
const out = path.resolve('public/textures')
for (const [name, id] of Object.entries(TEXTURES)) {
  const info = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json()
  for (const [kind, url, max] of [['col', info.Diffuse['1k'].jpg.url, '1024']]) { // colour only: the town shaders use no normal maps
    const r = await fetch(url)
    if (!r.ok) throw new Error(`${url}: ${r.status}`)
    const tmp = path.join(os.tmpdir(), `ph-${name}-${kind}`)
    fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()))
    const [file] = execFileSync('python3', ['-I', path.resolve('tools/forge/scans/shrink.py'), tmp, max], { encoding: 'utf8' }).trim().split(' ')
    fs.copyFileSync(file, path.join(out, `ph_${name}_${kind}.jpg`))
    fs.rmSync(tmp); fs.rmSync(file, { force: true })
    console.log(`ph_${name}_${kind}.jpg`, Math.round(fs.statSync(path.join(out, `ph_${name}_${kind}.jpg`)).size / 1024), 'KB')
  }
}
