// Bodycam Trial zombies: pure behaviour, pose, ragdoll and hit tests. No three, no DOM.
import assert from 'node:assert/strict'
import { B, BONE_COUNT, P, POINTS, POINT_COUNT, bindPositions, makePose, posedPoints, type Placement } from './zombieRig.ts'
import { alert, angleTo, createBrain, hitBrain, stepBrain, type Brain, type ZombieMode } from './zombieBrain.ts'
import { gaitWeights, zombiePose } from './zombiePose.ts'
import { RAGDOLL, RAG_FRAMES, ZombieRagdoll, ragdollFrames, type RagdollWorld } from './zombieRagdoll.ts'
import { hitTest, rayCapsule, rayNear } from './zombieHit.ts'
import { DIRECTOR, Director, budget, corpseToClear, pickSpawn, scoreSpawn } from './zombieDirector.ts'

const dt = 1 / 60
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps
const at = (x = 0, z = 0, heading = 0): Placement => ({ x, y: 0, z, heading, scale: 1 })
const flat: RagdollWorld = { floor: () => 0, walls: [] }

// --- rig and forward kinematics ---------------------------------------------------------------------------
{
  const bind = bindPositions()
  const pts = posedPoints(makePose(), at())
  // With no rotation the points are bone bind positions plus their offsets.
  for (let i = 0; i < POINT_COUNT; i++) {
    const [, bone, off] = POINTS[i]
    for (let k = 0; k < 3; k++) assert.ok(near(pts[i * 3 + k], bind[bone * 3 + k] + off[k]), `bind point ${i}`)
  }
  assert.ok(pts[P.headTop * 3 + 1] > 1.75 && pts[P.headTop * 3 + 1] < 1.9, 'upright about 1.8 m tall')
  assert.ok(pts[P.shoulderL * 3] > 0 && pts[P.hipL * 3] > 0, 'left is +X in bind pose')
  // Heading turns +Z (forward) towards +X, as three's rotation.y does.
  const turned = posedPoints(makePose(), at(0, 0, Math.PI / 2))
  assert.ok(turned[P.toeL * 3] - turned[P.ankleL * 3] > 0.14, 'toes point +X after a quarter turn')
  assert.ok(near(turned[P.shoulderL * 3 + 2], -0.168, 1e-6), 'left shoulder swings to -Z')
}

// --- pose: hunched, ragged, arms hanging -------------------------------------------------------------------
{
  const b = createBrain({ seed: 3, aware: true })
  const pose = zombiePose(b, makePose())
  const pts = posedPoints(pose, at())
  const upright = posedPoints(makePose(), at())
  const y = (p: Float64Array, i: number) => p[i * 3 + 1]
  const z = (p: Float64Array, i: number) => p[i * 3 + 2]
  assert.ok(y(pts, P.headTop) < y(upright, P.headTop) - 0.12, `hunched lower (${y(pts, P.headTop).toFixed(2)} m)`)
  assert.ok(z(pts, P.neck) > z(pts, P.pelvis) + 0.2, 'shoulders thrust ahead of the hips')
  assert.ok(y(pts, P.handL) < y(pts, P.shoulderL) - 0.4 && y(pts, P.handR) < y(pts, P.shoulderR) - 0.4, 'arms hang')
  assert.ok(Math.abs(y(pts, P.ankleL)) < 0.12 && Math.abs(y(pts, P.ankleR)) < 0.12, 'feet stay near the floor')
  assert.ok(z(pts, P.kneeL) > z(pts, P.hipL) + 0.05, 'knees bent forward')
  assert.ok(pose.rot.every(Number.isFinite) && pose.rot.length === BONE_COUNT * 3)
  const w = gaitWeights(0.6), r = gaitWeights(4)
  assert.ok(w.walk > 0.9 && w.run < 0.05 && r.run > 0.95 && r.walk < 0.05, 'shamble and sprint layers separate')
}

// --- brain: erratic shamble / jerky burst cycle ------------------------------------------------------------
function chase(seed: number, seconds: number, keep = 7) {
  const b = createBrain({ seed, aware: true })
  const modes: ZombieMode[] = []
  const speeds: Record<string, number[]> = {}
  const target = { x: 0, z: keep }
  for (let t = 0; t < seconds; t += dt) {
    // The target backs off to keep a fixed gap, so the zombie keeps deciding.
    target.x = b.x
    target.z = b.z + keep
    stepBrain(b, dt, target)
    if (modes[modes.length - 1] !== b.mode) modes.push(b.mode)
    ;(speeds[b.mode] ??= []).push(b.speed)
  }
  return { b, modes, speeds }
}
{
  const { modes, speeds } = chase(11, 40)
  const count = (m: ZombieMode) => modes.filter(x => x === m).length
  assert.ok(count('burst') >= 3, `bursts happen (${count('burst')} in 40 s: ${modes.join(' ')})`)
  assert.ok(count('shamble') >= 3, 'and it goes back to shambling')
  modes.forEach((m, i) => {
    if (m === 'burst') assert.equal(modes[i - 1], 'windup', 'every burst is preceded by a twitchy coil')
    if (m === 'stagger') assert.equal(modes[i - 1], 'burst', 'a stumble ends a burst')
  })
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
  const shamble = mean(speeds.shamble), burst = Math.max(...speeds.burst)
  assert.ok(shamble > 0.25 && shamble < 0.9, `slow shamble (${shamble.toFixed(2)} m/s)`)
  assert.ok(burst > 3, `fast burst (${burst.toFixed(2)} m/s)`)
  assert.ok(burst / shamble > 4, 'the burst is a sudden change of pace')
  // The shamble lurches: its speed varies a lot within a stride.
  const sh = speeds.shamble.slice(60)
  assert.ok(Math.max(...sh) - Math.min(...sh) > 0.25, 'lurching, uneven steps')
}
{
  // Sudden: from a standing coil to sprinting in a quarter of a second.
  const b = createBrain({ seed: 5, aware: true })
  const target = { x: 0, z: 8 }
  for (let i = 0; i < 2000 && b.mode !== 'burst'; i++) stepBrain(b, dt, { x: b.x, z: b.z + 7 })
  assert.equal(b.mode, 'burst')
  for (let t = 0; t < 0.25; t += dt) stepBrain(b, dt, { x: b.x, z: b.z + 7 })
  assert.ok(b.speed > 2.5, `bursts accelerate hard (${b.speed.toFixed(2)} m/s after 0.25 s)`)
  void target
}
{
  // Jerky: twitch channels snap to new targets within a few frames.
  const b = createBrain({ seed: 9, aware: true })
  let biggest = 0
  let prev = Array.from(b.twitch)
  for (let t = 0; t < 6; t += dt) {
    stepBrain(b, dt, { x: b.x, z: b.z + 7 })
    const cur = Array.from(b.twitch)
    for (let i = 0; i < cur.length; i++) biggest = Math.max(biggest, Math.abs(cur[i] - prev[i]))
    prev = cur
  }
  assert.ok(biggest > 0.02, `twitches snap (${biggest.toFixed(3)} rad in one frame)`)
}
{
  // Idle until it sees or hears you.
  const b = createBrain({ seed: 2 })
  assert.equal(b.mode, 'idle')
  stepBrain(b, dt, { x: 0, z: 30 })
  assert.equal(b.mode, 'idle', 'too far to notice')
  assert.ok(alert(b, 0, 20), 'a gunshot within earshot wakes it')
  assert.ok(b.aware && b.mode !== 'idle' && b.events.includes('notice'))
  const deaf = createBrain({ seed: 2 })
  assert.ok(!alert(deaf, 0, 40), 'out of earshot')
}
{
  // Close in: it attacks and strikes once per swing.
  const b = createBrain({ seed: 4, aware: true })
  b.events.length = 0
  for (let t = 0; t < 1.2; t += dt) stepBrain(b, dt, { x: 0, z: 0.8 })
  assert.ok(b.events.includes('strike'), 'swipes at the camera')
  assert.equal(b.events.filter(e => e === 'strike').length, 1)
  // Never walks into the lens.
  for (let t = 0; t < 4; t += dt) stepBrain(b, dt, { x: 0, z: 0.8 })
  assert.ok(Math.hypot(b.x, b.z - 0.8) > 0.4, 'keeps off the camera')
}

// --- hit flinch ------------------------------------------------------------------------------------------
{
  const b = createBrain({ seed: 21, kind: 'orderly', aware: true })
  for (let i = 0; i < 3000 && b.mode !== 'burst'; i++) stepBrain(b, dt, { x: b.x, z: b.z + 8 })
  for (let t = 0; t < 0.3; t += dt) stepBrain(b, dt, { x: b.x, z: b.z + 8 })
  assert.equal(b.mode, 'burst')
  const fast = b.speed
  const before = zombiePose(b, makePose())
  const beforePts = posedPoints(before, at(b.x, b.z, b.heading))
  // Shot from in front (bullet travels -Z, towards it as it runs +Z).
  const res = hitBrain(b, { part: 'torso', dx: 0, dy: 0, dz: -1 })
  assert.ok(res && !res.killed, 'one torso round does not drop it')
  assert.equal(b.mode, 'flinch', 'the sprint is broken off')
  // Immediate: the very next pose, after one frame, is thrown back.
  stepBrain(b, dt, { x: b.x, z: b.z + 8 })
  const after = zombiePose(b, makePose())
  const afterPts = posedPoints(after, at(b.x, b.z, b.heading))
  const dChest = after.rot[B.chest * 3] - before.rot[B.chest * 3]
  assert.ok(dChest < -0.2, `chest snaps back within a frame (${dChest.toFixed(2)} rad)`)
  assert.ok(afterPts[P.headTop * 3 + 2] - b.z < beforePts[P.headTop * 3 + 2] - (b.z - b.vz * dt) - 0.05, 'head thrown back')
  assert.ok(b.vz < fast * 0.5, `its momentum is knocked off (${b.vz.toFixed(2)} m/s)`)
  // ... and it recovers.
  for (let t = 0; t < 1.5; t += dt) stepBrain(b, dt, { x: b.x, z: b.z + 8 })
  assert.notEqual(b.mode, 'flinch')
  assert.ok(Math.abs(b.flinch[0]) < 0.05, 'flinch springs settle')
}
{
  // Arm and leg hits jerk the right parts.
  const b = createBrain({ seed: 8, aware: true })
  hitBrain(b, { part: 'armL', dx: 0, dy: 0, dz: -1 })
  stepBrain(b, dt, { x: 0, z: 5 })
  const p = zombiePose(b, makePose())
  const rest = zombiePose(createBrain({ seed: 8, aware: true }), makePose())
  assert.ok(p.rot[B.upperArmL * 3] - rest.rot[B.upperArmL * 3] > 0.3, 'hit arm flung back')
  const l = createBrain({ seed: 8, aware: true })
  hitBrain(l, { part: 'legR', dx: 0, dy: 0, dz: -1 })
  stepBrain(l, dt, { x: 0, z: 5 })
  assert.ok(zombiePose(l, makePose()).hips[1] < rest.hips[1] - 0.04, 'leg hit buckles the knees')
}
{
  // Damage: a head shot kills; body shots take a few; dead bodies ignore more hits.
  const h = createBrain({ seed: 1, aware: true })
  const r = hitBrain(h, { part: 'head', dx: 0, dy: 0, dz: -1 })
  assert.ok(r?.killed && h.mode === 'dead' && h.events.includes('death'))
  assert.equal(hitBrain(h, { part: 'torso', dx: 0, dy: 0, dz: -1 }), null)
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const b = createBrain({ seed, aware: true })
    let shots = 0
    while (b.mode !== 'dead' && shots < 10) { hitBrain(b, { part: 'torso', dx: 0, dy: 0, dz: -1 }); shots++ }
    assert.ok(shots >= 2 && shots <= 4, `${b.kind} takes ${shots} body shots`)
  }
}
{
  // Deterministic per seed.
  const a = chase(31, 8), b = chase(31, 8)
  assert.deepEqual(a.modes, b.modes)
  assert.equal(a.b.x, b.b.x)
  assert.ok(near(angleTo(3, -3), 2 * Math.PI - 6, 1e-9))
}

// --- ragdoll ---------------------------------------------------------------------------------------------
function drop(brain: Brain, world: RagdollWorld, extra: Partial<ConstructorParameters<typeof ZombieRagdoll>[0]> = {}) {
  const pts = posedPoints(zombiePose(brain, makePose()), { x: brain.x, y: brain.y, z: brain.z, heading: brain.heading, scale: 1 })
  const rag = new ZombieRagdoll({
    points: pts, vx: brain.vx, vz: brain.vz, fx: Math.sin(brain.heading), fz: Math.cos(brain.heading), ...extra,
  }, world)
  let t = 0
  while (rag.update(dt) && t < 10) t += dt
  return { rag, t, start: pts }
}
const lowest = (rag: ZombieRagdoll, world: RagdollWorld) => {
  let worst = Infinity
  for (let i = 0; i < POINT_COUNT; i++) {
    const p = rag.p
    worst = Math.min(worst, p[i * 3 + 1] - world.floor(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) - POINTS[i][3])
  }
  return worst
}
{
  // Flat floor: an instant crumple that settles and sleeps.
  const b = createBrain({ seed: 12, aware: true })
  const { rag, t } = drop(b, flat, { hit: { x: 0, y: 1.5, z: 0.1, dx: 0, dy: 0, dz: -1, strength: 1 } })
  assert.ok(!rag.awake && t < RAGDOLL.life + 0.1, `comes to rest (${t.toFixed(2)} s)`)
  assert.ok(lowest(rag, flat) > -0.012, 'nothing sinks through the floor')
  assert.ok(rag.strain() < 0.06, `bones keep their length (${(rag.strain() * 100).toFixed(1)}%)`)
  let top = 0
  for (let i = 0; i < POINT_COUNT; i++) top = Math.max(top, rag.p[i * 3 + 1])
  assert.ok(top < 0.5, `lies crumpled on the floor (highest point ${top.toFixed(2)} m)`)
}
{
  // Instant: by 0.3 s the head has already dropped a long way (no slow topple).
  const b = createBrain({ seed: 13, aware: true })
  const pts = posedPoints(zombiePose(b, makePose()), at())
  const rag = new ZombieRagdoll({ points: pts, vx: 0, vz: 0, fx: 0, fz: 1 }, flat)
  for (let t = 0; t < 0.3; t += dt) rag.update(dt)
  assert.ok(pts[P.headTop * 3 + 1] - rag.p[P.headTop * 3 + 1] > 0.45, 'collapses at once')
  // Knees fold forward, never backward.
  for (let t = 0; t < 3; t += dt) rag.update(dt)
  const p = rag.p
  for (const [hip, knee, ankle] of [[P.hipL, P.kneeL, P.ankleL], [P.hipR, P.kneeR, P.ankleR]]) {
    const hx = p[P.hipL * 3] - p[P.hipR * 3], hy = p[P.hipL * 3 + 1] - p[P.hipR * 3 + 1], hz = p[P.hipL * 3 + 2] - p[P.hipR * 3 + 2]
    const ux = p[P.chest * 3] - p[0], uy = p[P.chest * 3 + 1] - p[1], uz = p[P.chest * 3 + 2] - p[2]
    const f = [hy * uz - hz * uy, hz * ux - hx * uz, hx * uy - hy * ux]
    const fl = Math.hypot(f[0], f[1], f[2])
    const m = [0, 1, 2].map(k => (p[hip * 3 + k] + p[ankle * 3 + k]) / 2)
    const ahead = [0, 1, 2].reduce((s, k) => s + (p[knee * 3 + k] - m[k]) * f[k] / fl, 0)
    assert.ok(ahead > -0.04, `knee bends the right way (${ahead.toFixed(3)})`)
  }
}
{
  // Sprinting when killed: it pitches forward and slides on.
  const run = createBrain({ seed: 14, aware: true })
  run.vz = 4; run.speed = 4
  const still = createBrain({ seed: 14, aware: true })
  const a = drop(run, flat), b = drop(still, flat)
  assert.ok(a.rag.p[P.pelvis * 3 + 2] - b.rag.p[P.pelvis * 3 + 2] > 0.6, 'momentum carries the body')
  assert.ok(a.rag.p[P.headTop * 3 + 2] > a.rag.p[P.pelvis * 3 + 2], 'falls forward, head first')
}
{
  // Against a wall at x = 0.45 (free where x <= 0.45): thrown into it, it slumps against it.
  const wall = { nx: -1, nz: 0, d: -0.45, cx: 0.45, cz: 0, reach: 3 }
  const world: RagdollWorld = { floor: () => 0, walls: [wall] }
  const b = createBrain({ seed: 15, aware: true })
  const { rag } = drop(b, world, { buckle: 0.4, vx: 1.6, hit: { x: 0, y: 1.4, z: 0, dx: 1, dy: 0, dz: 0, strength: 1.5 } })
  let maxX = -Infinity
  for (let i = 0; i < POINT_COUNT; i++) {
    const x = rag.p[i * 3] + POINTS[i][3]
    assert.ok(x <= 0.45 + 0.012, `point ${POINTS[i][0]} stays out of the wall (${x.toFixed(3)})`)
    maxX = Math.max(maxX, x)
  }
  assert.ok(maxX > 0.42, 'and rests against it')
  assert.ok(lowest(rag, world) > -0.012)
}
{
  // Stairs rising along +Z from z = 0.35: 0.18 m risers, 0.28 m treads. Falls forward onto them.
  const stairs = (x: number, y: number, z: number) => {
    void x
    const n = z < 0.35 ? 0 : Math.min(8, Math.floor((z - 0.35) / 0.28) + 1)
    let h = n * 0.18
    while (h > y + 0.5 && h > 0) h -= 0.18 // a step far above isn't a floor for this point
    return Math.max(0, h)
  }
  const world: RagdollWorld = { floor: stairs, walls: [] }
  const b = createBrain({ seed: 16, aware: true })
  b.vz = 2.5
  const { rag } = drop(b, world)
  assert.ok(!rag.awake)
  assert.ok(lowest(rag, world) > -0.02, 'nothing sinks into a step')
  let onSteps = 0
  for (let i = 0; i < POINT_COUNT; i++) if (rag.p[i * 3 + 1] > 0.18) onSteps++
  assert.ok(onSteps >= 4, `the upper body lies across the steps (${onSteps} points up on them)`)
  assert.ok(rag.strain() < 0.08)
}
{
  // A shot into a lying body nudges it awake and it settles again.
  const b = createBrain({ seed: 17, aware: true })
  const { rag } = drop(b, flat)
  const before = Array.from(rag.p)
  rag.nudge(rag.p[3], rag.p[4], rag.p[5], 0, -0.3, -1, 1)
  assert.ok(rag.awake)
  let t = 0
  while (rag.update(dt) && t < 6) t += dt
  assert.ok(!rag.awake && rag.p.some((v, i) => Math.abs(v - before[i]) > 0.004), 'the body jerked and settled again')
  // Settle() runs straight to rest.
  const c = new ZombieRagdoll({ points: posedPoints(makePose(), at(2, 2)), vx: 0, vz: 0, fx: 0, fz: 1 }, flat)
  c.settle()
  assert.ok(!c.awake && lowest(c, flat) > -0.012)
}
{
  // Bone frames from points are orthonormal, and in bind pose match the model axes.
  const pts = posedPoints(makePose(), at())
  const f = ragdollFrames(pts)
  assert.equal(f.length, RAG_FRAMES.length * 9)
  for (let i = 0; i < RAG_FRAMES.length; i++) {
    const c = (k: number) => [f[i * 9 + k * 3], f[i * 9 + k * 3 + 1], f[i * 9 + k * 3 + 2]]
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    for (let k = 0; k < 3; k++) assert.ok(near(dot(c(k), c(k)), 1, 1e-9), `${RAG_FRAMES[i]} unit`)
    assert.ok(near(dot(c(0), c(1)), 0, 1e-9) && near(dot(c(1), c(2)), 0, 1e-9) && near(dot(c(0), c(2)), 0, 1e-9))
    if (['hips', 'spine', 'chest', 'thighL', 'shinL', 'upperArmL'].includes(RAG_FRAMES[i])) {
      assert.ok(c(1)[1] > 0.99 && c(0)[0] > 0.99, `${RAG_FRAMES[i]} bind frame is the identity`)
    }
  }
}

// --- hit test --------------------------------------------------------------------------------------------
{
  assert.ok(near(rayCapsule(0, 0, -5, 0, 0, 1, -1, 0, 0, 1, 0, 0, 0.5), 4.5, 1e-9), 'straight into the side of a capsule')
  assert.equal(rayCapsule(3, 0, -5, 0, 0, 1, -1, 0, 0, 1, 0, 0, 0.5), Infinity, 'beside the end')
  assert.ok(near(rayCapsule(1.2, 0, -5, 0, 0, 1, -1, 0, 0, 1, 0, 0, 0.5), 5 - Math.sqrt(0.25 - 0.04), 1e-9), 'round end cap')
  assert.ok(rayCapsule(0, 0, 5, 0, 0, 1, -1, 0, 0, 1, 0, 0, 0.5) === Infinity, 'behind the ray')
  const b = createBrain({ seed: 6, aware: true })
  const pts = posedPoints(zombiePose(b, makePose()), at())
  // Camera 5 m in front (it faces +Z), aiming at the head, the chest and past it.
  const aim = (tx: number, ty: number, tz: number) => {
    const ox = 0, oy = 1.46, oz = 5
    const l = Math.hypot(tx - ox, ty - oy, tz - oz)
    return hitTest(pts, ox, oy, oz, (tx - ox) / l, (ty - oy) / l, (tz - oz) / l)
  }
  const head = [0, 1, 2].map(k => (pts[P.headTop * 3 + k] + pts[P.neck * 3 + k]) / 2)
  assert.equal(aim(head[0], head[1], head[2])?.part, 'head')
  assert.equal(aim(pts[P.chest * 3], pts[P.chest * 3 + 1] - 0.1, pts[P.chest * 3 + 2])?.part, 'torso')
  assert.equal(aim(pts[P.kneeL * 3], pts[P.kneeL * 3 + 1] - 0.1, pts[P.kneeL * 3 + 2])?.part, 'legL')
  assert.equal(aim(1.5, 1.4, 0), null, 'a miss')
  const hit = aim(head[0], head[1], head[2])!
  assert.ok(hit.t > 4 && hit.t < 5 && hit.z > pts[P.neck * 3 + 2], 'hit on the near surface')
  assert.equal(hitTest(pts, 0, 1.46, 5, 0, 0, -1, 2), null, 'beyond maxT (a wall in between)')
  assert.ok(rayNear(0, 1, 5, 0, 0, -1, 0, 1, 0, 0.5) && !rayNear(0, 1, 5, 0, 0, 1, 0, 1, 0, 0.5))
}

// --- director --------------------------------------------------------------------------------------------
{
  const phone = budget({ coarse: true, quality: 'medium' }), desk = budget({ coarse: false, quality: 'high' })
  assert.ok(phone.alive <= 3 && phone.corpses <= 4, 'modest counts on phones')
  assert.ok(desk.alive > phone.alive && desk.alive <= 6)
  assert.deepEqual(budget({ coarse: false, quality: 'low' }), DIRECTOR.phone)
  assert.equal(scoreSpawn({ x: 0, y: 0, z: -5, dist: 5, view: 0.95 }, 0.5), -Infinity, 'not in plain view')
  assert.equal(scoreSpawn({ x: 0, y: 0, z: -2, dist: 2, view: -1 }, 0.5), -Infinity, 'not on top of the player')
  const far = { x: 0, y: 0, z: -6, dist: 6, view: 0.98 }
  assert.equal(scoreSpawn(far, 0.5), -Infinity, 'a mid-range spawn in plain view is refused')
  assert.ok(scoreSpawn(far, 0.5, { inView: true, minDist: 4.5 }) > 0, 'except the opening one standing in the dark')
  const best = pickSpawn([
    { x: 0, y: 0, z: -9, dist: 9, view: 0.9 },
    { x: 0, y: 0, z: 6, dist: 6, view: -1 },
    { x: 3, y: 0, z: -8, dist: 8.5, view: 0.8, marker: true },
  ], () => 0.5)
  assert.ok(best?.marker, 'level spawn markers first')
  let i = 0
  const d = new Director(() => (i++ % 10) / 10)
  let spawns = 0
  for (let t = 0; t < 60; t += 0.1) if (d.tick(0.1, spawns, phone)) spawns++
  assert.equal(spawns, phone.alive, 'never more than the cap')
  assert.equal(corpseToClear([{ age: 20, inView: false, dist: 3 }], 4), -1, 'under the cap: keep')
  assert.equal(corpseToClear([
    { age: 30, inView: true, dist: 3 }, { age: 20, inView: false, dist: 3 }, { age: 25, inView: false, dist: 5 }, { age: 2, inView: false, dist: 9 },
  ], 3), 2, 'clears the oldest out of sight')
  assert.equal(corpseToClear([{ age: 30, inView: true, dist: 3 }, { age: 30, inView: true, dist: 3 }], 1), -1, 'never in view')
}

console.log('bodycam zombies: ok')
