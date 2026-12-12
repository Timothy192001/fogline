import assert from 'node:assert/strict'
import { LAYERS, LOADOUTS, protection, boneRegion, vertexThickness, loadoutFor, helmDown } from './kit.ts'

// bones -> body regions
assert.equal(boneRegion('spine_03'), 'chest')
assert.equal(boneRegion('clavicle_l'), 'chest')
assert.equal(boneRegion('spine_01'), 'belly')
assert.equal(boneRegion('pelvis'), 'hips')
assert.equal(boneRegion('lowerarm_r'), 'forearm')
assert.equal(boneRegion('index_02_l'), 'hand')
assert.equal(boneRegion('calf_l'), 'calf')
assert.equal(boneRegion('ball_r'), 'foot')
assert.equal(boneRegion('Head'), null) // the head is never layered (helmets are separate pieces)

// a hem slopes: a vertex takes the thickest layer of the triangles around it, welded copies agree
const tris = [0, 1, 2, 1, 3, 2]
const t = vertexThickness(tris, [0.02, 0], 5, [0, 1, 2, 3, 1]) // vertex 4 is a seam copy of vertex 1
assert.deepEqual([...t].map((x) => +x.toFixed(3)), [0.02, 0.02, 0.02, 0, 0.02])

// every loadout uses known layers; the knight is the best protected, the archer the lightest
for (const l of Object.values(LOADOUTS)) for (const id of Object.values(l.layers)) assert.ok(id && LAYERS[id], `${l.name}: ${id}`)
const p = Object.fromEntries(Object.entries(LOADOUTS).map(([k, l]) => [k, protection(l)]))
assert.ok(p.knight.cut > p.captain.cut && p.captain.cut > p.spear.cut && p.spear.cut > p.archer.cut, 'cut protection by rank')
assert.ok(p.knight.weight > p.archer.weight * 2, 'plate and mail weigh more than linen')
assert.ok(p.knight.cut <= 1 && p.archer.cut > 0)
// layers stack outward in a sensible order: cloth < mail < plate < surcoat over it
assert.ok(LAYERS.gambeson.t < LAYERS.mail.t && LAYERS.mail.t < LAYERS.plate.t && LAYERS.plate.t < LAYERS.livery.t)

// the cast: player -> knight, each Watch role its own loadout, survivors and the dead none
assert.equal(loadoutFor('player_woman'), LOADOUTS.knight)
assert.equal(loadoutFor('watch_spear_2'), LOADOUTS.spear)
assert.equal(loadoutFor('watch_captain'), LOADOUTS.captain)
assert.equal(loadoutFor('survivor_smith'), null)
assert.equal(loadoutFor('dead_crawler'), null)
// every Watch member and the knight share the livery colours of their side (one company at a glance)
assert.ok(Object.values(LOADOUTS).every((l) => l.livery === 'knight' || l.livery === 'watch'))

// the bascinet leaves the face open: its rim is higher in front than at the back
assert.ok(helmDown('bascinet', 0) < helmDown('bascinet', Math.PI) - 0.5)

console.log('kit tests passed')
