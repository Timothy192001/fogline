// The trench adapter's pure parts: the period-gun registry, the weighted shoulder recoil, the wear
// tiles and the lens / floor helpers. No three, no page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GUNS, type GunId } from '../rules/guns.ts'
import { createRegistry, trenchGuns } from './registry.ts'
import { ROLES, ROLE_WEAR } from './profiles.ts'
import { SHOULDER, ShoulderRecoil, freeRecoil, shotKick, type RecoilSpec } from './recoil.ts'
import { Velocity, floorBelow, lensScale, quality, tileMeans, tileSide, wearTile } from './surface.ts'
import { finishTile } from '../../shared/arsenal/finish.ts'

const here = new URL('.', import.meta.url)
const read = (p: string) => readFileSync(new URL(p, here).pathname, 'utf8')
const near = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} vs ${b}`)

// ---------------------------------------------------------------- every gun registers itself
// (each trench gun has its own file in guns/; later steps add override files beside them)
const files = (Object.keys(GUNS) as GunId[]).map((id) => `${id}.ts`)
for (const f of files) {
  const src = read('./guns/' + f)
  assert.ok(!/from ['"]three['"]/.test(src.replace(/import type[^\n]*\n/g, '')), `${f}: gun files stay plain data`)
  assert.ok(/registerTrenchGun\(/.test(src), `${f}: registers itself`)
  await import(new URL('./guns/' + f, here).href)
}
for (const id of Object.keys(GUNS) as GunId[]) {
  const p = trenchGuns.profile(id)!
  assert.ok(p, `${id} has a base profile`)
  assert.equal(p.id, id)
  assert.ok(p.recoil.mass > 0 && p.recoil.impulse >= 0, `${id}: physical recoil numbers`)
  for (const [role, w] of Object.entries(p.wear)) {
    assert.ok((ROLES as readonly string[]).includes(role), `${id}: ${role} is a stock material role`)
    assert.ok(w && w.bump >= 0 && w.bump < 1 && w.rough > 0 && w.repeat.every((r) => r > 0), `${id}: ${role} wear is sane`)
  }
  // a report means a flash; the fuel and coil guns keep the stock (none)
  assert.equal(p.flash === null, GUNS[id].feed === 'fuel' || id === 'coil', `${id}: flash`)
  if (p.flash) assert.ok(p.flash.size > 0.05 && p.flash.size < 0.4, `${id}: flash size`)
}
// The adapter loads the folder with a glob, and the view model only loads the adapter lazily, so a
// later period-gun step adds a file to guns/ and touches nothing else.
const index = read('./index.ts')
assert.match(index, /import\.meta\.glob\(\[?'\.\/guns\/\*\.ts'/)
const vm = read('../viewmodel.ts')
assert.match(vm, /import\('\.\/trenchArsenal\/index\.ts'\)/)
assert.ok(!/^import (?!type)[^\n]*trenchArsenal/m.test(vm), 'viewmodel.ts has no static runtime import of the adapter')
assert.ok(!/['"]\.\.\/\.\.\/modes\//.test(index) && !/bodycamTrial/.test(index), 'the adapter does not reach into the Bodycam mode')

// ---------------------------------------------------------------- registry merging
{
  const r = createRegistry()
  const base: RecoilSpec = { mass: 4, impulse: 11, rise: 1.6, roll: 0.05, yaw: 0.04, stock: true }
  assert.equal(r.profile('rifle'), null, 'nothing registered: stock gun')
  r.register({ id: 'rifle', priority: 20, recoil: { rise: 9 } })
  assert.equal(r.profile('rifle'), null, 'an override without its base leaves the stock gun')
  const undoBase = r.register({ id: 'rifle', base: true, wear: { wood: ROLE_WEAR.wood, steel: ROLE_WEAR.steel }, recoil: base, flash: { size: 0.2 } })
  // later steps' overrides: applied over the base whatever order the glob loads them in
  r.register({ id: 'rifle', wear: { wood: { seed: 99 }, steel: null, sling: { finish: 'mud' } }, flash: { size: 0.25 }, reflect: 0.9 })
  const p = r.profile('rifle')!
  assert.equal(p.recoil.rise, 9, 'priority 20 lands last')
  assert.equal(p.recoil.mass, 4)
  assert.equal(p.wear.wood?.seed, 99)
  assert.equal(p.wear.wood?.finish, 'walnut', 'partial wear keeps the rest')
  assert.equal(p.wear.steel, undefined, 'null takes a role back to stock')
  assert.equal(p.wear.sling?.finish, 'mud')
  assert.equal(p.flash?.size, 0.25)
  assert.equal(p.reflect, 0.9)
  const order: number[] = []
  r.register({ id: 'rifle', priority: 30, decorate: () => { order.push(30) } })
  r.register({ id: 'rifle', priority: 5, decorate: () => { order.push(5) } })
  for (const d of r.decorators('rifle')) d({} as never)
  assert.deepEqual(order, [5, 30])
  r.register({ id: 'rifle', priority: 40, flash: null })
  assert.equal(r.profile('rifle')!.flash, null)
  undoBase()
  assert.equal(r.profile('rifle'), null, 'unregistering the base drops the gun back to stock')
  assert.deepEqual(r.ids(), ['rifle'])
}

// ---------------------------------------------------------------- weighted shoulder recoil
const rifle = trenchGuns.profile('rifle')!.recoil
const revolver = trenchGuns.profile('pistol')!.recoil
const lmg = trenchGuns.profile('mg')!.recoil
const shotgun = trenchGuns.profile('shotgun')!.recoil

/** Fire once and follow it at `rate` Hz: the peaks and when it has settled. */
function trace(spec: RecoilSpec, rate: number, ads = 0, seed = 5) {
  const r = new ShoulderRecoil(seed)
  r.fire(spec, ads)
  const peak = { z: 0, pitch: 0, dip: 0 }
  let settled = -1, at = { z: 0, pitch: 0 }
  for (let n = 1; n <= rate * 2; n++) {
    const o = r.step(1 / rate)
    peak.z = Math.max(peak.z, o.z)
    peak.pitch = Math.max(peak.pitch, o.pitch)
    peak.dip = Math.min(peak.dip, o.pitch)
    if (n === rate / 10) at = { z: o.z, pitch: o.pitch }
    if (settled < 0 && n > rate * 0.1 && Math.abs(o.z) < 1e-3 && Math.abs(o.pitch) < 2e-3) settled = n / rate
  }
  return { peak, settled, at, rest: r.settling }
}
{
  const phone = trace(rifle, 30), desktop = trace(rifle, 120)
  // the same shot at 30 and 120 Hz (fixed substeps in the shared spring)
  near(phone.at.z, desktop.at.z, 1e-6, 'z at 100 ms')
  near(phone.at.pitch, desktop.at.pitch, 1e-6, 'pitch at 100 ms')
  // a shouldered rifle: a few centimetres into the shoulder and a few degrees of flip, about as the stock spring
  assert.ok(desktop.peak.z > 0.02 && desktop.peak.z < 0.07, `rifle shove ${desktop.peak.z}`)
  assert.ok(desktop.peak.pitch > 0.03 && desktop.peak.pitch < 0.12, `rifle flip ${desktop.peak.pitch}`)
  // the weight settling: the muzzle drops a touch past its rest before it comes home
  assert.ok(desktop.peak.dip < -0.001, 'settles through a small overshoot')
  assert.ok(desktop.settled > 0.2 && desktop.settled < 0.9, `settled in ${desktop.settled}s`)
  assert.equal(desktop.rest, false, 'still after two seconds')
}
{
  // on the sights (cheek on the stock) the gun is braced: less flip, a little less shove
  const hip = trace(rifle, 120, 0), ads = trace(rifle, 120, 1)
  near(ads.peak.pitch / hip.peak.pitch, SHOULDER.braced.rotate, 0.04, 'braced flip')
  assert.ok(ads.peak.z < hip.peak.z && ads.peak.z > 0.7 * hip.peak.z)
  // Steady Hand: the kick scale goes straight through
  near(shotKick(rifle, 0, 0.5).back, shotKick(rifle, 0, 1).back / 2, 1e-12)
  assert.equal(shotKick(rifle, 0, 0).rise, 0)
}
{
  // physics ordering: the shotgun shoves hardest, the heavy machine gun barely moves per round,
  // the revolver (no stock) flips the most
  assert.ok(freeRecoil(shotgun) > freeRecoil(rifle) && freeRecoil(rifle) > freeRecoil(lmg))
  const s = trace(shotgun, 120), m = trace(lmg, 120), p = trace(revolver, 120), r = trace(rifle, 120)
  assert.ok(s.peak.z > r.peak.z && r.peak.z > m.peak.z * 2)
  assert.ok(p.peak.pitch > 2 * r.peak.pitch)
  assert.ok(p.peak.z < r.peak.z, 'the wrists take the revolver\'s shove')
  // a heavy load in a light gun can't throw it off screen
  assert.ok(shotKick({ mass: 0.1, impulse: 99, rise: 1, roll: 0, yaw: 0, stock: true }, 0).back <= SHOULDER.maxShove)
}
{
  // a machine-gun burst climbs (the body's slow spring builds up), then drags back down
  const r = new ShoulderRecoil(3)
  const dt = 1 / 60
  const one = trace(lmg, 60).peak.pitch
  let top = 0
  for (let shot = 0; shot < 12; shot++) {
    r.fire(lmg, 0)
    for (let i = 0; i < 6; i++) top = Math.max(top, r.step(dt).pitch)
  }
  assert.ok(top > 1.5 * one, `burst climbs ${top} vs one shot ${one}`)
  for (let i = 0; i < 90; i++) r.step(dt)
  assert.ok(Math.abs(r.out.pitch) < 0.2 * top, 'comes back down')
  // the receiver rattles while the bolt runs, not once it's home
  const quiet = new ShoulderRecoil(4)
  quiet.fire(lmg, 0)
  let x = 0
  for (let i = 0; i < 6; i++) x = Math.max(x, Math.abs(quiet.step(1 / 240).x))
  assert.ok(x > 0 && x <= (lmg.rattle ?? 0) + 1e-9)
  quiet.reset()
  assert.equal(quiet.step(1 / 60).x, 0)
}

// ---------------------------------------------------------------- wear tiles and helpers
assert.equal(quality('low'), 'low')
assert.equal(quality('nonsense'), 'auto')
for (const q of ['auto', 'low', 'medium', 'high'] as const) assert.ok(tileSide(q) <= 512, 'shared textures stay small')
assert.equal(tileSide('low'), 128)
assert.equal(tileSide('auto'), 128, 'phones (auto) get the low tile')
{
  const t = finishTile('walnut', 'low', 11)
  const m = tileMeans(t.surface)
  assert.ok(m.rough > 0.2 && m.rough < 0.8 && m.metal === 0)
  // the wear keeps the stock gun's average roughness and metalness (it only adds the variation)
  for (const role of ['wood', 'steel', 'dark'] as const) {
    const w = ROLE_WEAR[role]
    const stock = { roughness: role === 'wood' ? 0.48 : 0.46, metalness: role === 'wood' ? 0 : 0.6 }
    const tile = wearTile(w, 'low', stock)
    const mean = tileMeans(tile.surface)
    near(tile.roughness * mean.rough, stock.roughness * w.rough, 1e-9, `${role} roughness average`)
    if (tile.metal) near(tile.metalness * mean.metal, stock.metalness * w.metal, 1e-9, `${role} metal average`)
    else assert.equal(tile.metalness, stock.metalness)
    assert.equal(tile.side, 128)
  }
}
{
  assert.equal(lensScale(54, 54), 1)
  // the world's wider lens shows the same point closer to the middle: spread it out to match
  near(lensScale(72, 54), Math.tan(36 * Math.PI / 180) / Math.tan(27 * Math.PI / 180), 1e-12)
  assert.ok(lensScale(40, 54) < 1, 'on the sights the world lens narrows')
  // standing: eye height; crouched (eye lower) the ground ray wins; no ray: eye height
  near(floorBelow(1.62, 1.62, 0), 0, 1e-12)
  near(floorBelow(1.08, 1.62, 0), 0, 1e-12)
  near(floorBelow(2.12, 1.62, 0), 0.5, 1e-12, 'on the fire step above the trench floor')
  near(floorBelow(1.62, 1.62, null), 0, 1e-12)
  near(floorBelow(1.62, 1.62, 5), 0, 1e-12, 'a hit above the eye is not the floor')
  const v = new Velocity()
  for (let i = 0; i <= 60; i++) v.step(1 / 60, i * 0.05, 0)
  near(v.x, 3, 0.05, 'walking speed')
  v.step(1 / 60, 500, 0)
  assert.equal(v.x, 0, 'a respawn is not a walk')
}
console.log('trench arsenal: ok')
