import assert from 'node:assert/strict'
import { trimReflection } from './wardWarningLamp.ts'
import {
  INDICATOR, filament, luminance, pilotDrive, powerIndicator,
  type PilotReading, type Swatch, type Tinted,
} from './wardPowerIndicator.ts'

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`)
const same = (a: Swatch, b: Swatch) => { near(a.r, b.r); near(a.g, b.g); near(a.b, b.b) }

// A plain stand-in for the lamp group, holding its three materials. Only the
// two glow materials are returned to the indicator; the iron is lit by the
// flashlight and must never be touched.
interface Lamp { glass: Tinted; tint: Tinted; iron: Tinted }
function lamp(): Lamp {
  return {
    glass: { color: { r: 1, g: 1, b: 1 } },
    tint: { color: { r: 1, g: 1, b: 1 } },
    iron: { color: { r: 0.29, g: 0.25, b: 0.22 } },
  }
}
const accents = (l: Lamp) => [l.glass, l.tint]
/** What the level flow does: copy the original white, scale by a level. */
const pilot = (level: number): PilotReading => ({ color: { r: level, g: level, b: level } })

// The pilot reading itself.
near(luminance({ r: 1, g: 1, b: 1 }), 1)
near(pilotDrive(pilot(1)), 1)
near(pilotDrive(pilot(0.5)), 0.5)
near(pilotDrive(pilot(0)), 0)
assert.equal(pilotDrive(pilot(1.6)), 1) // a surge does not push the lamp past its design
near(pilotDrive({ color: { r: NaN, g: Infinity, b: -1 } }), 0)
near(pilotDrive({ color: { r: 1, g: 1, b: 1 }, opacity: 0.25, transparent: true }), 0.25)
near(pilotDrive({ color: { r: 1, g: 1, b: 1 }, opacity: 0.25, transparent: false }), 1)
assert.equal(pilotDrive(pilot(0.3), 0), 1) // a broken reference cannot black the lamp out

// The filament. Full drive is the identity, red always leads the cooler
// channels, and every channel is monotonic in the drive.
same(filament(1), { r: 1, g: 1, b: 1 })
same(filament(0), { r: 0, g: 0, b: 0 })
same(filament(NaN), { r: 0, g: 0, b: 0 })
same(filament(3), { r: 1, g: 1, b: 1 })
{
  let last = filament(0)
  for (let i = 1; i <= 100; i++) {
    const k = filament(i / 100)
    assert.ok(k.r > last.r && k.g > last.g && k.b >= last.b)
    assert.ok(k.g <= k.r && k.b <= k.r)
    last = k
  }
}

// Full power. The first frame captures the baseline and leaves it exact.
{
  const l = lamp()
  const indicator = powerIndicator(accents)
  near(indicator.sync(l, pilot(1))!, 1)
  same(l.glass.color, { r: 1, g: 1, b: 1 })
  same(l.tint.color, { r: 1, g: 1, b: 1 })
  same(l.iron.color, { r: 0.29, g: 0.25, b: 0.22 })
}

// A sag. Both accents fall in the same call, by the same factors, deeper
// than the pilot (filament light), and redder than they were.
{
  const l = lamp()
  l.glass.color.r = 0.9 // a non-white baseline is kept proportionally
  const indicator = powerIndicator(accents)
  indicator.sync(l, pilot(1))
  near(indicator.sync(l, pilot(0.5))!, 0.5)
  const k = filament(0.5)
  same(l.glass.color, { r: 0.9 * k.r, g: k.g, b: k.b })
  same(l.tint.color, k)
  assert.ok(l.tint.color.r < 0.5, 'the lamp dims at least as hard as the pilot')
  assert.ok(l.tint.color.g / l.tint.color.r < 1, 'a sagging filament reddens')
  same(l.iron.color, { r: 0.29, g: 0.25, b: 0.22 })

  // The stopped engine: the level flow leaves the pilot at about 6 %. The
  // brightest pixel of the reflection strip (additive, below bloom) and the
  // hot band of the glass (vertex red up to 1.8) must both read as black.
  indicator.sync(l, pilot(0.06))
  const peak = Math.max(...trimReflection().color.filter((_, i) => i % 3 === 0))
  assert.ok(peak * l.tint.color.r < 1 / 2048, 'header line is gone')
  assert.ok(1.8 * l.glass.color.r < 1 / 128, 'glass is black')
}

// Recovery without cumulative dimming. Many sags, partial recoveries and
// flickers end exactly on the original values, never a fraction of them.
{
  const l = lamp()
  l.tint.color.g = 0.5
  const original = accents(l).map(t => ({ ...t.color }))
  const indicator = powerIndicator(accents)
  let seed = 7
  for (let frame = 0; frame < 600; frame++) {
    seed = (seed * 16807) % 2147483647
    indicator.sync(l, pilot(0.06 + 0.94 * (seed / 2147483647)))
  }
  indicator.sync(l, pilot(1))
  accents(l).forEach((t, i) => same(t.color, original[i]))
  // Halfway twice is still halfway, not a quarter.
  indicator.sync(l, pilot(0.5))
  const once = { ...l.glass.color }
  indicator.sync(l, pilot(0.5))
  same(l.glass.color, once)
}

// Absent pilot: an untouched lamp is never written to, so whatever another
// module does to it stands. A pilot that disappears mid-sag puts the lamp
// back to its own values, once.
{
  const l = lamp()
  let writes = 0
  const watched = (t: Tinted): Tinted => ({
    color: new Proxy(t.color, { set(target, key, value) { writes++; return Reflect.set(target, key, value) } }),
  })
  const glass = watched(l.glass), tint = watched(l.tint)
  const indicator = powerIndicator(() => [glass, tint])
  for (let i = 0; i < 10; i++) assert.equal(indicator.sync(l, undefined), undefined)
  assert.equal(writes, 0)

  indicator.sync(l, pilot(0.4))
  assert.ok(writes > 0)
  indicator.sync(l, undefined)
  same(l.glass.color, { r: 1, g: 1, b: 1 })
  same(l.tint.color, { r: 1, g: 1, b: 1 })
  writes = 0
  for (let i = 0; i < 10; i++) indicator.sync(l, undefined)
  assert.equal(writes, 0)
}

// No lamp: nothing to do, even with a running generator.
{
  const indicator = powerIndicator(accents)
  assert.equal(indicator.sync(undefined, pilot(1)), undefined)
  assert.equal(indicator.sync(undefined, pilot(0)), undefined)
}

// Hall replacement. The old lamp gets its values back as it goes, the new
// lamp's baseline is its own (not the dimmed values of the old one), and the
// accent list is collected once per lamp rather than every frame.
{
  let collected = 0
  const indicator = powerIndicator((l: Lamp) => { collected++; return accents(l) })
  const first = lamp()
  indicator.sync(first, pilot(1))
  indicator.sync(first, pilot(0.3))
  indicator.sync(first, pilot(0.3))
  assert.equal(collected, 1)
  assert.ok(first.glass.color.r < 0.1)

  const second = lamp()
  second.tint.color.r = 0.8
  near(indicator.sync(second, pilot(0.3))!, 0.3)
  assert.equal(collected, 2)
  same(first.glass.color, { r: 1, g: 1, b: 1 })
  same(first.tint.color, { r: 1, g: 1, b: 1 })
  const k = filament(0.3)
  same(second.tint.color, { r: 0.8 * k.r, g: k.g, b: k.b })
  indicator.sync(second, pilot(1))
  same(second.tint.color, { r: 0.8, g: 1, b: 1 })

  // The hall goes away between halls: a dimmed lamp is restored at once.
  indicator.sync(second, pilot(0.2))
  indicator.sync(undefined, undefined)
  same(second.tint.color, { r: 0.8, g: 1, b: 1 })
  same(second.glass.color, { r: 1, g: 1, b: 1 })
  // And the same lamp object coming back is a fresh binding.
  indicator.sync(second, pilot(1))
  assert.equal(collected, 3)
}

// Detach restores the original values and releases the lamp, and is safe
// to call more than once or before anything was bound.
{
  const l = lamp()
  const indicator = powerIndicator(accents)
  indicator.detach()
  indicator.sync(l, pilot(0.25))
  indicator.detach()
  indicator.detach()
  same(l.glass.color, { r: 1, g: 1, b: 1 })
  same(l.tint.color, { r: 1, g: 1, b: 1 })
  // After detach, a later sync is a fresh start, not a write to the old one.
  const other = lamp()
  indicator.sync(other, pilot(0.25))
  same(l.glass.color, { r: 1, g: 1, b: 1 })
  assert.ok(other.glass.color.r < 0.1)
}

// The hook runs after every update and the lamp's own mount, but before the
// puddle mirror draws the hall.
assert.ok(INDICATOR.order > 0 && INDICATOR.order < 95)
