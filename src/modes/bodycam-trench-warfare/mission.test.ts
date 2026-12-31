// The night's script, the field, the feet and the men, as numbers. No three, no page.
import assert from 'node:assert/strict'
import { Mission, PHASES, SCRIPT, barrageTarget, bombardTarget, startPhase, type Cue, type MissionInput, type Phase } from './mission.ts'
import {
  CRATERS, ENEMY, ENEMY_MOUTH, FAR, FIELD, LADDERS, WIRE, craterCover, farHeight, fieldCells, fieldHeight, fieldMove, inGap, seeded,
  torn, wireAt,
} from './field.ts'
import { FEET, canStand, exposure, makeFeet, stepFeet, type Feet } from './ground.ts'
import { Battle, TROOPS, bayZ, hitOdds, type Wearer } from './troops.ts'
import { MOUTH, STEPS, TRENCH, WALKWAY, groundCells, inTrench, inside } from './layout.ts'
import { ENEMY_LINE, LANES, POSTS, fieldHeight as nearHeight, wireGap } from './battlefield.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e

// ---------------------------------------------------------------- the field

// It meets the trench module's ground level at the seam (our trench's mouth), and their trench's lip level.
assert.equal(FIELD.seam, MOUTH[0].x0)
for (const z of [-40, -12, 0, 20]) {
  assert.ok(near(fieldHeight(FIELD.seam, z), TRENCH.ground), 'level where the trench ground hands over')
  assert.ok(near(fieldHeight(ENEMY_MOUTH.x1, z), TRENCH.ground), 'level at their parapet')
  assert.ok(near(fieldHeight(ENEMY_MOUTH.x0, z), TRENCH.ground), 'level at their parados')
}
assert.equal(torn(-25), 1, 'torn up in the middle of no-man\'s-land')
// The trench module's ground now stops at the seam; the field's cells start there and leave their trench open.
for (const r of groundCells(40, FIELD.seam)) assert.ok(r.x0 >= FIELD.seam - 1e-9, 'trench ground stays east of the seam')
assert.ok(groundCells(40, FIELD.seam).length > 0)
for (const r of fieldCells()) {
  assert.ok(r.x1 <= FIELD.seam + 1e-9)
  assert.ok(!(r.x0 < ENEMY.x1 && r.x1 > ENEMY.x0), 'no ground over their trench')
}
// One ground: the firing line's own near field (battlefield.ts) out to their
// forward line, untouched; the far field beyond; a smooth blend between.
for (let z = -30; z <= 10; z += 0.7) {
  for (let x = FIELD.seam; x >= FAR.from; x -= 0.37) assert.equal(fieldHeight(x, z), nearHeight(x, z))
  for (let x = FAR.to; x > ENEMY_MOUTH.x1; x -= 0.53) assert.equal(fieldHeight(x, z), farHeight(x, z))
  let previous = fieldHeight(FAR.from + 1, z)
  for (let x = FAR.from + 1; x > FAR.to - 1; x -= 0.05) {
    const h = fieldHeight(x, z)
    assert.ok(Math.abs(h - previous) < 0.06, `no step in the ground where the fields meet (${x.toFixed(2)}, ${z.toFixed(1)})`)
    previous = h
  }
}
assert.ok(FAR.from < ENEMY_LINE - 2.5, 'their forward line, ditch and spoil, stays wholly in the near field')
// Shell holes are holes: lower in the middle, cover for a man down in one.
const big = CRATERS[0]
assert.ok(fieldHeight(big.x, big.z) < TRENCH.ground - 0.6)
assert.ok(craterCover(big.x, big.z) > 0.6)
assert.equal(craterCover(-3, -1.6), 0)
for (const c of CRATERS) {
  assert.ok(!inTrench(c.x, c.z) && c.x < -8 && c.x > ENEMY.x1, 'no crater in a trench')
  assert.ok(c.x + 1.9 * c.r <= FAR.to, 'the far field\'s holes stay out of the near field')
}
// Their forward line is cover too, for whoever gets down into it.
assert.ok(craterCover(ENEMY_LINE, 0) > 0.6)
// The same field every visit.
assert.equal(seeded(4)(), seeded(4)())

// Wire: our belts are open exactly where the trench module leaves its lanes
// (battlefield.ts wireGap: the squad's posts and the crater lanes), so the
// men, the wearer and the drawn wire agree. Every ladder has a lane in front.
const ours = WIRE.filter(b => b.ours)
for (let z = -28; z <= 5; z += 0.05) for (const belt of ours) assert.equal(inGap(belt, z), wireGap(z), `belt gap at ${z.toFixed(2)}`)
for (const z of LADDERS) {
  assert.ok(ours.every(b => inGap(b, z)), `a lane through both belts in front of the ladder at ${z}`)
  assert.ok(STEPS.some(s => z > s.z0 + 0.3 && z < s.z1 - 0.3), 'every ladder stands on a fire step')
  assert.ok(POSTS.every(post => Math.abs(post - z) > 0.9), 'and clear of the squad at their posts')
}
for (const { z } of LANES) assert.ok(ours.every(b => inGap(b, z)))
const lane = LADDERS[1]
assert.equal(wireAt(-4.2, -10), WIRE[0], 'uncut wire away from the lanes')
assert.equal(wireAt(-4.2, lane), null)
// Walking into uncut wire stops at its edge; through a lane it goes.
let step = fieldMove(-3.5, -10, -4.0, -10)
assert.ok(step.blockedX && step.snag === WIRE[0] && step.x > -4.2)
step = fieldMove(-3.5, lane, -4.0, lane)
assert.ok(!step.blockedX && step.snag === null)
assert.ok(near(step.y, fieldHeight(-4.0, lane)))
// Their wire has lanes cut through both belts that line up.
const theirs = WIRE.filter(b => !b.ours)
assert.ok(theirs[0].gaps.some(([a, b]) => theirs[1].gaps.some(([c, d]) => Math.min(b, d) - Math.max(a, c) > 1)), 'a way through both')

// ---------------------------------------------------------------- the feet

// `stand` is the firing line's rise onto the step (infantry.ts lift, 0 .. 1).
function walk(f: Feet, dx: number, dz: number, seconds: number, out: boolean, stand = 0) {
  const results = []
  for (let t = 0; t < seconds; t += 1 / 60) results.push(stepFeet(f, f.x + dx / 60, f.z + dz / 60, 1 / 60, out, stand))
  return results
}
// Stood up to the step where the firing line would stand him: facing the parapet, beside a step.
assert.ok(canStand(0, -1.6, Math.PI / 2, 0))
assert.ok(!canStand(0, -1.6, 0, 0), 'not looking down the bay')
assert.ok(!canStand(0, -1.6, Math.PI / 2, 3.2), 'not at a run')
assert.ok(!canStand(0, -10, Math.PI / 2, 0), 'not behind the traverse')
const feet = makeFeet(0.21, -1.6)
walk(feet, -1.8, 0, 0.6, false, FEET.braced - 0.02)
assert.equal(feet.zone, 'trench', 'not yet up far enough to count as on the step')
walk(feet, -1.8, 0, 0.6, false, 1)
assert.equal(feet.zone, 'step', 'stood up to the fire step')
// The feet stay on the boards: the rise is the chest's, as the firing line has it.
assert.ok(STEPS.every(s => !inside(s, feet.x, feet.z)) && near(feet.y, TRENCH.floor, 0.01))
assert.ok(TRENCH.chest + TRENCH.stepHeight > TRENCH.parapet + 0.1, 'stood to, the lens clears the bags')
// Before the whistle the parapet holds; after it, over he goes.
walk(feet, -1.8, 0, 1, false, 1)
assert.equal(feet.zone, 'step')
const climb = walk(feet, -1.8, 0, 2.5, true, 1)
assert.equal(feet.zone, 'field', 'over the top once the whistle has gone')
assert.ok(climb.some(r => r.landed === 'climbed'))
assert.ok(feet.x < -1.5 && near(feet.y, fieldHeight(feet.x, feet.z), 0.05))
// The scramble starts from where standing to had the chest: no jump in the picture.
const scramble = makeFeet(0.21, -1.6)
walk(scramble, -1.8, 0, 0.2, true, 1)
for (let i = 0; i < 60 && scramble.zone !== 'climb'; i++) stepFeet(scramble, scramble.x - 0.03, scramble.z, 1 / 60, true, 1)
assert.equal(scramble.zone, 'climb')
assert.ok(near(scramble.y + scramble.lift, TRENCH.stepHeight, 0.03), 'chest where the step had it')
// Only from the step: down on the boards, the parapet holds even after the whistle.
const low = makeFeet(0.21, -3)
walk(low, -1.8, 0, 2, true, 0)
assert.equal(low.zone, 'trench')
// Down from the step again, backwards.
const back = makeFeet(0.21, -3)
walk(back, -1.8, 0, 0.5, false, 1)
walk(back, 1.5, 0, 0.3, false, 0)
assert.equal(back.zone, 'trench')
assert.ok(STEPS.every(s => !inside(s, back.x, back.z)))
// Across the open and into their trench.
const across = makeFeet(0, 0)
Object.assign(across, { zone: 'field', x: -46, z: -2.9, y: fieldHeight(-46, -2.9) })
const drop = walk(across, -2.5, 0, 3, true)
assert.equal(across.zone, 'enemy')
assert.ok(drop.some(r => r.landed === 'dropped'))
assert.ok(across.x > ENEMY.x0 && across.x < ENEMY.x1 && near(across.y, TRENCH.floor, 0.02))
// Exposure: hidden below the parapet, a head over it on the step, all of him in the open unless in a hole.
assert.equal(exposure('trench', 0), 0)
assert.ok(exposure('step', 0) < exposure('field', 0))
assert.ok(exposure('field', 1) < exposure('field', 0) * 0.3)

// ---------------------------------------------------------------- the script

assert.equal(startPhase('?mode=bodycam-trench-warfare&phase=push'), 'push')
assert.equal(startPhase('?phase=bogus'), 'standTo')
assert.equal(startPhase(''), 'standTo')

/** A small stand-in world: men sent come and are shot down after a while. */
function run(start: Phase, plan: (m: Mission, input: MissionInput, cues: Cue[]) => void, seconds = 400) {
  const m = new Mission(start)
  const input: MissionInput = { dt: 1 / 30, zone: 'trench', dead: false, snagged: false, x: 0.2, z: -1.6, attackers: 0, pending: 0, raiders: 0, defenders: 4 }
  const all: Cue[] = []
  const phases: Phase[] = [m.phase]
  for (let t = 0; t < seconds && !m.ended; t += input.dt) {
    const cues = m.step(input)
    all.push(...cues)
    if (phases.at(-1) !== m.phase) phases.push(m.phase)
    plan(m, input, cues)
  }
  return { m, all, phases }
}

// The whole night, played well: each wave falls, the wearer goes over and takes their trench.
let wave = 0
const full = run('standTo', (m, input, cues) => {
  for (const c of cues) if (c.kind === 'wave') { input.pending = c.count; wave = m.total }
  if (input.pending && m.total - wave > 1) { input.attackers += input.pending; input.pending = 0 }
  if (input.attackers && m.total - wave > 12) input.attackers = 0
  if (m.phase === 'whistle' && m.clock > 3) input.zone = 'field'
  if (m.phase === 'push' && m.clock > 20) { input.zone = 'enemy'; input.x = ENEMY.landX }
  if (m.phase === 'storm' && m.clock > 4) input.defenders = 0
})
assert.deepEqual(full.phases, ['standTo', 'barrage', 'assault', 'lull', 'bombard', 'whistle', 'push', 'storm', 'won'])
assert.equal(full.m.ended?.won, true)
assert.equal(full.m.ended?.reason, 'taken')
const kinds = new Set(full.all.map(c => c.kind))
for (const k of ['radio', 'sound', 'shell', 'flare', 'wave', 'over', 'end'] as const) assert.ok(kinds.has(k), `the night has a ${k}`)
assert.equal(full.all.filter(c => c.kind === 'wave').length, SCRIPT.waves.length)
assert.ok(full.all.filter(c => c.kind === 'sound' && c.name === 'whistle').length >= 8, 'whistles at the start, their attack, and ours')
assert.ok(full.all.filter(c => c.kind === 'shell' && !c.ours).length > 10, 'their bombardment')
assert.ok(full.all.filter(c => c.kind === 'shell' && c.ours).length > 10, 'ours, before the push')
// Their shells never land in our trench; ours land on their line.
for (const c of full.all) {
  if (c.kind !== 'shell') continue
  if (!c.ours) assert.ok(!WALKWAY.some(r => c.x > r.x0 - 2 && c.x < r.x1 + 2 && c.z > r.z0 - 2 && c.z < r.z1 + 2))
  else assert.ok(c.x < -30)
}
const r = seeded(9)
for (let i = 0; i < 200; i++) {
  const t = barrageTarget(r, -5)
  assert.ok(!WALKWAY.some(w => t.x > w.x0 - 2.4 && t.x < w.x1 + 2.4 && t.z > w.z0 - 2.4 && t.z < w.z1 + 2.4))
  assert.ok(bombardTarget(r, -5).x < ENEMY.x1 + 6.01)
}
// Radio lines go out as plain words (the captions add their own ">> ").
for (const c of full.all) if (c.kind === 'radio') assert.ok(c.text.length > 3 && !c.text.startsWith('>>'))
// The recording ends a few seconds after it is won.
assert.ok(full.m.cardIn()! > 0)

// Killed: the wearer going down ends it at once, whatever the phase.
const killed = run('assault', (m, input) => { if (m.clock > 5) input.dead = true })
assert.equal(killed.m.ended?.won, false)
assert.equal(killed.m.ended?.reason, 'killed')
assert.equal(killed.m.phase, 'lost')
// Overrun: too many of theirs in our trench.
const overrun = run('assault', (m, input) => { if (m.clock > 8) input.raiders = SCRIPT.breach })
assert.equal(overrun.m.ended?.reason, 'overrun')
// Nobody climbs out before the whistle; after it the script nags until he goes.
const shirk = run('bombard', () => {}, 60)
assert.equal(shirk.m.phase, 'whistle')
assert.ok(shirk.m.out)
assert.ok(shirk.all.filter(c => c.kind === 'radio').length >= 5, 'reminders to go over')
const early = new Mission('assault')
assert.equal(early.out, false)
for (const p of PHASES) assert.equal(new Mission(p).phase, p)

// ---------------------------------------------------------------- the men

assert.ok(hitOdds(5, 1) > hitOdds(40, 1) * 3, 'close in, they hit far more often')
assert.equal(hitOdds(5, 0), 0, 'nothing hits a man below the parapet')
assert.ok(hitOdds(10, 0.35) < hitOdds(10, 1))
assert.ok(bayZ(-10) === -8 + 0.4 || bayZ(-10) === -12 - 0.4, 'never behind the traverse')

const wearer: Wearer = { x: 0.21, y: 0, z: -3, zone: 'trench', exposure: 0, dead: false }
const battle = new Battle({ attackers: 5, defenders: 4, friends: 3 })
battle.manOurLine()
for (const f of battle.friends) assert.ok(STEPS.some(s => inside(s, f.x, f.z)) && f.y === TRENCH.stepHeight, 'ours stand to on the steps')
// Our second file stands between the firing line's squad, the ladders and the ammunition boxes.
for (const z of TROOPS.posts) {
  assert.ok(POSTS.every(post => Math.abs(post - z) > 0.9) && LADDERS.every(l => Math.abs(l - z) > 0.8), `post ${z} is clear`)
  assert.ok([-2.4, -15.2].every(box => Math.abs(box - z) > 0.6))
}
battle.wave(5, -3)
let wounds = 0, jumps = 0, shots = 0, kills = 0
for (let t = 0; t < 40; t += 1 / 30) {
  for (const a of battle.step(1 / 30, wearer)) {
    if (a.kind === 'shot') { shots++; if (a.hit === 'wearer') wounds++ }
    if (a.kind === 'jump') jumps++
    if (a.kind === 'killed') kills++
  }
}
assert.equal(battle.pending, 0, 'the whole wave came out of the dark')
assert.ok(shots > 3, 'both sides fire')
assert.equal(wounds, 0, 'no rifle hits a man below the parapet')
assert.ok(jumps + kills > 0, 'the wave either reached our trench or was shot down')
// The wearer's rounds kill them: a body shot drops a man, a limb only wings him.
const fresh = new Battle({ attackers: 1, defenders: 1, friends: 1 })
fresh.wave(1, 0)
fresh.step(2, wearer)
const man = fresh.men.find(m => m.role === 'attacker')!
assert.equal(man.task, 'advance')
assert.equal(fresh.hit(man, 'limb', -1, 0), false)
assert.equal(fresh.hit(man, 'limb', -1, 0), true)
assert.equal(man.task, 'dead')
// Their gun only fires while it is manned and someone is out in the open.
const gunBattle = new Battle({ attackers: 0, defenders: 2, friends: 0 })
gunBattle.manTheirLine()
const open: Wearer = { x: -20, y: 2, z: -6, zone: 'field', exposure: 1, dead: false }
let rounds = 0, gunHits = 0
for (let t = 0; t < 30; t += 1 / 30) for (const a of gunBattle.step(1 / 30, open)) if (a.kind === 'round') { rounds++; if (a.hit) gunHits++ }
assert.ok(rounds > 40, 'it traverses in bursts')
assert.ok(gunHits < rounds * 0.2, 'most of a burst goes into the mud')
const gunner = gunBattle.men.find(m => m.role === 'gunner')!
gunBattle.hit(gunner, 'torso', 1, 0)
let after = 0
for (let t = 0; t < 10; t += 1 / 30) for (const a of gunBattle.step(1 / 30, open)) if (a.kind === 'round') after++
assert.equal(after, 0, 'silenced with its gunner')
// Over the top: ours climb out in turn, cross, and drop into their trench.
const push = new Battle({ attackers: 0, defenders: 0, friends: 3 })
push.manOurLine()
push.over()
const out: Wearer = { x: -20, y: 2, z: -3, zone: 'field', exposure: 1, dead: false }
for (let t = 0; t < 60; t += 1 / 30) push.step(1 / 30, out)
for (const f of push.friends) assert.ok(f.task === 'raid' && f.x < ENEMY.x1 + 1, `our man ${f.id} made their trench (${f.task} at ${f.x.toFixed(1)})`)
assert.ok(TROOPS.posts.length >= 3)

console.log('bodycam trench warfare mission tests passed')
