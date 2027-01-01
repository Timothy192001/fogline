// The day's script over the repeating front, as numbers. No three, no page.
import assert from 'node:assert/strict'
import {
  Mission, PHASES, SCRIPT, barrageTarget, bombardTarget, retryPhase, scriptFor, seeded, startPhase,
  type Cue, type MissionInput, type Phase,
} from './mission.ts'
import { Assault, PITCH, STAND_TO, guardCount } from './assault.ts'
import { START, fits, inTrench } from './layout.ts'

// ---------------------------------------------------------------- the script alone

const base: MissionInput = {
  dt: 0.05, x: START.x, z: START.z, phase: 'forming', stage: 'ready', standing: 1,
  attackers: 0, atWire: 0, pending: 0, snagged: false,
}
function run(m: Mission, seconds: number, input: Partial<MissionInput> = {}, until?: (m: Mission) => boolean) {
  const cues: Cue[] = []
  for (let t = 0; t < seconds && !until?.(m); t += base.dt) cues.push(...m.step({ ...base, ...input }))
  return cues
}

// The first section plays the whole day, in order.
const day = new Mission(1)
assert.equal(day.phase, 'standTo')
assert.ok(day.holding)
const seen: Phase[] = [day.phase]
const all: Cue[] = []
for (let i = 0; i < 4000 && day.phase !== 'whistle'; i++) {
  all.push(...day.step(base))
  if (seen.at(-1) !== day.phase) seen.push(day.phase)
}
assert.deepEqual(seen, ['standTo', 'barrage', 'assault', 'lull', 'bombard', 'whistle'])
assert.ok(!day.holding, 'the whistle lets the front go')
const waves = all.filter(c => c.kind === 'wave')
assert.deepEqual(waves.map(c => c.kind === 'wave' && c.count), [...scriptFor(1, false).waves])
const shells = all.filter(c => c.kind === 'shell')
assert.ok(shells.some(c => c.kind === 'shell' && !c.ours) && shells.some(c => c.kind === 'shell' && c.ours), 'their barrage, then our guns')
assert.ok(all.some(c => c.kind === 'flare'), 'rockets over their assault')
assert.ok(all.some(c => c.kind === 'sound' && c.name === 'whistle'), 'whistles down the line')
assert.ok(all.filter(c => c.kind === 'radio').length >= 8, 'the radio talks the day through')
for (const c of all) if (c.kind === 'radio') assert.ok(c.text.length > 4 && c.time > 1)
// Then it follows the front: out over the bags, into their trench, taken.
run(day, 1, { phase: 'advance', stage: 'ready' })
assert.equal(day.phase, 'whistle', 'still in the bay')
const nag = run(day, SCRIPT.nag + 0.5, { phase: 'advance', stage: 'ready' })
assert.ok(nag.some(c => c.kind === 'radio'), 'told to go over if he waits')
run(day, 0.1, { phase: 'advance', stage: 'climb' })
assert.equal(day.phase, 'push')
const snag = run(day, 1, { phase: 'advance', stage: 'cross', snagged: true })
assert.ok(snag.some(c => c.kind === 'radio' && /wire/i.test(c.text)), 'told how to get off the wire')
run(day, 0.1, { phase: 'advance', stage: 'drop' })
assert.equal(day.phase, 'storm')
run(day, 0.1, { phase: 'secured', stage: 'clear' })
assert.equal(day.phase, 'won')
assert.deepEqual(run(day, 5, { phase: 'secured' }), [], 'nothing more once taken')

// While their men are still out, the next wave waits (up to its timeout).
const hold = new Mission(1, false, 'assault')
run(hold, 3, { attackers: 3 })
assert.equal(hold.wave, 1)
run(hold, 20, { attackers: 2 })
assert.equal(hold.wave, 1, 'not while the first is still coming')
run(hold, SCRIPT.waveTimeout, { attackers: 1 })
assert.equal(hold.wave, 2, 'unless it has been out there too long')
// Men still to leave their line count as out.
run(hold, 10, { attackers: 0, pending: 2 })
assert.equal(hold.wave, 2)

// Three of theirs at our wire at once and the line is broken.
const breach = new Mission(1, false, 'assault')
run(breach, 4, { attackers: 4 })
assert.ok(!run(breach, SCRIPT.hold - 0.5, { attackers: 4, atWire: SCRIPT.breach }).some(c => c.kind === 'lose'), 'a moment to shoot them down')
assert.equal(breach.phase, 'assault')
const lost = run(breach, 1, { attackers: 4, atWire: SCRIPT.breach })
assert.ok(lost.some(c => c.kind === 'lose' && c.reason === 'overrun'))
assert.equal(breach.phase, 'lost')
assert.ok(!breach.holding)
assert.equal(retryPhase(breach), 'assault', 'their attack again, not the whole day')
// Killed after the whistle: our guns, then the whistle again.
const late = new Mission(1, false, 'whistle')
run(late, 1, { phase: 'advance', stage: 'cross' })
run(late, 0.1, { phase: 'down', stage: 'cross' })
assert.equal(late.phase, 'lost')
assert.equal(retryPhase(late), 'bombard')

// Later sections keep the front rolling: our guns and the whistle in seconds,
// with a counter-attack of theirs first every few sections.
for (let section = 2; section < 40; section++) {
  const s = scriptFor(section, section % 2 === 0)
  const m = new Mission(section, section % 2 === 0)
  const order: Phase[] = [m.phase]
  let t = 0
  for (; t < 200 && m.phase !== 'whistle'; t += base.dt) {
    m.step(base)
    if (order.at(-1) !== m.phase) order.push(m.phase)
  }
  if (section % SCRIPT.counter === 0) {
    assert.deepEqual(order, ['standTo', 'barrage', 'assault', 'lull', 'bombard', 'whistle'])
    assert.ok(s.waves[0] >= 2 && s.waves[0] <= (section % 2 === 0 ? 3 : 5))
  } else {
    assert.deepEqual(order, ['standTo', 'bombard', 'whistle'])
    assert.ok(t < 9, `section ${section} goes in ${t.toFixed(1)} s`)
  }
}

// Their shells never land in our trench; ours land on their line.
const r = seeded(3)
for (let i = 0; i < 4000; i++) {
  const z = -20 + r() * 24
  const t = barrageTarget(r, z)
  assert.ok(!inTrench(t.x, t.z), 'no shell of theirs in our trench')
  assert.ok(t.size > 0 && t.size <= 1)
  const o = bombardTarget(r, z)
  assert.ok(o.x < -12 && o.x > -PITCH - 10, 'ours on their side of the field')
}
assert.equal(seeded(4)(), seeded(4)(), 'the same day every time')

assert.equal(startPhase(''), 'standTo')
assert.equal(startPhase('?mode=bodycam-trench-warfare&phase=bombard'), 'bombard')
assert.equal(startPhase('?phase=storm'), 'whistle', 'past the whistle is the front\'s own')
assert.equal(startPhase('?phase=nonsense'), 'standTo')
assert.ok(PHASES.includes('whistle'))

// ---------------------------------------------------------------- over the front

// The script and the front together, the way modules/mission.ts runs them:
// the wearer stands to on the fire step (facing the parapet) until the whistle.
function front(seed: number, lite = false, start: Phase = 'standTo') {
  const a = new Assault(seeded(seed), lite)
  const p = { x: Number(START.x), y: 0, z: Number(START.z) }
  let m = new Mission(a.section, lite, start)
  a.standTo()
  let pending = 0, last: string = a.phase, section = a.section
  const log: Cue[] = []
  /** The wearer on the step shoots the men who reach our wire, one at a time. */
  let shooting = true, aim = 0
  const frame = (dt: number, dx = 0, yaw = Math.PI / 2) => {
    const close = a.waves.find(w => w.hp > 0 && w.stage === 'wire')
    aim = close && shooting && a.phase === 'forming' ? aim + dt : 0
    if (close && aim > 1.6) { a.combat.hurt(close, 200); aim = 0 }
    if (a.phase === 'forming' && (a.section !== section || last === 'down')) {
      m = new Mission(a.section, lite, a.section !== section ? 'standTo' : retryPhase(m))
      section = a.section
      pending = 0
      if (m.holding) a.standTo()
    }
    last = a.phase
    const cues = m.step({ dt, x: p.x, z: p.z, phase: a.phase, stage: a.stage, standing: a.combat.lift,
      attackers: a.attackers, atWire: a.atWire, pending, snagged: false })
    for (const c of cues) {
      if (c.kind === 'wave') pending += c.count
      if (c.kind === 'lose') a.lose(c.reason, p)
    }
    log.push(...cues)
    if (pending) pending -= a.sendWave(pending)
    a.held = a.engaged = m.holding
    a.walk(p, dx * dt, 0, dt)
    a.tick(dt, p, yaw, Math.abs(dx))
  }
  return { a, p, get m() { return m }, frame, log, idle() { shooting = false } }
}

{
  const { a, p, frame, log, m } = front(11)
  const guards = a.guards.filter(g => g.hp > 0).map(g => g.hp)
  assert.ok(a.waves.every(w => w.stage === 'reserve' && !w.hp), 'their waves wait out of sight')
  assert.ok(a.men.filter(x => x.role === 'assault' && !a.waves.includes(x)).every(x => !x.hp), 'the counterattack too')
  // The squad cannot be sent over before the whistle.
  for (let t = 0; t < 1; t += 1 / 30) frame(1 / 30)
  a.combat.command('advance', p)
  let sent = 0, hit = false, low = 100
  for (let t = 0; t < 200 && a.phase === 'forming'; t += 1 / 30) {
    frame(1 / 30)
    sent = Math.max(sent, a.attackers)
    low = Math.min(low, a.health)
    if (a.health < 100) hit = true
  }
  assert.equal(a.phase, 'advance', 'the whistle went')
  assert.ok(log.some(c => c.kind === 'wave'))
  assert.ok(sent >= 2, 'their men came across')
  assert.ok(a.squad.every(s => s.stage === 'ready' || s.stage === 'climb'), 'nobody went before the whistle')
  assert.equal(m.phase, 'whistle')
  assert.ok(a.waves.some(w => w.stage === 'fallen'), 'the fire step shot some of them down')
  assert.deepEqual(a.guards.filter(g => g.hp > 0).map(g => g.hp), guards, 'their guards kept their heads down till now')
  assert.equal(a.remaining, guardCount(1))
  // Stood to the whole time, he was hit now and then, and the wounds mended between.
  if (hit) assert.ok(a.health > low || a.health === 100, 'wounds mend while the line stands to')
  // The counterattack is back in its place for the crossing, as before the script.
  assert.ok(a.men.filter(x => x.role === 'assault' && !a.waves.includes(x)).every(x => x.hp === 100 && x.x === -PITCH + 3.6))
  // Over and across: the front's own crossing takes it from here.
  for (let t = 0; t < 40 && a.stage !== 'clear'; t += 1 / 30) frame(1 / 30, -2.2)
  assert.equal(a.stage, 'clear')
  for (const g of a.guards) a.combat.hurt(g, 200)
  for (let t = 0; t < 4 && a.section === 1; t += 1 / 30) frame(1 / 30)
  assert.equal(a.section, 2)
  assert.ok(fits(p.x, p.z))
  // The next section's script is brisk: the whistle again within seconds.
  for (let t = 0; t < 12 && a.phase === 'forming'; t += 1 / 30) frame(1 / 30)
  assert.equal(a.phase, 'advance', 'section 2 goes quickly')
}

// Overrun: their men at our wire in strength and the line goes; the same
// section is tried again from their attack, with the waves back out of sight.
{
  const { a, p, frame, log, idle } = front(5, false, 'assault')
  idle()
  // The fire step is empty: nobody shoots back.
  for (const s of a.squad) a.combat.hurt(s, 200)
  let i = 0
  for (; i < 30 * 120 && a.phase !== 'down'; i++) frame(1 / 30, 0, 0)
  assert.equal(a.phase, 'down', 'overrun')
  assert.equal(a.lost, 'overrun')
  assert.ok(log.some(c => c.kind === 'lose'))
  for (let t = 0; t < 3; t += 1 / 30) frame(1 / 30)
  assert.equal(a.phase, 'forming')
  assert.equal(a.section, 1)
  assert.equal(a.health, 100)
  assert.deepEqual({ x: p.x, z: p.z }, { x: Number(START.x), z: Number(START.z) })
  frame(1 / 30)
  assert.ok(a.waves.every(w => w.stage === 'reserve' || w.hp > 0))
  assert.ok(a.held, 'their attack again before the whistle')
}

// Waves reuse their fallen only once the bodies are out of sight.
{
  const a = new Assault(seeded(2), true)
  a.standTo()
  assert.equal(a.sendWave(9), a.waves.length, 'as many as there are')
  assert.equal(a.sendWave(1), 0)
  for (const w of a.waves) a.combat.hurt(w, 200)
  a.engaged = a.held = true
  for (let t = 0; t < STAND_TO.recycle - 1; t += 0.05) a.tick(0.05, { x: Number(START.x), y: 0, z: Number(START.z) })
  assert.equal(a.sendWave(1), 0, 'the dead still lie in plain view')
  for (let t = 0; t < 2; t += 0.05) a.tick(0.05, { x: Number(START.x), y: 0, z: Number(START.z) })
  assert.equal(a.sendWave(1), 1)
}

// Without the script the front is exactly as it was: the whistle at 3.4 s.
{
  const a = new Assault(seeded(9))
  const p = { x: Number(START.x), y: 0, z: Number(START.z) }
  let t = 0
  for (; t < 10 && a.phase === 'forming'; t += 1 / 60) a.tick(1 / 60, p)
  assert.ok(Math.abs(t - 3.4) < 0.05)
  assert.ok(a.waves.every(w => w.stage === 'reserve'), 'the waves never come')
}
console.log('Bodycam Trench Warfare mission tests passed')
