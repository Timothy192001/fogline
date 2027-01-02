import assert from 'node:assert/strict'
import { HALL, ZOMBIE, advance, makeZombie, place, strike, type Viewer, type Zombie } from './zombieBrain.ts'
import {
  AI, EnemyDirector, heard, lampLight, makeMind, misplace, sight, type Intent, type Senses,
} from './enemyAiBrain.ts'
import { isZombieMind, patchPost } from './enemyAiHook.ts'

const senses = (x: number, z: number, fx: number, fz: number, lamp = 0): Senses =>
  ({ x, z, fx, fz, vx: 0, vz: 0, speed: 0, lamp })

/** One frame as the game runs it: this layer, zombieBrain's step, this layer again. */
function frame(director: EnemyDirector | null, zombies: Zombie[], s: Senses, dt: number, struck?: () => void) {
  director?.update(s, dt)
  const viewer: Viewer = { x: s.x, z: s.z, fx: s.fx, fz: s.fz }
  for (const o of zombies) {
    if (o.mode === 'waiting') continue
    if (advance(o, viewer, zombies, dt)) {
      director?.struck(s.x, s.z)
      struck?.()
    }
    if (o.mode !== 'dead') director?.after(o, s, dt)
  }
}

function hall(director: EnemyDirector | null, spots: [x: number, z: number, heading: number, mode: 'lurk' | 'shamble'][], seed = 5) {
  return spots.map(([x, z, heading, mode], i) => {
    const o = makeZombie(seed + 17 * i)
    place(o, x, z, heading, mode)
    director?.adopt(o)
    return o
  })
}

const intentOf = (d: EnemyDirector, o: Zombie): Intent => d.minds.get(o)!.intent

// Sight: their own lamp gives the player away, the dark hides them.
{
  const z = { x: 0, z: -6, heading: 0 } // facing +Z, toward the player at the origin
  assert.equal(sight(z, senses(0, 0, 0, -1)), 1, 'looking into the lens at 6 m')
  assert.ok(sight({ x: 0, z: -10, heading: 0 }, senses(0, 0, 0, -1)) > 0, 'glare carries down the hall')
  assert.equal(sight(z, senses(0, 0, 0, 1)), 0, 'beam turned away: a shape in the dark is lost at 6 m')
  assert.ok(sight({ x: 0, z: -2.2, heading: 0 }, senses(0, 0, 0, 1)) > 0.5, 'but not at 2 m')
  assert.ok(sight(z, senses(0, 0, 0, 1, 1)) > 0, 'standing under a lamp shows them')
  assert.equal(sight({ x: 0, z: -4, heading: Math.PI }, senses(0, 0, 0, -1)), 0, 'nothing behind its back')
  assert.equal(sight({ x: 0, z: -1, heading: Math.PI }, senses(0, 0, 0, -1)), 1, 'unless it is touching them')
  assert.ok(sight(z, senses(0, 0, 0, 1), AI.focus) === 0 && sight({ x: 0, z: -4, heading: 0 }, senses(0, 0, 0, 1), AI.focus) > 0,
    'a hunter sees further in the dark, though not across the hall')
  assert.ok(sight({ x: 0, z: -4.5, heading: 0 }, senses(0, 0, 0.6, -0.8)) > 0, 'beam spill lights the player up')

  const lamps = [{ x: 2, z: 0, range: 4.2 }, { x: -2, z: -6, range: 4.2 }]
  assert.ok(lampLight(1.5, 0, lamps) > 0.9 && lampLight(0, -3, lamps) === 0)
  assert.equal(lampLight(1.5, 0, lamps, 0), 0, 'only the counted lamps')
}

// Hearing: a shot fills the hall, a walk does not carry, and the guess gets worse with distance.
{
  const shot = { kind: 'shot' as const, x: 0, z: 0, ...AI.noise.shot }
  const walk = { kind: 'walk' as const, x: 0, z: 0, ...AI.noise.walk }
  const sprint = { kind: 'sprint' as const, x: 0, z: 0, ...AI.noise.sprint }
  assert.ok(heard({ x: 0, z: -11 }, shot) > 0.8)
  assert.equal(heard({ x: 0, z: -5 }, walk), 0)
  assert.ok(heard({ x: 0, z: -5 }, sprint) > 0.3)
  assert.ok(heard({ x: 0, z: -2 }, walk) > 0)
  let near = 0, far = 0
  for (let seed = 1; seed <= 200; seed++) {
    const m = makeMind(seed)
    misplace(m, 0, -1, 2, 1)
    near = Math.max(near, Math.hypot(m.lkpX, m.lkpZ + 1))
    misplace(m, 0, -1, 10, 0.2)
    far = Math.max(far, Math.hypot(m.lkpX, m.lkpZ + 1))
    assert.ok(Math.abs(m.lkpX) <= HALL.x && m.lkpZ >= HALL.far && m.lkpZ <= HALL.near)
  }
  assert.ok(near < 0.25 && far > 0.8 && far <= 2.2 + 1e-9, `${near} ${far}`)
}

// Personalities differ: reaction, patience and nerve vary from zombie to zombie.
{
  const temps = Array.from({ length: 24 }, (_, i) => makeMind(100 + i).temper)
  const span = (pick: (t: typeof temps[number]) => number) => Math.max(...temps.map(pick)) - Math.min(...temps.map(pick))
  assert.ok(span(t => t.reaction) > 0.4 && span(t => t.boldness) > 0.6 && span(t => t.patience) >= 2)
  assert.ok(temps.every(t => t.reaction >= 0.22 && t.reaction <= 0.85))
}

// The lurker with its back turned. A shot behind it: the head comes round
// before the body, it walks to where the shot was, the player has crept off
// into the dark with the beam turned away, and it searches, then loses interest.
// zombieBrain alone never hears it.
{
  let bold = 0, timid = 0, found = 0
  for (const dt of [1 / 144, 1 / 30, 0.075]) {
    for (let seed = 1; seed <= 12; seed++) {
      const director = new EnemyDirector(seed)
      const [o] = hall(director, [[0.55, -6.3, 2.75, 'lurk']], seed)
      const s = senses(0, -2, 0, 1)
      frame(director, [o], s, dt)
      assert.equal(intentOf(director, o), 'idle')
      const from = o.heading
      director.noise('shot', s.x, s.z)
      const m = director.minds.get(o)!
      let headFirst = false, t = 0, searched = 0, seenAt = { x: 0, z: 0, n: 0 }
      const visited = new Set<Intent>()
      for (; t < 45; t += dt) {
        // The player backs off toward the near door, quietly, light pointed away.
        const walking = t > 0.5 && s.z < 4
        s.speed = walking ? 1.3 : 0
        s.vz = walking ? 1.3 : 0
        if (walking) s.z = Math.min(4, s.z + 1.3 * dt)
        frame(director, [o], s, dt)
        visited.add(m.intent)
        if (m.intent === 'alert' && Math.abs(o.turnLead) > 0.3 && Math.abs(o.heading - from) < 0.2) headFirst = true
        if (m.intent === 'search' && o.mode === 'freeze') {
          seenAt.x += o.x
          seenAt.z += o.z
          seenAt.n++
        }
        if (m.intent === 'search') searched++
        if (m.intent === 'hunt') {
          // Only ever found from close by, never homed on from across the hall.
          const d = Math.hypot(o.x - s.x, o.z - s.z)
          assert.ok(m.temper.boldness > 0.45 || d < ZOMBIE.charge + 0.4, `seed ${seed} dt ${dt}: found from ${d.toFixed(2)} m`)
          if (m.temper.boldness <= 0.45) found++
          break
        }
        if (visited.has('search') && m.intent === 'idle') break
      }
      assert.ok(headFirst, `seed ${seed}: head turns before the body`)
      if (m.temper.boldness > 0.45) {
        // The bold ones run to gunfire, and a player only walking off is caught.
        assert.ok(visited.has('investigate') && t < 4, `seed ${seed}: ran to it`)
        bold++
        continue
      }
      timid++
      for (const step of ['alert', 'investigate', 'search'] as Intent[]) assert.ok(visited.has(step), `seed ${seed} ${step}`)
      assert.ok(searched > 0 && seenAt.n > 0)
      const mx = seenAt.x / seenAt.n, mz = seenAt.z / seenAt.n
      assert.ok(Math.hypot(mx, mz + 2) < 2.6, `seed ${seed}: searched near the shot, not at the player (${mx}, ${mz})`)
      assert.ok(t < 45, `seed ${seed}: gave up`)
    }
  }
  assert.ok(bold > 0 && timid > 0, `${bold} bold, ${timid} timid`)
  assert.ok(found <= timid / 4, `${found} of ${timid} timid searchers stumbled on the player`)
  // The same lurker without this layer.
  const [o] = hall(null, [[0.55, -6.3, 2.75, 'lurk']])
  const s = senses(0, -2, 0, 1)
  for (let t = 0; t < 10; t += 1 / 60) frame(null, [o], s, 1 / 60)
  assert.equal(o.mode, 'lurk')
}

// Reaction to the same shot comes at different moments for different zombies.
{
  const starts: number[] = []
  for (let seed = 1; seed <= 10; seed++) {
    const director = new EnemyDirector(seed)
    const [o] = hall(director, [[0, -6, Math.PI, 'lurk']], seed)
    const s = senses(0, 0, 0, 1)
    frame(director, [o], s, 1 / 60)
    director.noise('shot', 0, 0)
    let t = 0
    for (; t < 3 && o.mode !== 'shamble' && o.mode !== 'sprint'; t += 1 / 60) frame(director, [o], s, 1 / 60)
    starts.push(t)
  }
  assert.ok(Math.max(...starts) - Math.min(...starts) > 0.3, `${starts}`)
  assert.ok(Math.min(...starts) > 0.15, 'nothing moves on the very frame of the shot')
}

// Shining the light on it gives the player away even in silence.
{
  const director = new EnemyDirector(3)
  const [o] = hall(director, [[0.3, -5, 0, 'lurk']], 3)
  const s = senses(0, 0, 0, -1)
  let t = 0
  for (; t < 4 && intentOf(director, o) !== 'hunt'; t += 1 / 60) frame(director, [o], s, 1 / 60)
  assert.ok(t < 2, `took ${t}`)
}

// Running is heard across a good stretch of the hall. Walking is not.
for (const [speed, expect] of [[3.6, true], [1.85, false]] as const) {
  const director = new EnemyDirector(4)
  // An idler behind the player, facing away, beyond the walk's reach.
  const [o] = hall(director, [[0, 3.5, 0, 'lurk']], 4)
  const s = senses(0, -2.5, 0, -1)
  frame(director, [o], s, 1 / 60)
  let woke = false
  for (let t = 0; t < 1.5; t += 1 / 60) {
    s.speed = speed
    frame(director, [o], s, 1 / 60)
    if (intentOf(director, o) !== 'idle') woke = true
  }
  assert.equal(woke, expect, `speed ${speed}`)
}

// A hunter loses a player who gets clear in the dark, and walks to where
// they were last going instead of homing on them.
{
  let lost = 0
  for (let seed = 1; seed <= 10; seed++) {
    const director = new EnemyDirector(seed)
    const [o] = hall(director, [[0, -6.5, 0, 'shamble']], seed)
    const s = senses(0, -0.5, 0, -1)
    let t = 0
    for (; t < 3 && intentOf(director, o) !== 'hunt'; t += 1 / 60) frame(director, [o], s, 1 / 60)
    assert.equal(intentOf(director, o), 'hunt')
    // Turn the light away and back off fast enough to stay clear, then stand still.
    s.fz = 1
    for (t = 0; t < 6; t += 1 / 60) {
      const going = s.z < 4
      s.vz = going ? 1.6 : 0
      s.speed = going ? 1.6 : 0
      if (going) s.z += 1.6 / 60
      frame(director, [o], s, 1 / 60)
      if (intentOf(director, o) === 'investigate' || intentOf(director, o) === 'search') { lost++; break }
    }
  }
  console.log(`enemy AI: ${lost} of 10 hunters lost a player who slipped off in the dark`)
  assert.ok(lost >= 7, `${lost} of 10 lost them`)
}

// Three coming down the hall from the same end, nose to tail. Alone, zombieBrain
// brings them in file down the middle, on average; this layer spreads them across the hall
// and sends them in by turns.
{
  const line: [number, number, number, 'shamble'][] = [[0.05, -7, 0, 'shamble'], [-0.05, -6.2, 0, 'shamble'], [0.1, -5.4, 0, 'shamble']]
  const widest = (director: EnemyDirector | null, seed: number) => {
    const zombies = hall(director, line, seed)
    const s = senses(0, 3, 0, -1)
    let sum = 0, n = 0
    for (let t = 0; t < 14; t += 1 / 60) {
      frame(director, zombies, s, 1 / 60)
      const coming = zombies.filter(o => o.z < s.z - 2.2 && o.z > s.z - 6.5)
      if (coming.length < 2) continue
      sum += Math.max(...coming.map(o => o.x)) - Math.min(...coming.map(o => o.x))
      n++
    }
    return n ? sum / n : 0
  }
  let plain = 0, spread = 0
  for (let seed = 1; seed <= 8; seed++) {
    plain += widest(null, seed) / 8
    spread += widest(new EnemyDirector(seed), seed) / 8
  }
  console.log(`enemy AI: mean spread across the hall ${spread.toFixed(2)} m, zombieBrain alone ${plain.toFixed(2)} m`)
  assert.ok(spread > 1.1 && spread > plain * 1.8, `mean spread ${spread.toFixed(2)} against ${plain.toFixed(2)}`)
}

// Taking turns: rarely more than two at the player's throat while the rest
// wait out of reach, and as the player cuts the front ones down the others
// come in. A run of hits buys a breather.
{
  // The same three with zombieBrain alone: the third ends up wedged between
  // the two at the player, running on the spot. With this layer it goes round
  // to a free side, or waits its turn where it can be seen.
  const wedged = (director: EnemyDirector | null, seed: number) => {
    const zombies = hall(director, [[-1, -3, 0, 'shamble'], [0, -3.4, 0, 'shamble'], [1, -3.8, 0, 'shamble']], seed)
    const s = senses(0, 0, 0, -1)
    const past = zombies.map(() => [] as number[])
    let stuck = 0
    for (let f = 0; f < 12 * 60; f++) {
      frame(director, zombies, s, 1 / 60)
      zombies.forEach((o, i) => {
        const d = Math.hypot(o.x, o.z), was = past[i].length >= 30 ? past[i].shift()! : Infinity
        past[i].push(d)
        if ((o.mode === 'sprint' || o.mode === 'shamble') && d > ZOMBIE.reach && d < 1.6 && Math.abs(was - d) < 0.05) stuck++
      })
    }
    return stuck / (12 * 60)
  }
  let plainStuck = 0, aiStuck = 0
  for (let seed = 1; seed <= 6; seed++) {
    plainStuck += wedged(null, seed) / 6
    aiStuck += wedged(new EnemyDirector(seed), seed) / 6
  }
  console.log(`enemy AI: running on the spot ${aiStuck.toFixed(2)} of the time, zombieBrain alone ${plainStuck.toFixed(2)}`)
  assert.ok(plainStuck > 0.4 && aiStuck < plainStuck / 4, `running on the spot: ${aiStuck.toFixed(2)} against ${plainStuck.toFixed(2)}`)

  for (let seed = 1; seed <= 6; seed++) {
    const director = new EnemyDirector(seed)
    const zombies = hall(director, [[-1, -3, 0, 'shamble'], [0, -3.4, 0, 'shamble'], [1, -3.8, 0, 'shamble']], seed)
    const s = senses(0, 0, 0, -1)
    const clawed = new Set<Zombie>()
    let crowded = 0, frames = 0, held = 0, lull = false, aim = 0
    for (let t = 0; t < 40; t += 1 / 60) {
      frame(director, zombies, s, 1 / 60)
      frames++
      // Every second and a half, a body shot into the nearest.
      if ((aim += 1 / 60) > 1.5) {
        aim = 0
        const live = zombies.filter(o => o.mode !== 'dead' && o.mode !== 'waiting')
          .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
        if (live.length && Math.hypot(live[0].x, live[0].z) < 2) strike(live[0], 'torso', 0, -1)
      }
      const claws = zombies.filter(o => o.mode === 'claw')
      claws.forEach(o => clawed.add(o))
      if (claws.length > 2) crowded++
      for (const o of zombies) {
        const m = director.minds.get(o)!
        if (m.holding) {
          held++
          assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > ZOMBIE.reach, 'a waiting zombie keeps out of reach')
        }
      }
      if (director.lull > 0) lull = true
      assert.ok(director.pressure <= AI.pressureMax)
    }
    assert.ok(crowded / frames < 0.12, `seed ${seed}: three at once ${(100 * crowded / frames).toFixed(1)}%`)
    assert.ok(held > 30, `seed ${seed}: somebody waited`)
    assert.equal(clawed.size, 3, `seed ${seed}: everyone got a turn`)
    assert.ok(lull, `seed ${seed}: the hits bought a breather`)
  }
}

// Bodies come back: one put back in the hall makes for the last shot it heard,
// not for the player.
{
  const director = new EnemyDirector(9)
  const [o] = hall(director, [[0, -6, 0, 'shamble']], 9)
  const s = senses(0, 2, 0, 1)
  frame(director, [o], s, 1 / 60)
  director.noise('shot', -1, -1)
  o.mode = 'dead'
  frame(director, [o], s, 1 / 60)
  assert.equal(director.minds.get(o)!.token, false)
  place(o, 0.4, 4.3, Math.PI, 'shamble')
  frame(director, [o], s, 1 / 60)
  const m = director.minds.get(o)!
  assert.equal(m.intent, 'investigate')
  assert.ok(Math.hypot(m.lkpX + 1, m.lkpZ + 1) <= 2.2 + 1e-9, 'toward the shot')
}

// Over a long fight at any frame rate: inside the hall, never inside the
// camera, never NaN, and a paused frame changes nothing.
for (const dt of [1 / 144, 1 / 30, 0.075]) {
  const director = new EnemyDirector(11)
  const zombies = hall(director, [[0.55, -6.3, 2.75, 'lurk'], [-1, 4, Math.PI, 'shamble'], [1.2, -7, 0, 'shamble']], 11)
  const s = senses(0, 0, 0, -1, 0.3)
  for (let t = 0; t < 60; t += dt) {
    // Weave about, sweep the light, and fire now and then.
    s.x = 1.2 * Math.sin(t * 0.3)
    s.z = 2.5 * Math.sin(t * 0.17)
    const yaw = Math.sin(t * 0.7) * 2.2
    s.fx = -Math.sin(yaw)
    s.fz = -Math.cos(yaw)
    s.speed = 0.6
    if (Math.floor(t / 2.7) !== Math.floor((t - dt) / 2.7)) director.noise('shot', s.x, s.z)
    frame(director, zombies, s, dt)
    for (const o of zombies) {
      assert.ok(Number.isFinite(o.x) && Number.isFinite(o.z) && Number.isFinite(o.heading) && Number.isFinite(o.speed))
      assert.ok(Math.abs(o.x) <= HALL.x && o.z >= HALL.far && o.z <= HALL.near)
      assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 0.55, 'never inside the camera')
      assert.ok(o.speed <= ZOMBIE.sprint * 1.2 + 1e-9)
    }
  }
  const before = zombies.map(o => [o.x, o.z, o.heading, o.mode])
  frame(director, zombies, s, 0)
  assert.deepEqual(zombies.map(o => [o.x, o.z, o.heading, o.mode]), before)
}

// A director only keeps as many minds as it was given room for.
{
  const director = new EnemyDirector(1, 2)
  const zombies = [makeZombie(1), makeZombie(2), makeZombie(3)]
  assert.ok(director.adopt(zombies[0]) && director.adopt(zombies[1]))
  assert.equal(director.adopt(zombies[2]), null)
  assert.equal(director.adopt(zombies[0]), director.minds.get(zombies[0]))
  director.forget(zombies[0])
  assert.ok(director.adopt(zombies[2]))
  assert.equal(director.snapshot().length, 2)
}

// The hook: runs first, passes everything through, undoes cleanly, and a
// failure switches it off without breaking the rig.
{
  const calls: string[] = []
  class Rig { update(body: string, walker: unknown, _contacts: unknown, _floor: number, dt: number) { calls.push(`rig ${body} ${typeof walker} ${dt}`) } }
  const plain = Rig.prototype.update
  const undo = patchPost<string>(Rig.prototype as never, (body, walker, dt) => calls.push(`ai ${body} ${isZombieMind(walker)} ${dt}`))
  new Rig().update('a', makeZombie(1), [], 0, 0.5)
  assert.deepEqual(calls, ['ai a true 0.5', 'rig a object 0.5'])
  undo()
  assert.equal(Rig.prototype.update, plain)

  let reported = 0
  const undoBad = patchPost<string>(Rig.prototype as never, () => { throw new Error('boom') }, () => reported++)
  calls.length = 0
  new Rig().update('b', {}, [], 0, 1)
  new Rig().update('c', {}, [], 0, 1)
  assert.equal(reported, 1)
  assert.deepEqual(calls, ['rig b object 1', 'rig c object 1'])
  undoBad()
  assert.equal(Rig.prototype.update, plain)

  assert.equal(isZombieMind({ x: 0, z: 0, heading: 0, speed: 0, random: Math.random }), false, 'a plain walker')
  assert.equal(isZombieMind(null), false)
}

console.log('enemy AI ok')
