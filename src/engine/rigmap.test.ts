// The 62-bone Mixamo rig under Fogline's bone names (engine/rigmap.ts): hit capsules, severing and the ragdoll read these.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { UE_TO_MIXAMO, MIXAMO_REQUIRED, aliasBones, plainBone } from './rigmap.ts'

// every bone the hit capsules / severing (limbs.ts PARTS) and the ragdoll name has a Mixamo bone
const limbs = fs.readFileSync('src/game/limbs.ts', 'utf8')
const used = new Set<string>()
for (const m of limbs.matchAll(/(?:from|to|sever): '([A-Za-z_0-9]+)'/g)) used.add(m[1])
const rag = fs.readFileSync('src/engine/ragdoll.ts', 'utf8')
const order = /const ORDER = \[([^\]]+)\]/.exec(rag)![1]
for (const m of order.matchAll(/'([A-Za-z_0-9]+)'/g)) used.add(m[1])
for (const n of used) assert.ok(UE_TO_MIXAMO[n], `${n} has a Mixamo bone`)
for (const n of used) assert.ok((MIXAMO_REQUIRED as readonly string[]).includes(UE_TO_MIXAMO[n]) || /Hand(Index|Middle|Ring|Pinky|Thumb)/.test(UE_TO_MIXAMO[n]), n)

// headshots: the head capsule runs neck_01 -> Head, i.e. Neck -> Head
assert.equal(UE_TO_MIXAMO.neck_01, 'Neck'); assert.equal(UE_TO_MIXAMO.Head, 'Head')
assert.equal(UE_TO_MIXAMO.pelvis, 'Hips'); assert.equal(UE_TO_MIXAMO.spine_03, 'Spine2')
assert.equal(UE_TO_MIXAMO.lowerarm_r, 'RightForeArm'); assert.equal(UE_TO_MIXAMO.calf_l, 'LeftLeg'); assert.equal(UE_TO_MIXAMO.ball_r, 'RightToeBase')
assert.equal(UE_TO_MIXAMO.index_02_l, 'LeftHandIndex2')

// the 62-bone rifleman (same rig as the zombie variants) has every required bone
// the GLB's JSON chunk is plain text from the first '{' to its matching '}' (no three, no Buffer typings)
const text = fs.readFileSync('public/models/ww2_rifleman.glb', 'utf8')
const start = text.indexOf('{')
let depth = 0, end = start, inStr = false
for (let i = start; i < text.length; i++) {
  const ch = text[i]
  if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue }
  if (ch === '"') inStr = true
  else if (ch === '{') depth++
  else if (ch === '}' && --depth === 0) { end = i; break }
}
const j = JSON.parse(text.slice(start, end + 1))
const joints: string[] = j.skins[0].joints.map((i: number) => j.nodes[i].name)
assert.equal(joints.length, 62)
for (const n of MIXAMO_REQUIRED) assert.ok(joints.includes(n), n)
for (const mx of Object.values(UE_TO_MIXAMO)) assert.ok(joints.includes(mx), `rifleman rig has ${mx}`)

// aliasing keeps the model's own names, adds Fogline's, and copes with an exporter prefix
const bones = aliasBones(new Map(joints.map((n) => [`mixamorig:${n}`, n])))
assert.equal(bones.get('pelvis'), 'Hips'); assert.equal(bones.get('upperarm_l'), 'LeftArm'); assert.equal(bones.get('Hips'), 'Hips')
assert.equal(bones.get('mixamorig:Head'), 'Head')
assert.equal(plainBone('mixamorig_Spine1'), 'Spine1')
const own = aliasBones(new Map([['pelvis', 'mine'], ['Hips', 'Hips']]))
assert.equal(own.get('pelvis'), 'mine', 'a name the model already has is left alone')
console.log('rig map tests passed')
