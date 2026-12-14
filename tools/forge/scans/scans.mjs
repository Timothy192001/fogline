#!/usr/bin/env node
// Step 1 of "look like the video": real photo-scanned forest-floor pieces from Poly Haven (CC0), slimmed for phones.
// Downloads each asset's 1k glTF, welds and simplifies its meshes to a triangle budget (meshoptimizer), and writes one
// self-contained .glb per asset to public/eras/modern/scans/. Re-run to rebuild; the downloads are cached.
//   node tools/forge/scans/scans.mjs
import fs from 'node:fs'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, simplify, prune, dedup, resample } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import { execFileSync } from 'node:child_process'
import os from 'node:os'

/** Poly Haven id → triangle budget for the .glb (Tim can change these). */
export const SCANS = {
  fern_02: 1600,
  rock_moss_set_01: 2600,
  rock_moss_set_02: 2600,
  tree_stump_01: 1600,
  dead_tree_trunk: 2200,
  dry_branches_medium_01: 1600,
  shrub_04: 2200,
  Barrel_01: 1400, // the gate's fire barrels
  old_tyre: 900, // by the burnt-out cars
  // street clutter (streetclutter.ts): what a town left behind
  trashbag: 260,
  metal_trash_can: 500,
  cardboard_box_01: 150,
  utility_box_02: 300,
  Barrel_02: 500,
  // Blighthold's village and Fogline's line (scanprops.ts)
  wooden_crate_02: 400,
  wooden_bucket_01: 300,
  old_military_crate: 500,
}
const cache = path.resolve('tools/forge/scans/.cache')
const out = path.resolve('public/eras/modern/scans')
fs.mkdirSync(cache, { recursive: true }); fs.mkdirSync(out, { recursive: true })

async function get(url, file) {
  if (fs.existsSync(file)) return
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
}

const tris = (doc) => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0)

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
await MeshoptSimplifier.ready
const report = {}
for (const [id, budget] of Object.entries(SCANS)) {
  const info = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json()
  const g = info.gltf['1k'].gltf
  const dir = path.join(cache, id)
  const main = path.join(dir, path.basename(new URL(g.url).pathname))
  await get(g.url, main)
  for (const [rel, f] of Object.entries(g.include ?? {})) await get(f.url, path.join(dir, rel))
  const doc = await io.read(main)
  const before = tris(doc)
  const ratio = Math.min(1, budget / before)
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.06, lockBorder: false }), dedup(), prune(), resample())
  // textures: colour maps keep alpha (PNG) only if they use it, else JPEG; at most `max` px; others (normal,
  // roughness/metal) JPEG at half that. Re-encoded with Python's PIL (tools/forge/scans/shrink.py).
  for (const t of doc.getRoot().listTextures()) {
    const img = t.getImage(); if (!img) continue
    const colour = doc.getRoot().listMaterials().some((m) => m.getBaseColorTexture() === t)
    const tmp = path.join(os.tmpdir(), `scan-${id}-${Math.random().toString(36).slice(2)}`)
    fs.writeFileSync(tmp, img)
    const res = execFileSync('python3', ['-I', path.resolve('tools/forge/scans/shrink.py'), tmp, colour ? '1024' : '512'], { encoding: 'utf8' }).trim()
    const [file, mime] = res.split(' ')
    t.setImage(fs.readFileSync(file)).setMimeType(mime).setURI(t.getURI().replace(/\.\w+$/, mime === 'image/png' ? '.png' : '.jpg'))
    fs.rmSync(tmp); fs.rmSync(file, { force: true })
  }
  const after = tris(doc)
  const file = path.join(out, `${id}.glb`)
  await io.write(file, doc)
  report[id] = { before: Math.round(before), after: Math.round(after), kb: Math.round(fs.statSync(file).size / 1024) }
  console.log(id, report[id])
}
fs.writeFileSync(path.join(out, 'scans.json'), JSON.stringify({ source: 'Poly Haven (CC0), polyhaven.com', assets: report }, null, 2))
