// Bodycam Trial co-op partner: brain, radio, pose and view maths, without three.
import assert from 'node:assert/strict'
import {
  PARTNER, createPartner, desiredAim, leadPoint, nextCrumb, noteDeath, notePlayerReload, notePlayerShot,
  safeVelocity, springAngle, stepPartner, sweep, wrapAngle, yawOf, forwardOf, leftOf,
  type PartnerBrain, type PartnerEvent, type PartnerInput, type PartnerWorld, type ZombieSighting,
} from './partnerBrain.ts'
import {
  CALLOUTS, COOLDOWN, MIN_GAP, PRIORITY, canSay, captionSeconds, createRadio, directionWord, fillLine,
  pickRequest, say, type CalloutKind,
} from './partnerRadio.ts'
import { legAngles, partnerPose } from './partnerPose.ts'
import { bounceBoost, cameraInCone, followRect, glareFacing, tagRect } from './partnerView.ts'

let passed = 0, failed = 0
function test(name: string, fn: () => void) {
  try {
    fn()
    passed++
  } catch (error) {
    failed++
    console.error(`partner: FAILED ${name}`)
    console.error(error)
  }
}
const near = (a: number, b: number, eps: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} expected ${a} ~ ${b} (+-${eps})`)

// --- a 2D wall world -------------------------------------------------------------------------------------

type Seg = [number, number, number, number]

function world(segs: Seg[]): PartnerWorld & { rays: number } {
  const w = {
    rays: 0,
    cast(x: number, z: number, dx: number, dz: number, max: number) {
      w.rays++
      let best = max
      for (const [ax, az, bx, bz] of segs) {
        const ex = bx - ax, ez = bz - az
        const den = dx * ez - dz * ex
        if (Math.abs(den) < 1e-9) continue
        const t = ((ax - x) * ez - (az - z) * ex) / den
        const u = ((ax - x) * dz - (az - z) * dx) / den
        if (t >= 0 && u >= 0 && u <= 1 && t < best) best = t
      }
      return best
    },
    sight(ax: number, az: number, bx: number, bz: number) {
      const d = Math.hypot(bx - ax, bz - az)
      if (d < 1e-6) return true
      return w.cast(ax, az, (bx - ax) / d, (bz - az) / d, d) >= d - 1e-6
    },
  }
  return w
}

/** Straight hall 3 m wide (x -1.5..1.5), z from +4 down to -30, closed at both ends. */
const hallSegs: Seg[] = [[-1.5, 4, -1.5, -30], [1.5, 4, 1.5, -30], [-1.5, 4, 1.5, 4], [-1.5, -30, 1.5, -30]]
const hall = () => world(hallSegs)

/** Same hall with a doorway on the left wall between z -7 and -8.2 into a 4 m deep room. */
const doorHall = () => world([
  [-1.5, 4, -1.5, -7], [-1.5, -8.2, -1.5, -30], [1.5, 4, 1.5, -30], [-1.5, 4, 1.5, 4], [-1.5, -30, 1.5, -30],
  [-1.5, -7, -5.5, -7], [-1.5, -8.2, -5.5, -8.2], [-5.5, -7, -5.5, -8.2],
])

function input(time: number, x = 0, z = 0, yaw = 0, vx = 0, vz = 0, zombies: ZombieSighting[] = [], canKill = true): PartnerInput {
  return { time, player: { x, z, yaw, vx, vz }, zombies, canKill }
}

/** Run for `seconds` at 60 Hz; `drive` may move the player. Collects events. */
function run(b: PartnerBrain, w: PartnerWorld, seconds: number, start: PartnerInput,
  drive?: (i: PartnerInput, dt: number) => void, each?: (b: PartnerBrain) => void) {
  const dt = 1 / 60
  const events: PartnerEvent[] = []
  const i = start
  for (let k = 0; k < Math.round(seconds * 60); k++) {
    i.time += dt
    drive?.(i, dt)
    stepPartner(b, i, w, dt)
    each?.(b)
    events.push(...b.events)
    b.events.length = 0
  }
  return events
}
const said = (events: PartnerEvent[]) => events.flatMap(e => (e.type === 'say' ? [e] : []))
const kinds = (events: PartnerEvent[]) => said(events).map(e => e.kind)

// --- maths --------------------------------------------------------------------------------------------

test('yaw convention matches Fogline (forward -Z, +yaw turns left)', () => {
  near(yawOf(0, -1), 0, 1e-9)
  near(yawOf(-1, 0), Math.PI / 2, 1e-9)
  const f = forwardOf(Math.PI / 2)
  near(f.x, -1, 1e-9); near(f.z, 0, 1e-9)
  const l = leftOf(0)
  near(l.x, -1, 1e-9); near(l.z, 0, 1e-9)
  near(Math.abs(wrapAngle(3 * Math.PI)), Math.PI, 1e-9)
  near(wrapAngle(-3.5 * Math.PI), 0.5 * Math.PI, 1e-9)
})

test('angle spring settles without overshoot and takes the short way round', () => {
  let v = 0, vel = 0
  for (let i = 0; i < 240; i++) [v, vel] = springAngle(v, vel, 1, 8, 1 / 60)
  near(v, 1, 1e-3)
  v = 3.0; vel = 0
  ;[v, vel] = springAngle(v, vel, -3.0, 8, 1 / 60)
  assert.ok(v > 3.0 || v < -3.0, 'crosses through pi, not through zero')
  // Speed limit holds.
  v = 0; vel = 0
  const [next] = springAngle(v, vel, 2, 100, 0.05, 2)
  assert.ok(Math.abs(next) <= 0.1 + 1e-9)
})

test('sweep stays a gentle scan around the corridor axis', () => {
  for (let t = 0; t < 60; t += 0.37) {
    const s = sweep(t, 123)
    assert.ok(Math.abs(s.yaw) < 0.6 && s.pitch < 0 && s.pitch > -0.3)
  }
})

test('lead point centres in the corridor, staggers and stops short of walls', () => {
  const w = hall()
  const p = leadPoint(w, 0.8, 0, 0, 3, 1)
  near(p.z, -3, 1e-6)
  near(p.half, 1.5, 1e-6)
  near(p.x, -0.35, 1e-6, 'centred then 35 cm to the left')
  const r = leadPoint(w, 0, 0, 0, 3, -1)
  near(r.x, 0.35, 1e-6)
  // Facing the end wall 1 m away: nothing ahead to lead into.
  const wall = leadPoint(w, 0, -29, 0, 3, 1)
  assert.ok(wall.along < 0.5)
  // Narrow passage: no stagger room.
  const tight = leadPoint(world([[-0.45, 5, -0.45, -20], [0.45, 5, 0.45, -20]]), 0, 0, 0, 3, 1)
  near(tight.x, 0, 0.04)
})

test('safe velocity never steps into a wall and slides along it', () => {
  const w = hall()
  const head = safeVelocity(w, 1.5 - PARTNER.radius - 0.02, 0, 2, 0, 1 / 60)
  assert.ok(head.vx <= 1e-9, 'no motion into the right wall')
  // Push diagonally into the wall for a second: slides down it, never through.
  let x = 1.5 - PARTNER.radius - 0.02, z = 0
  for (let k = 0; k < 60; k++) {
    const v = safeVelocity(w, x, z, 1.4, -1.4, 1 / 60)
    x += v.vx / 60
    z += v.vz / 60
    assert.ok(x < 1.5 - PARTNER.radius * 0.8, `inside the skin at ${x.toFixed(3)}`)
  }
  assert.ok(z < -0.5, `slid down the hall (${z.toFixed(2)})`)
  // Into a corner: stops.
  let cx = 1.5 - PARTNER.radius - 0.05, cz = 4 - PARTNER.radius - 0.05
  for (let k = 0; k < 60; k++) {
    const v = safeVelocity(w, cx, cz, 1, 1, 1 / 60)
    cx += v.vx / 60
    cz += v.vz / 60
  }
  assert.ok(cx < 1.5 - PARTNER.radius * 0.8 && cz < 4 - PARTNER.radius * 0.8, 'held out of the corner')
  const open = safeVelocity(w, 0, 0, 0, -1.5, 1 / 60)
  near(open.vz, -1.5, 1e-9)
})

test('crumb trail always leads toward the newest crumb', () => {
  const crumbs = Array.from({ length: 10 }, (_, i) => ({ x: 0, z: -i }))
  assert.equal(nextCrumb(crumbs, 0, -3.1), 5)
  assert.equal(nextCrumb(crumbs, 2, -3), 4)
  assert.equal(nextCrumb(crumbs, 0, -9), 9)
  assert.equal(nextCrumb([], 0, 0), -1)
})

// --- behaviour ----------------------------------------------------------------------------------------

test('spawns a step ahead and takes point while the player advances', () => {
  const b = createPartner(7)
  const w = hall()
  const speed = 1.4
  let maxGap = 0, minGap = 9, outside = 0
  const events = run(b, w, 14, input(0), (i, dt) => {
    i.player.vz = -speed
    i.player.z -= speed * dt
  }, br => {
    const i = br.crumbs.at(-1)!
    if (br.time > 3) {
      const gap = i.z - br.z
      maxGap = Math.max(maxGap, gap)
      minGap = Math.min(minGap, gap)
    }
    if (Math.abs(br.x) > 1.5 - PARTNER.radius * 0.5) outside++
  })
  assert.equal(outside, 0, 'stays inside the corridor')
  assert.ok(minGap > 0.8, `stays ahead (min gap ${minGap.toFixed(2)})`)
  assert.ok(maxGap < PARTNER.waitDistance + 0.5, `does not run off (max gap ${maxGap.toFixed(2)})`)
  assert.equal(b.mode, 'lead')
  assert.ok(kinds(events).includes('start'), 'opens with a radio line')
})

test('the beam sweeps the hall ahead while leading', () => {
  const b = createPartner(3)
  const w = hall()
  const yaws: number[] = [], pitches: number[] = []
  run(b, w, 12, input(0), (i, dt) => { i.player.vz = -1.2; i.player.z -= 1.2 * dt }, br => {
    if (br.time > 2) { yaws.push(br.aimYaw); pitches.push(br.aimPitch) }
  })
  const lo = Math.min(...yaws), hi = Math.max(...yaws)
  assert.ok(hi - lo > 0.4, `scans left and right (range ${(hi - lo).toFixed(2)})`)
  assert.ok(Math.abs(lo) < 0.9 && Math.abs(hi) < 0.9, 'around the line of advance')
  assert.ok(Math.max(...pitches) < 0.05, 'low, onto the floor and far end')
})

test('holds and calls for the player when they fall behind', () => {
  const b = createPartner(11)
  const w = hall()
  const start = input(0)
  run(b, w, 1, start)
  b.x = 0; b.z = -9; b.target = { x: 0, z: -9 }
  b.advanceYaw = 0
  const events = run(b, w, 9, start)
  assert.equal(b.mode, 'wait')
  assert.ok(Math.abs(b.z + 9) < 0.3, 'stays put rather than running back')
  assert.ok(kinds(events).includes('waiting'))
  // Player catches up: moving again.
  const more = run(b, w, 8, start, (i, dt) => { i.player.vz = -1.5; i.player.z = Math.max(-7, i.player.z - 1.5 * dt) })
  assert.equal(b.mode, 'lead')
  assert.ok(kinds(more).includes('moving'))
})

test('regroups along the breadcrumb trail when line of sight is lost', () => {
  // L-shaped: hall down -Z, then a side passage at z -10 heading -X.
  const w = world([
    [-1, 2, -1, -9], [1, 2, 1, -12], [-1, -12, 1, -12], [-1, 2, 1, 2],
    [-1, -9, -12, -9], [-1, -12 + 0.0, -1, -12], [-12, -9, -12, -11], [-1, -11, -12, -11], [1, -12, -1, -12],
  ])
  const b = createPartner(5)
  const i = input(0)
  // Walk down the hall then round the corner into the side passage.
  const path = (t: number) => (t < 6 ? { x: 0, z: -1.6 * t } : { x: -Math.min(10, 1.6 * (t - 6)), z: -10 })
  const events = run(b, w, 14, i, inp => {
    const p = path(inp.time)
    const q = path(inp.time + 0.1)
    inp.player.vx = (q.x - p.x) * 10; inp.player.vz = (q.z - p.z) * 10
    inp.player.x = p.x; inp.player.z = p.z
    inp.player.yaw = yawOf(inp.player.vx, inp.player.vz)
  })
  const d = Math.hypot(b.x - i.player.x, b.z - i.player.z)
  assert.ok(d < 6, `rejoins the player (${d.toFixed(1)} m)`)
  assert.ok(b.z < -9 && b.z > -11.1, 'made it into the side passage')
  assert.ok(!said(events).some(e => e.kind === 'regroup') || said(events).some(e => e.kind === 'rejoin'))
})

test('slices a doorway on the left and reports it clear', () => {
  const b = createPartner(21)
  const w = doorHall()
  const aims: number[] = []
  let checked = false
  const events = run(b, w, 16, input(0), (i, dt) => {
    if (i.player.z > -5) { i.player.vz = -1.1; i.player.z -= 1.1 * dt } else i.player.vz = 0
  }, br => {
    if (br.mode === 'check') { checked = true; aims.push(br.aimYaw) }
  })
  assert.ok(checked, 'stopped to check the opening')
  const callouts = said(events)
  const door = callouts.find(e => e.kind === 'door' || e.kind === 'corner')
  assert.ok(door, 'called the opening')
  assert.equal(door?.dir, 'left')
  const clear = callouts.find(e => e.kind === 'clear')
  assert.ok(clear && clear.dir === 'left', 'reported it clear')
  // Light went into the room (yaw ~ +pi/2 is left of -Z travel).
  assert.ok(Math.max(...aims) > 1.0, `beam turned into the doorway (max ${Math.max(...aims).toFixed(2)})`)
  assert.equal(b.checked.length, 1, 'only once')
})

test('lights up a zombie, calls direction, backs off and puts it down', () => {
  const b = createPartner(9)
  const w = hall()
  const i = input(0)
  run(b, w, 4, i)
  const zombie: ZombieSighting = { id: 42, x: 0.2, z: -10, chest: 1.3, alive: true }
  i.zombies = [zombie]
  let shots = 0, kill = false, minGap = 99
  const events = run(b, w, 14, i, (inp, dt) => {
    // It shambles toward the pair.
    if (zombie.alive) {
      const dx = inp.player.x - zombie.x, dz = inp.player.z - zombie.z
      const d = Math.hypot(dx, dz)
      if (d > 0.8) { zombie.x += (dx / d) * 0.9 * dt; zombie.z += (dz / d) * 0.9 * dt }
    }
  }, br => {
    for (const e of br.events) {
      if (e.type !== 'shot') continue
      shots++
      if (e.kill) { kill = true; zombie.alive = false; noteDeath(br, e.id) }
    }
    if (zombie.alive) minGap = Math.min(minGap, Math.hypot(br.x - zombie.x, br.z - zombie.z))
  })
  const k = kinds(events)
  assert.ok(k.includes('contact'), 'contact call')
  assert.equal(said(events).find(e => e.kind === 'contact')!.dir, 'front')
  assert.ok(shots >= PARTNER.hitsToKill && kill, `fires until it drops (${shots} shots)`)
  assert.ok(k.includes('firing') && k.includes('partnerKill'))
  assert.ok(!k.includes('playerKill'), 'does not praise the player for its own kill')
  assert.ok(minGap > 0.9, `keeps a little distance (${minGap.toFixed(2)})`)
  assert.ok(k.includes('allClear'), 'calls the all clear')
  assert.equal(b.mode, 'lead')
})

test('the beam converges on a visible threat', () => {
  const b = createPartner(4)
  const w = hall()
  const i = input(0)
  run(b, w, 3, i)
  i.zombies = [{ id: 1, x: 1.1, z: -11, chest: 1.35, alive: true }]
  run(b, w, 1.5, i, undefined, undefined)
  const want = yawOf(1.1 - b.x, -11 - b.z)
  near(wrapAngle(b.aimYaw - want), 0, 0.05, 'yaw')
  near(b.aimPitch, Math.atan2(1.35 - PARTNER.beamHeight, Math.hypot(1.1 - b.x, -11 - b.z)), 0.05, 'pitch')
})

test('calls a zombie behind the player as their six', () => {
  const b = createPartner(8)
  const w = hall()
  const i = input(0)
  run(b, w, 4, i)
  i.zombies = [{ id: 2, x: 0, z: 2.2, chest: 1.3, alive: true }]
  const events = run(b, w, 1, i)
  assert.ok(kinds(events).includes('contactBehind'))
})

test('holds fire without a kill handle or with the player in the way', () => {
  const b = createPartner(12)
  const w = hall()
  const i = input(0, 0, 0, 0, 0, 0, [], false)
  run(b, w, 3, i)
  i.zombies = [{ id: 3, x: b.x, z: b.z - 2.5, chest: 1.3, alive: true }]
  let events = run(b, w, 3, i)
  assert.ok(!events.some(e => e.type === 'shot'), 'no kill handle, no shooting')
  // Player standing between partner and zombie.
  const c = createPartner(12)
  const j = input(0, 0, -3, 0)
  run(c, w, 0.1, j)
  c.x = 0; c.z = 0; c.vx = c.vz = 0
  j.zombies = [{ id: 4, x: 0, z: -6, chest: 1.3, alive: true }]
  j.player.x = 0; j.player.z = -3
  events = run(c, w, 0.8, j)
  const blocked = events.filter(e => e.type === 'shot').length
  assert.equal(blocked, 0, 'never shoots through the player')
})

test('reacts to the player reloading, killing and wasting rounds', () => {
  const b = createPartner(2)
  const w = hall()
  const i = input(0)
  run(b, w, 1, i)
  notePlayerReload(b)
  noteDeath(b, 99)
  b.lastContactAt = -100
  notePlayerShot(b, i)
  const k = b.events.flatMap(e => (e.type === 'say' ? [e.kind] : []))
  assert.deepEqual(k, ['ack', 'playerKill', 'stray'])
})

test('snaps back behind the player when hopelessly far away', () => {
  const b = createPartner(6)
  const w = hall()
  const i = input(0)
  run(b, w, 6, i, (inp, dt) => { inp.player.z -= 1.5 * dt; inp.player.vz = -1.5 })
  b.x = 0; b.z = -29 + 0.5 // far end
  i.player.z = Math.max(i.player.z, -8)
  i.player.z = 0; i.player.yaw = 0
  b.crumbs = Array.from({ length: 10 }, (_, k) => ({ x: 0, z: 3 - k * 0.7 }))
  i.player.z = 3 - 9 * 0.7 // at the newest crumb; trail lies behind
  b.z = i.player.z - 20
  const events = run(b, w, 0.5, i)
  assert.ok(events.some(e => e.type === 'snap'))
  assert.ok(b.z > i.player.z, 'reappears behind the player, out of view')
})

test('is deterministic for a seed', () => {
  const go = () => {
    const b = createPartner(77)
    const events = run(b, doorHall(), 10, input(0), (i, dt) => { i.player.z -= 1.3 * dt; i.player.vz = -1.3 })
    return JSON.stringify({ x: b.x.toFixed(6), z: b.z.toFixed(6), yaw: b.aimYaw.toFixed(6), k: kinds(events) })
  }
  assert.equal(go(), go())
})

test('keeps the ray budget small', () => {
  const b = createPartner(1)
  const w = hall()
  run(b, w, 10, input(0), (i, dt) => { i.player.z -= 1.3 * dt; i.player.vz = -1.3 })
  const perFrame = w.rays / 600
  assert.ok(perFrame < 4, `${perFrame.toFixed(2)} casts per frame`)
})

test('waiting partner glances back with the beam low, never in the player\'s eyes', () => {
  const b = createPartner(13)
  const w = hall()
  const i = input(0)
  run(b, w, 1, i)
  b.x = 0; b.z = -8; b.target = { x: 0, z: -8 }; b.advanceYaw = 0
  let glanced = false
  run(b, w, 12, i, undefined, br => {
    const a = desiredAim(br, i)
    const toPlayer = yawOf(i.player.x - br.x, i.player.z - br.z)
    if (br.mode === 'wait' && Math.abs(wrapAngle(a.yaw - toPlayer)) < 0.4) {
      glanced = true
      assert.ok(a.pitch < -0.1, 'pointed at the boots')
    }
  })
  assert.ok(glanced)
})

// --- radio --------------------------------------------------------------------------------------------

test('direction words are relative to the player', () => {
  assert.equal(directionWord(0, 0, -5), 'front')
  assert.equal(directionWord(0, -5, 0), 'left')
  assert.equal(directionWord(0, 5, 0), 'right')
  assert.equal(directionWord(0, 0, 5), 'behind')
  assert.equal(directionWord(0, 2, 4), 'behind')
  assert.equal(directionWord(Math.PI / 2, -5, 0), 'front')
  assert.equal(directionWord(Math.PI / 2, 0, 5), 'left')
})

test('lines are short, original radio chatter with filled directions', () => {
  for (const [kind, lines] of Object.entries(CALLOUTS)) {
    assert.ok(lines.length >= 1, kind)
    for (const line of lines) {
      assert.ok(line.length <= 48, `short: ${line}`)
      assert.ok(!line.startsWith('>>'), 'the HUD adds the prefix')
      assert.ok(/[.!?]$/.test(line), `punctuated: ${line}`)
    }
  }
  assert.equal(fillLine('{dir} side clear.', 'left'), 'Left side clear.')
  assert.equal(fillLine('Contact, {dir}!', 'right'), 'Contact, right!')
  assert.equal(fillLine('Clear.'), 'Clear.')
  assert.ok(captionSeconds('Copy.') >= 1.5 && captionSeconds('x'.repeat(200)) <= 4.5)
})

test('radio enforces gaps, cooldowns and cycles lines before repeating', () => {
  const r = createRadio(3)
  const first = say(r, 'ack', 10)
  assert.ok(first)
  assert.equal(say(r, 'moving', 10 + MIN_GAP - 0.1), null, 'too soon after the last line')
  assert.ok(say(r, 'contact', 11, 'front'), 'urgent lines cut in')
  assert.equal(say(r, 'contact', 11 + MIN_GAP + 1, 'left'), null, 'cooldown')
  assert.ok(canSay(r, 'contact', 11 + COOLDOWN.contact + 0.01))
  const seen = new Set<string>()
  let t = 100
  for (let k = 0; k < CALLOUTS.playerKill.length; k++) {
    t += COOLDOWN.playerKill + 1
    seen.add(say(r, 'playerKill', t)!.text)
  }
  assert.equal(seen.size, CALLOUTS.playerKill.length, 'no repeats until the pool is used')
})

test('the most urgent request wins a crowded frame', () => {
  const r = createRadio(1)
  const pick = pickRequest([{ kind: 'quiet' }, { kind: 'contact', dir: 'left' }, { kind: 'moving' }], r, 50)
  assert.equal(pick?.kind, 'contact')
  for (const k of Object.keys(CALLOUTS) as CalloutKind[]) assert.ok(PRIORITY[k] !== undefined && COOLDOWN[k] > 0)
})

// --- pose and view ------------------------------------------------------------------------------------

test('gait: legs alternate, still when standing, twist feeds the spine', () => {
  const a = legAngles(0.7, 1), c = legAngles(0.7 + Math.PI, 1)
  near(a.thigh, -c.thigh, 1e-9)
  const still = partnerPose({ stride: 3.3, speed: 0, twist: 0.4, aimPitch: 0, alert: 0, time: 1, reload: 0, sinceShot: 9 })
  near(still.thighL, still.thighR, 1e-9)
  near(still.spineTwist, 0.3, 1e-9)
  const walk = partnerPose({ stride: 0.36, speed: 1.5, twist: 0, aimPitch: 0, alert: 0, time: 1, reload: 0, sinceShot: 9 })
  assert.ok(Math.abs(walk.thighL - walk.thighR) > 0.3)
  assert.ok(walk.hipY <= 0)
  const crouch = partnerPose({ stride: 0, speed: 0, twist: 0, aimPitch: 0, alert: 1, time: 0, reload: 0, sinceShot: 9 })
  assert.ok(crouch.kneeL > still.kneeL && crouch.hipY < still.hipY)
  const shot = partnerPose({ stride: 0, speed: 0, twist: 0, aimPitch: 0, alert: 1, time: 0, reload: 0, sinceShot: 0 })
  assert.ok(shot.gunKick > 0.1 && shot.gunPull > 0)
  const mag = partnerPose({ stride: 0, speed: 0, twist: 0, aimPitch: 0, alert: 1, time: 0, reload: 0.3, sinceShot: 9 })
  assert.ok(mag.supportDrop > 0.1 && mag.gunKick < 0)
})

test('lens glare peaks straight down the beam and dies behind the lamp', () => {
  const dir = { x: 0, y: 0, z: 1 }
  near(glareFacing(dir, { x: 0, y: 0, z: 5 }, 0.33), 1, 1e-6)
  assert.equal(glareFacing(dir, { x: 0, y: 0, z: -5 }, 0.33), 0)
  const side = glareFacing(dir, { x: 5, y: 0, z: 0.4 }, 0.33)
  assert.ok(side > 0 && side < 0.2, 'faint lens from the side')
})

test('camera inside the cone is detected, outside it is not', () => {
  const apex = { x: 0, y: 1.2, z: 0 }, dir = { x: 0, y: 0, z: -1 }
  near(cameraInCone(apex, dir, 0.33, 8, { x: 0, y: 1.2, z: -4 }), 1, 1e-6)
  assert.equal(cameraInCone(apex, dir, 0.33, 8, { x: 4, y: 1.2, z: -4 }), 0)
  assert.equal(cameraInCone(apex, dir, 0.33, 8, { x: 0, y: 1.2, z: 3 }), 0)
  assert.ok(bounceBoost(0.3) < bounceBoost(5) && bounceBoost(5) === 1)
})

test('teammate box rect and smoothing', () => {
  const r = tagRect([{ x: -0.1, y: 0.4 }, { x: 0.1, y: -0.6 }], 1000, 500)!
  near(r.left, 450, 1e-9); near(r.top, 150, 1e-9); near(r.width, 100, 1e-9); near(r.height, 250, 1e-9)
  assert.equal(tagRect([{ x: 2, y: 0 }, { x: 3, y: 1 }], 1000, 500), null)
  assert.equal(tagRect([{ x: 0, y: 0 }, { x: 0.001, y: 0.001 }], 1000, 500), null)
  const eased = followRect(r, { ...r, left: r.left + 10 }, 1 / 60)
  assert.ok(eased.left > r.left && eased.left < r.left + 10)
  assert.deepEqual(followRect(r, { ...r, left: r.left + 400 }, 1 / 60), { ...r, left: r.left + 400 })
})

console.log(`partner: ${passed} tests passed, ${failed} failed`)
if (failed) throw new Error(`partner: ${failed} tests failed`)
