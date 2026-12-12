// Realism Stage 10: the UAL2 zombie clips the game plays are in both shipped animation files, and the tuning
// keeps the scratch's slam on the blow. (Reads the GLB's JSON text only; no three.)
import assert from 'node:assert/strict'
import fs from 'node:fs'

const CLIPS = ['Zombie_Walk_Fwd_Loop', 'Zombie_Idle_Loop', 'Zombie_Scratch', 'LayToIdle']

function clipNames(path: string): string[] {
  // the GLB's JSON chunk is plain text near the start; animation names sit in "animations":[{"name":...
  const text = fs.readFileSync(path, 'utf8')
  assert.ok(text.startsWith('glTF'), path)
  const anims = text.slice(text.indexOf('"animations":['))
  return [...anims.matchAll(/\{"name":"([^"]+)","(?:samplers|channels)"/g)].map((m) => m[1])
}

for (const f of ['public/models/animations.glb', 'public/blight/models/anims.glb']) {
  const names = clipNames(f)
  for (const c of CLIPS) assert.ok(names.includes(c), `${f} has ${c}`)
  for (const c of ['Walk_Loop', 'Idle_Loop', 'Punch_Cross', 'Melee_Hook', 'Death01']) assert.ok(names.includes(c), `${f} still has ${c}`)
}

// The slam of Zombie_Scratch is ~0.77 s into the clip; the blow lands 0.38 s into the swing (waves.ts).
const src = fs.readFileSync('src/game/zombie.ts', 'utf8')
const speed = Number(/scratchSpeed:\s*([\d.]+)/.exec(src)?.[1])
assert.ok(Math.abs(0.77 / speed - 0.38) < 0.06, `scratch slam at ${(0.77 / speed).toFixed(2)} s`)
console.log('zombie clip tests passed')
