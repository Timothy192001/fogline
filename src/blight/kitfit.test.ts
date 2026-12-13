// Step 52: the layered kit (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { PIECES, LOADOUTS, LIVERY, checkLoadout, protection, burden, loadoutFor, regionMargin, helmetGeometry, type Frame } from './kitfit.ts'
import { CAST } from './cast.ts'

// every loadout follows the slot rules
for (const [name, ids] of Object.entries(LOADOUTS)) assert.deepEqual(checkLoadout(ids), [], name)
// and the rules catch mistakes
assert.ok(checkLoadout(['gambeson', 'gambeson']).length > 0, 'two pieces in one slot and layer')
assert.ok(checkLoadout(['mail_shirt', 'nonsense']).some((x) => /unknown/.test(x)))
assert.ok(checkLoadout(['coif', 'hood']).length > 0, 'coif and hood share a layer')

// layers stack outward: under -> body -> armour -> over
const off = (id: string) => PIECES[id].offset
assert.ok(off('gambeson') < off('mail_shirt') && off('mail_shirt') < off('breastplate') && off('breastplate') < off('surcoat'))
assert.ok(off('coat_of_plates') < off('tabard'))

// protection: layers combine as 1 - product(1 - p), never past 1, and more layers never protect less
const k = LOADOUTS.knight, a = LOADOUTS.watch_archer
for (const d of ['cut', 'blunt', 'pierce'] as const) {
  const pk = protection(k, 'torso', d), pa = protection(a, 'torso', d)
  assert.ok(pk > pa && pk < 1, `knight torso ${d}`)
  assert.ok(Math.abs(protection(['gambeson'], 'torso', d) - PIECES.gambeson.protect[d]) < 1e-9)
}
const two = protection(['gambeson', 'mail_shirt'], 'torso', 'cut')
assert.ok(Math.abs(two - (1 - (1 - 0.25) * (1 - 0.55))) < 1e-9)
assert.equal(protection(k, 'torso', 'cut') > protection(k, 'legs', 'cut'), true)
assert.equal(protection([], 'head', 'cut'), 0)
// mail stops cuts better than blows; plate the opposite of cloth
assert.ok(PIECES.mail_shirt.protect.cut > PIECES.mail_shirt.protect.blunt)
assert.ok(PIECES.gambeson.protect.blunt > PIECES.gambeson.protect.pierce)
// burden: the knight is louder and more tiring than an archer
assert.ok(burden(k).noise > burden(a).noise && burden(k).stamina > burden(a).stamina)

// who wears what: both player looks are knights, all the Watch dressed, everyone in the livery
assert.equal(loadoutFor('player_man'), 'knight')
assert.equal(loadoutFor('player_woman'), 'knight')
for (const c of CAST.filter((c) => c.role === 'watch' || c.role === 'player')) {
  const lo = loadoutFor(c.id)
  assert.ok(lo && LOADOUTS[lo], c.id)
  assert.ok(LOADOUTS[lo!].some((p) => PIECES[p].look.kind === 'livery'), `${c.id} wears the livery`)
}
assert.equal(loadoutFor('survivor_farmer'), null)
assert.ok(LIVERY.left !== LIVERY.right)
// the captain is closest to the knight; archers lightest
const share = (x: string[]) => x.filter((p) => k.includes(p)).length
assert.ok(share(LOADOUTS.watch_captain) >= Math.max(share(LOADOUTS.watch_spear), share(LOADOUTS.watch_crossbow), share(LOADOUTS.watch_archer)))
assert.ok(burden(LOADOUTS.watch_archer).stamina <= burden(LOADOUTS.watch_crossbow).stamina)
// knight pieces from the plan
for (const p of ['gambeson', 'mail_shirt', 'surcoat', 'coif', 'bascinet', 'gauntlets', 'chausses', 'sabatons']) assert.ok(k.includes(p), p)
assert.ok(k.includes('breastplate') || k.includes('coat_of_plates'))

// regions: margins, hems and the face hole
const f: Frame = { lo: 0, H: 1.8, hx: 0, hz: 0, hr: 0.1 }
assert.equal(regionMargin(PIECES.gambeson.region, 'hand_l', 0, 1, 0, f), null, 'hands are not in a gambeson')
assert.ok(regionMargin(PIECES.gambeson.region, 'spine_02', 0, 1.2, 0.1, f)! > 0)
assert.ok(regionMargin(PIECES.gambeson.region, 'thigh_l', 0, 0.5, 0, f)! < 0, 'below its hem')
const face = regionMargin(PIECES.coif.region, 'Head', 0, 0.9 * 1.8, 0.09, f)!
const back = regionMargin(PIECES.coif.region, 'Head', 0, 0.9 * 1.8, -0.09, f)!
assert.ok(face < 0 && back > 0, 'the face is open, the back of the head covered')

// helmets: a shell bigger than the skull, a kettle hat's brim wider still, a bascinet open at the face
const [bas] = helmetGeometry('bascinet', 0.1, 0.12, 0.11)
bas.computeBoundingBox()
assert.ok(bas.boundingBox!.max.y > 0.12 && bas.boundingBox!.max.x >= 0.099)
const [cap, brim] = helmetGeometry('kettle', 0.1, 0.12, 0.11)
brim.computeBoundingBox(); cap.computeBoundingBox()
assert.ok(brim.boundingBox!.max.x > cap.boundingBox!.max.x + 0.03)
console.log('kitfit tests passed')
