import assert from 'node:assert/strict'
import {
  LEVEL, LevelFlow, RadioScript, SCRIPT, atExit, brownout, clock, readTime, working,
  type FlowFrame, type Release,
} from './levelFlow.ts'

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`)

// Small pieces first.
assert.equal(clock(0), '00:00')
assert.equal(clock(221.9), '03:41')
assert.equal(clock(-4), '00:00')
assert.ok(readTime('Okay.') >= 2.2 && readTime('x'.repeat(400)) === 6)
assert.equal(brownout(-1), 1)
assert.equal(brownout(NaN), 1)
assert.ok(brownout(0.18) < 0.4, 'the lamps sag as the load comes on')
assert.ok(brownout(0.5) > 1.2, 'then surge')
assert.equal(brownout(5), 1)

// Yaw 0 looks down -Z; a quarter turn left faces the left wall and the panel.
const atPanel = { x: -1.2, z: LEVEL.panel.z, yaw: Math.PI / 2 }
assert.ok(working(atPanel))
assert.ok(!working({ ...atPanel, yaw: 0 }), 'looking down the hall is not working the panel')
assert.ok(!working({ ...atPanel, yaw: -Math.PI / 2 }), 'nor is facing the other wall')
assert.ok(!working({ ...atPanel, x: 0.2 }), 'too far out from the wall')
assert.ok(!working({ ...atPanel, z: LEVEL.panel.z + 1.2 }), 'too far along it')
assert.ok(working({ ...atPanel, x: -1.68, z: LEVEL.panel.z + 0.1, yaw: Math.PI / 2 + 0.4 }), 'pressed up against it')
assert.ok(atExit({ x: 0.3, z: -6.9 }) && !atExit({ x: 1.5, z: -6.9 }) && !atExit({ x: 0, z: -5 }))

// One scripted line at a time, at reading pace, never two at once.
{
  const radio = new RadioScript()
  radio.say(10, ['One.', 'Two lines of radio.', 'Three.'])
  assert.deepEqual(radio.due(10).map(l => l.text), ['One.'])
  assert.deepEqual(radio.due(11).map(l => l.text), [])
  assert.deepEqual(radio.due(11.7).map(l => l.text), ['Two lines of radio.'])
  assert.ok(!radio.idle && radio.left(11.7) > 2)
  radio.clear(12)
  assert.ok(radio.idle)
  assert.deepEqual(radio.due(30), [])
  radio.say(12, ['Again.'])
  assert.deepEqual(radio.due(12).map(l => l.text), ['Again.'], 'clearing frees the channel at once')
}

// An answer to the wearer goes first, the rest follows; stale lines are dropped.
{
  const radio = new RadioScript()
  radio.say(0, ['Where the generator is.'], { upto: 'power' })
  radio.say(0, ['Where the doors are.'], { upto: 'exit' })
  assert.deepEqual(radio.due(0, 'power').map(l => l.text), ['Where the generator is.'])
  radio.say(0.5, ['It caught.'], { upto: 'hold', urgent: true })
  assert.deepEqual(radio.due(0.5, 'power').map(l => l.text), ['It caught.'])
  assert.deepEqual(radio.due(1, 'hold').map(l => l.text), [], 'paced behind the urgent line')
  assert.deepEqual(radio.due(10, 'hold').map(l => l.text), ['Where the doors are.'], 'not lost')
  radio.say(10, ['Generator, left wall.'], { upto: 'power' })
  assert.deepEqual(radio.due(20, 'hold'), [], 'it already runs: nothing to say')
  assert.ok(radio.idle)
  // A line held for a later moment is not pulled forward by an urgent one.
  radio.say(30, ['Later.'])
  radio.say(25, ['Now.'], { urgent: true })
  assert.deepEqual(radio.due(25).map(l => l.text), ['Now.'])
  assert.deepEqual(radio.due(29.9).map(l => l.text), [])
  assert.deepEqual(radio.due(30).map(l => l.text), ['Later.'])
}

/** Zombies that obey the flow the way the zombies module does: fresh ones
 * enter on 'enter' or 'return', the dead get up on 'return' once they have
 * lain long enough. `gate` can refuse an arrival, as a bad sight line does. */
function horde(count: number) {
  const zombies = Array.from({ length: count }, (_, i) => ({
    id: i, alive: i === 0, shown: i === 0, diedAt: -Infinity, rose: 0,
  }))
  return {
    zombies,
    contacts: () => zombies.map(({ id, alive, shown }) => ({ id, alive, shown })),
    obey(release: Release, time: number, gate = (_id: number) => true) {
      for (const z of zombies) {
        if (z.alive || !gate(z.id)) continue
        const fresh = !z.shown && release !== 'hold'
        const back = z.shown && release === 'return' && time - z.diedAt > LEVEL.surgeCorpse
        if (fresh || back) {
          z.alive = z.shown = true
          z.rose = time
        }
      }
    },
    /** Nothing dies on the frame it arrives: it has to be found and shot. */
    kill(time: number) {
      const z = zombies.find(z => z.alive && time - z.rose > 0.3)
      if (!z) return false
      z.alive = false
      z.diedAt = time
      return true
    },
    alive: () => zombies.filter(z => z.alive).length,
  }
}

interface Run {
  flow: LevelFlow<number>
  time: number
  player: { x: number; z: number; yaw: number; down: boolean }
  dark: boolean
  said: string[]
  frames: FlowFrame[]
  last: FlowFrame
}

function run(count: number) {
  const h = horde(count)
  const r: Run = {
    flow: new LevelFlow<number>(), time: 0, player: { ...LEVEL.start, down: false }, dark: false, said: [], frames: [],
    last: undefined as unknown as FlowFrame,
  }
  const dt = 1 / 20
  function tick(gate?: (id: number) => boolean) {
    r.time += dt
    const frame = r.flow.step({ time: r.time, dt, player: { ...r.player }, dark: r.dark, contacts: h.contacts() })
    r.said.push(...frame.radio.map(l => l.text))
    r.last = frame
    r.frames.push(frame)
    h.obey(frame.release, r.time, gate)
    return frame
  }
  /** Step until `done`, or fail after `limit` seconds. */
  function until(done: (f: FlowFrame) => boolean, limit = 120, each?: (f: FlowFrame) => void, gate?: (id: number) => boolean) {
    const end = r.time + limit
    for (;;) {
      const f = tick(gate)
      each?.(f)
      if (done(f)) return f
      assert.ok(r.time < end, `stuck in ${r.flow.phase} at ${r.time.toFixed(2)} s`)
    }
  }
  return { r, h, tick, until }
}

// The whole level, start to end.
{
  const { r, h, until } = run(3)
  // The brief, after the HUD's own radio check, and nobody comes in during it.
  let first = Infinity
  until(f => f.phase !== 'brief', 60, f => {
    assert.equal(f.release, 'hold')
    if (f.radio.length) first = Math.min(first, r.time)
  })
  assert.ok(first >= LEVEL.briefAt - 1e-9 && first < LEVEL.briefAt + 0.1)
  for (const line of SCRIPT.brief) assert.ok(r.said.includes(line), line)
  assert.equal(r.flow.phase, 'sweep')
  assert.equal(h.alive(), 1, 'only the lurker is in the hall')

  // The sweep holds everyone else back until the lurker is dealt with.
  until(() => r.time > 20, 30, f => assert.equal(f.release, 'hold'))
  assert.equal(h.alive(), 1)
  until(() => h.kill(r.time), 3)
  until(f => f.phase === 'power', 1)
  assert.equal(r.flow.kills, 1)
  until(() => r.said.includes(SCRIPT.sweepClear[0]), 4)

  // Dawdling earns a reminder of where the generator is.
  until(f => f.radio.some(l => l.text === SCRIPT.hints.power), LEVEL.hint + 2)

  // Work the panel. The starter turns, the engine catches and runs up.
  Object.assign(r.player, atPanel)
  let cranked = 0
  until(f => f.power > 0, LEVEL.operate.seconds + 1, f => { if (f.cranking) cranked++ })
  assert.ok(cranked * (1 / 20) > LEVEL.operate.seconds - 0.2, 'the starter turns for the whole start-up')
  assert.ok(r.said.includes(SCRIPT.cranking[0]))
  let sag = 1
  until(f => f.phase === 'hold', LEVEL.catchTime + 1, f => { sag = Math.min(sag, f.lamps) })
  assert.ok(sag < 0.5, 'the lamps dip when it takes the load')
  assert.equal(r.last.power, 1)
  assert.ok(r.said.includes(SCRIPT.caught[0]))

  // First wave: the two that had not come in yet, and nobody gets up again.
  until(() => h.alive() === 2, 1)
  assert.ok(r.frames.some(f => f.phase === 'hold' && f.release === 'enter'))
  assert.ok(!r.frames.some(f => f.phase !== 'hold' && f.release !== 'hold'), 'nobody was let in before')
  until(() => h.kill(r.time), 3)
  until(f => f.release === 'hold', 1)
  until(() => r.time > r.flow.since + 8, 10, () => assert.equal(h.alive(), 1, 'the dead stay down in the first wave'))
  until(() => h.kill(r.time), 3)
  until(f => f.phase === 'surge', 1)
  assert.equal(r.flow.kills, 3)

  // A breather, then everyone who fell gets up, one of them twice.
  const lull = r.flow.since
  until(f => f.release === 'return', LEVEL.lull + 1, f => assert.ok(f.release === 'hold' || f.release === 'return'))
  assert.ok(r.time - lull >= LEVEL.lull - 0.06)
  let arrivals = 0
  until(f => f.phase === 'exit', 90, () => { if (h.kill(r.time)) arrivals++ })
  assert.equal(arrivals, 4)
  assert.equal(r.flow.kills, 7)
  assert.ok(r.said.includes(SCRIPT.caught[1]) && r.said.includes(SCRIPT.surge[0]))
  until(() => r.said.includes(SCRIPT.surgeClear[0]), 4)

  // Through the far doors: the sign-off, then the recording ends.
  Object.assign(r.player, { x: 0, z: -6.9, yaw: 0 })
  until(f => f.phase === 'extract', 1)
  until(f => f.mute && f.spare, 1)
  let faded = false
  const over = until(f => f.phase === 'over', 30, f => {
    if (f.blackout > 0 && f.blackout < 1) faded = true
    if (f.blackout > 0) assert.ok(f.hold)
  })
  assert.ok(faded, 'it fades rather than cuts')
  for (const line of SCRIPT.extract) assert.ok(r.said.includes(line), line)
  assert.deepEqual({ ...over.card, elapsed: 0 }, { outcome: 'cleared', elapsed: 0, kills: 7, rescues: 0 })
  assert.ok(Math.abs(over.card!.elapsed - r.time) < 0.1)
  assert.ok(over.hold && over.spare && over.mute && over.blackout === 1)
  assert.ok(!r.flow.canRestart(r.time), 'a held trigger cannot restart at once')
  until(() => r.flow.canRestart(r.time), LEVEL.cardDelay + 0.2)
  // It stays over.
  until(() => r.time > r.flow.since + 10, 12, f => assert.equal(f.phase, 'over'))
}

// Going down is a retry, twice. The third time the partner cannot help.
{
  const { r, h, until } = run(3)
  r.player.z = 0 // walking off ends the brief early, but it is still heard
  until(f => f.phase === 'sweep', 2)
  until(() => SCRIPT.brief.every(line => r.said.includes(line)), 20)
  until(() => h.kill(r.time), 3)
  until(f => f.phase === 'power', 1)
  Object.assign(r.player, atPanel)
  until(() => r.flow.starter > 0.5, 3)

  // Dragged down mid start-up: the start-up is lost and nobody else comes in.
  r.player.down = true
  until(f => f.release === 'hold', 1)
  assert.equal(r.flow.starter, 0)
  until(() => r.time > r.flow.since + 30, 40, f => {
    assert.equal(f.release, 'hold')
    assert.ok(!f.cranking)
  })
  r.player.down = false
  until(f => f.radio.some(l => l.text === SCRIPT.retry.power), 2)
  assert.equal(r.flow.rescues, 1)
  until(f => f.phase === 'hold', LEVEL.operate.seconds + LEVEL.catchTime + 2)

  // Second time down, and a warning.
  r.player.down = true
  until(() => r.flow.downs === 2, 1)
  r.player.down = false
  until(f => f.radio.some(l => l.text === SCRIPT.lastChance), 4)

  // Third time: the picture goes and the run is lost.
  r.player.down = true
  until(() => r.flow.downs === 3, 1)
  until(() => r.time > r.flow.since + 2, 3, f => assert.equal(f.phase, 'hold'))
  r.dark = true
  until(f => f.phase === 'failed', 1)
  assert.ok(r.last.blackout === 1 && r.last.mute && r.last.spare && r.last.hold && r.last.release === 'hold')
  // The down module stands the body up in the dark. It stays down.
  r.player.down = false
  r.dark = false
  const over = until(f => f.phase === 'over', 20, f => assert.ok(f.hold && f.blackout === 1))
  for (const line of SCRIPT.failed) assert.ok(r.said.includes(line), line)
  assert.equal(over.card?.outcome, 'lost')
  assert.equal(over.card?.rescues, 2)
  assert.equal(r.said.filter(t => t === SCRIPT.retry.hold).length, 1, 'no retry once the run is lost')
}

// Rushing the generator mid-brief: the brief is not lost, only what no longer applies.
{
  const { r, h, until } = run(3)
  until(() => r.time > LEVEL.briefAt + 0.1, 10)
  until(() => h.kill(r.time), 3)
  Object.assign(r.player, atPanel)
  until(f => f.phase === 'hold', 15)
  until(() => r.time > r.flow.since + 25, 30)
  assert.ok(r.said.includes(SCRIPT.brief[2]), 'the doors are still mentioned')
  assert.ok(r.said.includes(SCRIPT.caught[0]) && r.said.includes(SCRIPT.caught[1]))
  assert.ok(!r.said.includes(SCRIPT.sweepClear[0]), 'no telling them to start what already runs')
  assert.ok(r.said.indexOf(SCRIPT.caught[0]) < r.said.indexOf(SCRIPT.brief[2]), 'the engine catching goes first')
}

// Walking away from the panel loses the start-up gradually, with a nudge.
{
  const { r, h, until } = run(1)
  until(f => f.phase === 'sweep', 30)
  until(() => h.kill(r.time), 3)
  until(f => f.phase === 'power', 1)
  Object.assign(r.player, atPanel)
  until(() => r.flow.starter > 0.6, 3)
  r.player.yaw = 0
  const before = r.flow.starter
  until(() => r.time > r.flow.since + 0, 1)
  assert.ok(r.flow.starter < before && r.flow.starter > 0)
  until(f => f.radio.some(l => l.text === SCRIPT.stalled[0]), 3)
  until(() => r.flow.starter === 0, 3)
}

// A reinforcement that can never get into the hall does not stall the level.
{
  const { r, h, until } = run(3)
  until(f => f.phase === 'sweep', 30)
  until(() => h.kill(r.time), 3)
  until(f => f.phase === 'power', 1)
  Object.assign(r.player, atPanel)
  const blocked = (id: number) => id !== 2
  until(f => f.phase === 'hold', 10, undefined, blocked)
  until(() => h.alive() === 1, 1, undefined, blocked)
  until(() => h.kill(r.time), 3, undefined, blocked)
  until(f => f.phase === 'surge', LEVEL.stall + 2, undefined, blocked)
  assert.equal(r.flow.kills, 2)
}

// No zombies at all, missing or still loading: the run still has an end.
{
  const { r, until } = run(0)
  until(f => f.phase === 'sweep', 30)
  until(f => f.phase === 'power', LEVEL.sweepGrace + 1)
  Object.assign(r.player, atPanel)
  until(f => f.phase === 'exit', 10)
  assert.ok(!r.said.includes(SCRIPT.surge[0]), 'nobody to warn about')
  Object.assign(r.player, { x: 0, z: -7, yaw: 0 })
  const over = until(f => f.phase === 'over', 30)
  assert.equal(over.card?.outcome, 'cleared')
  assert.equal(over.card?.kills, 0)
}

// Nobody is downed during the brief or the sign-off by the flow itself, and
// the lamps and generator stay dark until it runs.
{
  const { r, until } = run(1)
  until(f => f.phase === 'sweep', 30, f => {
    assert.equal(f.power, 0)
    assert.equal(f.lamps, 1)
    assert.ok(!f.hold && !f.spare && !f.mute && f.blackout === 0 && f.card === null)
  })
  near(r.flow.starter, 0)
}

console.log('levelFlow tests passed')
