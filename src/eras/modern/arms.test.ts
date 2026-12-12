import assert from 'node:assert/strict'
import { MODERN_GUNS, MODERN_MELEE, modernGun, modernMelee, lurePulls, molotovBurn, MODERN_THROWN } from './arms.ts'
import { GUNS } from '../../game/rules/guns.ts'

// the plan's magazine sizes
const mags = { pistol: 15, revolver: 6, pump: 6, lever: 10, hunting: 5, carbine: 30, smg: 25, nailgun: 20 }
for (const [id, m] of Object.entries(mags)) assert.equal(modernGun(id as never).mag, m, id)
// every gun is a complete GunDef: every Fogline field present
for (const id of Object.keys(MODERN_GUNS)) { const g = modernGun(id as never); for (const k of Object.keys(GUNS.rifle)) assert.ok(k in g, `${id}.${k}`) }
assert.equal(modernGun('carbine').auto, false)
assert.ok(modernGun('nailgun').noise[0] <= 12)
assert.ok(modernGun('hunting').scope)
for (const id of Object.keys(MODERN_MELEE)) assert.ok(modernMelee(id as never).reach > 1)
assert.ok(modernMelee('axe').damage.head > modernMelee('crowbar').damage.head)
assert.equal(MODERN_THROWN.pipebomb.grenade.fuse, 3.5)
assert.ok(lurePulls({ x: 0, z: 0 }, { x: 30, z: 0 }, 5))
assert.equal(lurePulls({ x: 0, z: 0 }, { x: 36, z: 0 }, 5), false)
assert.equal(lurePulls({ x: 0, z: 0 }, { x: 1, z: 0 }, 13), false)
assert.equal(molotovBurn(1, 2), 30); assert.equal(molotovBurn(4, 2), 0); assert.equal(molotovBurn(1, 9), 0)
console.log('arms ok')
