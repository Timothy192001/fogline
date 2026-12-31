// The period additions: pure rules only (no three, no page).
import assert from 'node:assert/strict'
import { GUNS } from '../../rules/guns.ts'
import { SFX, RECORDED } from '../../../engine/sfx.ts'
import { applyMods } from '../../rules/mods.ts'
import { upgrade } from '../../rules/armourer.ts'
import { NET } from '../../rules/trenchnet.ts'
import { DUGOUT, dugoutFloor, underRoof } from '../../rules/dugout.ts'
import { VARIANTS, REPORT, STOCK, variantDef, variantOf, fitStock, unfitStock, lookOf, type VariantKey } from './variants.ts'
import { CACHES, STOCK_PEG, stockAction, stockSwap, stockLabel, leaveBehind } from './caches.ts'
import { ECHO, echoPlan, whereAt } from './echo.ts'
import { PERIOD_SOUNDS, MAKE_ORDER, takesOf } from './sounds.ts'
import { carbineReport, officerReport, mechanism, trenchEcho, dugoutEcho, rms, brightShare, type Mechanism } from './synth.ts'
import { CARBINE, OFFICER, officerMuzzle, profileArea, shortZ } from './shapes.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; void name }
const SR = 22050

// ------------------------------------------------------------------ variants
test('variants ride on existing ids and ammunition families', () => {
  for (const key of Object.keys(VARIANTS) as VariantKey[]) {
    const d = variantDef(key), base = GUNS[VARIANTS[key].base]
    assert.equal(d.id, base.id)
    assert.equal(d.ammo, base.ammo, `${key} keeps its base ammunition`)
    assert.equal(d.feed, base.feed, `${key} keeps its base feed (the view model's reload)`)
    assert.equal(variantOf(d), key)
    assert.ok(d.name !== base.name)
  }
  assert.equal(variantDef('carbine').ammo, 'rifle')
  assert.equal(variantDef('officer').ammo, 'pistol')
})

test('the standard guns are no variant', () => {
  for (const g of Object.values(GUNS)) assert.equal(variantOf(g), null, g.id)
  assert.equal(variantOf(null), null)
})

test('the carbine is shorter, handier and louder than the service rifle', () => {
  const c = variantDef('carbine'), r = GUNS.rifle
  assert.ok(c.mag < r.mag && c.mag % 5 === 0, 'whole stripper clips')
  assert.ok(c.hipSpread < r.hipSpread)
  assert.ok((c.swap ?? 1) < 1)
  assert.ok(c.kick > r.kick)
  assert.ok(c.fx.flash > r.fx.flash && (c.flashMul ?? 1) > 1)
  assert.ok(c.range < r.range && c.damage.torso < r.damage.torso)
  assert.ok(c.noise[0] >= r.noise[0])
})

test('the long officer pistol out-ranges the self-loader', () => {
  const o = variantDef('officer'), s = GUNS.semi
  assert.ok(o.range > s.range && o.falloff.end > s.falloff.end)
  assert.ok(o.adsSpread < s.adsSpread)
  assert.equal(o.hold, 'one')
})

test('the shoulder stock: two hands, tighter, and it comes off again exactly', () => {
  const o = variantDef('officer'), st = fitStock(o)
  assert.equal(st.hold, 'two')
  assert.equal(variantOf(st), 'officerStocked')
  assert.ok(st.hipSpread < o.hipSpread && st.adsSpread < o.adsSpread && st.kick < o.kick)
  assert.ok((st.swap ?? 1) > (o.swap ?? 1), 'slower to bring up')
  assert.ok(st.name.endsWith(STOCK.suffix))
  assert.equal(fitStock(st), st, 'fitting twice does nothing')
  assert.equal(unfitStock(st), o, 'the very def it was fitted to')
  // a copy (a saved or dropped def that lost its identity) is undone by the shares
  const copy = unfitStock({ ...st })
  for (const k of ['hipSpread', 'adsSpread', 'kick', 'moveSpread', 'mobility', 'adsFov', 'range'] as const) {
    assert.ok(Math.abs((copy[k] as number) - (o[k] as number)) < 1e-9, k)
  }
  assert.equal(copy.name, o.name)
  assert.equal(copy.hold, 'one')
})

test('upgrades and mods keep a variant a variant', () => {
  const up = upgrade(variantDef('carbine'))
  assert.equal(variantOf(up), 'carbine')
  const st = fitStock(upgrade(variantDef('officer')))
  assert.equal(variantOf(st), 'officerStocked')
  assert.equal(variantOf(applyMods(variantDef('carbine'), ['mag'])), 'carbine')
})

test('looks: each variant asks for its own parts', () => {
  assert.deepEqual(lookOf('carbine'), { carbine: true, officer: false, stock: false })
  assert.deepEqual(lookOf('officer'), { carbine: false, officer: true, stock: false })
  assert.deepEqual(lookOf('officerStocked'), { carbine: false, officer: true, stock: true })
  assert.deepEqual(lookOf(null), { carbine: false, officer: false, stock: false })
})

// ------------------------------------------------------------------ shapes
test('carbine: shortened by a fifth, the sight hood clears the sight line', () => {
  assert.ok(CARBINE.length > 0.7 && CARBINE.length < 0.9)
  assert.ok(shortZ(CARBINE.rifleMuzzle) > -0.58, 'a carbine-length barrel')
  assert.ok(CARBINE.hood.y + CARBINE.hood.r > CARBINE.sightLine, 'the hood arches over the blade')
  assert.ok(CARBINE.hood.y - CARBINE.hood.r < CARBINE.sightLine)
})

test('officer: the barrel runs out in front, the blade tops at the sight line', () => {
  const m = officerMuzzle()
  assert.ok(m[2] < OFFICER.semiMuzzle[2] - 0.1)
  assert.equal(m[1], OFFICER.semiMuzzle[1])
  assert.ok(OFFICER.ramp.top < OFFICER.sightY, 'the folded tangent leaf stays under the sight line')
  assert.ok(OFFICER.sightY > OFFICER.semiMuzzle[1] + OFFICER.barrel.r1)
})

test('the stock profile is a closed, sensible board behind the grip', () => {
  const p = OFFICER.stock.profile
  assert.ok(Math.abs(profileArea(p)) > 0.015, 'a board, not a sliver')
  for (const [z, y] of p) { assert.ok(z > 0.08 && z < 0.45, `z ${z}`); assert.ok(y < -0.08 && y > -0.26, `y ${y}`) }
})

// ------------------------------------------------------------------ finds and the peg
test('the finds lie on real floors: support trench and the dugout room', () => {
  const [carbine, officer] = CACHES
  assert.equal(carbine.variant, 'carbine')
  assert.equal(carbine.at[1], NET.floor)
  assert.ok(Math.abs(carbine.at[2] - NET.support.z) < NET.half, 'inside the support trench')
  assert.ok(carbine.at[0] > NET.support.x0 && carbine.at[0] < NET.support.x1)
  assert.equal(officer.variant, 'officer')
  assert.equal(dugoutFloor(officer.at[0], officer.at[2]), officer.at[1])
  assert.ok(underRoof(officer.at[0], officer.at[2]))
  const [px, py, pz] = STOCK_PEG.at
  assert.ok(underRoof(px, pz) && py > DUGOUT.stair.bottom + 0.8 && py < DUGOUT.room.ceil)
  const dx = px - officer.at[0], dz = pz - officer.at[2]
  assert.ok(Math.hypot(dx, dz) < STOCK_PEG.radius + 1, 'the peg is by the pistol')
})

test('the peg offers to fit or unfit only with the officer pistol carried', () => {
  const o = variantDef('officer'), st = fitStock(o)
  assert.equal(stockAction(['rifle', 'pistol'], null), null)
  assert.equal(stockAction(['rifle', 'semi'], GUNS.semi), null, 'the plain self-loader takes no stock')
  assert.equal(stockAction(['rifle', 'semi'], o), 'fit')
  assert.equal(stockAction(['rifle', 'semi'], st), 'unfit')
  assert.equal(stockAction(['rifle'], o), null, 'not carried')
  assert.equal(variantOf(stockSwap('fit', o)), 'officerStocked')
  assert.equal(stockSwap('unfit', stockSwap('fit', o)), o)
  assert.ok(stockLabel('fit').length > 10 && !/avatar|bend/i.test(stockLabel('fit') + stockLabel('unfit')))
})

test('a find taken while carrying its base gun leaves the old gun behind', () => {
  const c = variantDef('carbine')
  assert.equal(leaveBehind(true, GUNS.rifle, c), true)
  assert.equal(leaveBehind(false, null, c), false)
  assert.equal(leaveBehind(true, c, c), false)
})

// ------------------------------------------------------------------ echoes
test('where: dugout under the roof, trench by depth, open otherwise', () => {
  assert.deepEqual(whereAt(true, true, 0.2), { space: 'dugout', enclosed: 1 })
  assert.deepEqual(whereAt(false, true, 0.6), { space: 'trench', enclosed: 0.6 })
  assert.deepEqual(whereAt(false, false, 0.9), { space: 'open', enclosed: 0 })
  assert.equal(whereAt(false, true, NaN).enclosed, 0)
})

test('echo plans: louder and brighter in the open, boxed in the dugout, nothing for silence', () => {
  const open = echoPlan(whereAt(false, false, 0), 1), down = echoPlan(whereAt(false, true, 1), 1), dug = echoPlan(whereAt(true, true, 1), 1)
  assert.equal(open.length, 1)
  assert.equal(open[0].name, 'period_echo_trench')
  assert.ok(open[0].volume > down[0].volume)
  assert.ok(open[0].rate > down[0].rate && down[0].rate <= 1)
  assert.equal(dug[0].name, 'period_echo_dugout')
  assert.ok(dug[1].volume < dug[0].volume * 0.3, 'only a little leaks down the stairs')
  assert.deepEqual(echoPlan(whereAt(false, false, 0), 0), [])
  for (const p of [...open, ...down, ...dug]) assert.ok(p.name in PERIOD_SOUNDS, p.name)
  // quieter reports (a muzzle cap) echo less
  assert.ok(echoPlan(whereAt(false, false, 0), 0.5)[0].volume < open[0].volume)
})

// ------------------------------------------------------------------ the sound bank
test('only new names: nothing in the trench audio is redefined or doubled', () => {
  const taken = new Set([...Object.keys(SFX), ...Object.keys(RECORDED), 'hmg', 'shotshell', 'cyl_click', 'pan_click'])
  for (const name of Object.keys(PERIOD_SOUNDS)) {
    assert.ok(!taken.has(name), `${name} already exists`)
    assert.ok(name.startsWith('period_'))
  }
  assert.ok(REPORT.carbine in PERIOD_SOUNDS && REPORT.officer in PERIOD_SOUNDS)
  assert.equal(MAKE_ORDER.length, Object.keys(PERIOD_SOUNDS).length)
  assert.ok(MAKE_ORDER.indexOf(REPORT.carbine) < 2 && MAKE_ORDER.indexOf(REPORT.officer) < 2, 'the reports first')
})

test('every period action is in the bank: bolt, cylinder, pump, pan, stock', () => {
  for (const f of ['bolt_lift', 'bolt_draw', 'bolt_push', 'bolt_turn', 'cyl_open', 'cyl_eject', 'cyl_spin', 'cyl_close', 'pump_back', 'pump_fwd', 'pan_latch', 'pan_lift', 'pan_seat', 'pan_advance', 'stock_clip']) {
    assert.ok(`period_${f}` in PERIOD_SOUNDS, f)
  }
})

test('low quality makes fewer takes', () => {
  for (const name of Object.keys(PERIOD_SOUNDS)) {
    const s = PERIOD_SOUNDS[name]
    assert.ok(s.low >= 1 && s.low <= s.takes, name)
  }
  assert.equal(takesOf(REPORT.carbine, 8000, true).length, PERIOD_SOUNDS[REPORT.carbine].low)
  assert.equal(takesOf('nope', 8000, false).length, 0)
})

// ------------------------------------------------------------------ the synthesis
const finite = (d: Float32Array) => d.every((v) => Number.isFinite(v))
const peak = (d: Float32Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

test('reports: loud, clean, deterministic, and dry after a third of a second', () => {
  for (const make of [carbineReport, officerReport]) {
    const a = make(SR, 1), b = make(SR, 1), c = make(SR, 2)
    assert.ok(finite(a))
    assert.deepEqual(a, b, 'same seed, same take')
    assert.ok(a.length !== c.length || a.some((v, i) => v !== c[i]), 'takes differ')
    assert.ok(peak(a) > 0.9 && peak(a) <= 1)
    assert.ok(rms(a, SR, 0, 0.05) > 20 * rms(a, SR, 0.3), 'no baked echo: the space adds that')
    assert.ok(Math.abs(a[a.length - 1]) < 1e-3, 'ends without a click')
  }
  // the carbine's blast is bigger and lower than the officer pistol's
  const c = carbineReport(SR, 1), o = officerReport(SR, 1)
  assert.ok(rms(c, SR, 0, 0.12) > rms(o, SR, 0, 0.12))
  assert.ok(brightShare(c, SR, 2000, 0.01, 0.15) < brightShare(o, SR, 2000, 0.01, 0.15) + 0.2)
})

test('mechanisms: short, quiet next to a shot, all different', () => {
  const kinds: Mechanism[] = ['bolt_lift', 'bolt_draw', 'bolt_push', 'bolt_turn', 'cyl_open', 'cyl_eject', 'cyl_spin', 'cyl_close', 'pump_back', 'pump_fwd', 'pan_latch', 'pan_lift', 'pan_seat', 'pan_advance', 'stock_clip']
  const seen = new Set<number>()
  for (const k of kinds) {
    const d = mechanism(SR, k, 1)
    assert.ok(finite(d), k)
    assert.ok(d.length / SR <= 0.6, `${k} is short`)
    assert.ok(peak(d) > 0.3 && peak(d) <= 0.86, `${k} under a report's peak`)
    seen.add(d.length * 1000 + Math.round(rms(d, SR) * 1e4))
  }
  assert.ok(seen.size >= kinds.length - 2, 'distinct sounds')
  // the pan's disc rings low and long; the bolt's lock click is bright and short
  assert.ok(brightShare(mechanism(SR, 'pan_seat', 1), SR, 1500) < brightShare(mechanism(SR, 'bolt_turn', 1), SR, 1500))
})

test("trench echo: silent through the engine's wall slaps, even played fast", () => {
  const pre = ECHO.slapsUntil + 0.02
  const d = trenchEcho(SR, 1, pre)
  assert.ok(finite(d))
  // the engine plays every take at up to 1.04x
  assert.equal(rms(d, SR, 0, ECHO.slapsUntil * 1.04), 0)
  assert.ok(rms(d, SR, pre, pre + 0.5) > 0.05)
  assert.ok(rms(d, SR, 1.0, 1.6) > 0.005, 'a long roll off the field')
  assert.ok(rms(d, SR, 1.0, 1.6) < rms(d, SR, pre, pre + 0.4))
})

test("dugout echo: dull while the engine's slaps play, boomy, short", () => {
  const d = dugoutEcho(SR, 1, ECHO.dugoutLowUntil)
  assert.ok(finite(d))
  assert.ok(brightShare(d, SR, ECHO.dugoutLowUntil, 0, ECHO.slapsUntil) < 0.2, 'little above 500 Hz early')
  assert.ok(rms(d, SR, 0, 0.2) > rms(d, SR, 0.8))
  assert.ok(d.length / SR <= 1.25)
})

test('no forbidden words in any player-facing text', () => {
  const text = [...Object.values(VARIANTS).map((v) => v.blurb + (v.over.name ?? '')), stockLabel('fit'), stockLabel('unfit')].join(' ')
  assert.ok(!/avatar|bend(er)?\b/i.test(text))
})

console.log(`periodAdditions: ${n} tests passed`)
