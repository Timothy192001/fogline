import assert from 'node:assert/strict'
import { advance, makeZombie, place, strike } from './zombieBrain.ts'
import { DOWN, WEARER, collapse, createFallHands, dark, holdsVest, landing, makeWearer, maul, refuge } from './down.ts'
import { PISTOL_ROOT, VIEWMODEL_ROOT, createSinglePistolHooks } from './modules/singlePistol.ts'
import { FOOTPRINT } from './asylum.ts'

function timeToFall(hands: number, fps: number) {
  const w = makeWearer()
  for (let i = 1; i < 20 * fps; i++) if (maul(w, hands, 1 / fps)) return i / fps
  return Infinity
}

// The same mauling takes as long on a phone as on a fast screen, and a crowd is quicker.
for (const fps of [15, 30, 144]) {
  assert.ok(Math.abs(timeToFall(1, fps) - WEARER.grip - WEARER.lasts) < 1.5 / fps, `${fps} fps`)
}
assert.ok(timeToFall(3, 60) < timeToFall(2, 60) && timeToFall(2, 60) < timeToFall(1, 60))
assert.equal(timeToFall(0, 60), Infinity)

// Brushing past does nothing. Breaking away stops it, then the wearer recovers.
{
  const w = makeWearer()
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 24; j++) maul(w, 1, 1 / 60)
    maul(w, 0, 1 / 60)
  }
  assert.equal(w.hurt, 0)
  for (let i = 0; i < 120; i++) maul(w, 1, 1 / 60)
  const hurt = w.hurt
  assert.ok(hurt > 0.3 && hurt < 0.6)
  for (let i = 0; i < 120; i++) maul(w, 0, 1 / 60)
  assert.equal(w.hurt, hurt)
  for (let i = 0; i < 400; i++) maul(w, 0, 1 / 60)
  assert.equal(w.hurt, 0)
}

// A nonfatal shot interrupts an established hold before the actor's next
// update. Both hits leave the attacker close enough to grab again.
for (const dt of [1 / 144, 1 / 30, 0.075]) for (const part of ['limb', 'torso'] as const) {
  const player = { x: 0, z: 0, fx: 0, fz: -1 }, w = makeWearer()
  const z = makeZombie(11)
  place(z, 0, -0.72, 0, 'shamble')
  const attacker = { alive: true, root: { visible: true, position: z }, get mode() { return z.mode } }
  const tick = () => {
    maul(w, Number(holdsVest(player, attacker)), dt)
    advance(z, player, [], dt)
  }
  assert.ok(!holdsVest(player, attacker))
  for (let t = 0; t < 2; t += dt) tick()
  const hurt = w.hurt
  assert.ok(hurt > 0)
  assert.equal(strike(z, part, 0, -1), false)
  assert.ok(!holdsVest(player, attacker))
  tick()
  assert.equal(w.held, 0)
  for (let t = 0; t < 1 && !holdsVest(player, attacker); t += dt) {
    assert.ok(Math.hypot(z.x, z.z) < WEARER.touch)
    tick()
  }
  assert.ok(holdsVest(player, attacker))
  for (let t = dt; t < WEARER.grip; t += dt) tick()
  assert.equal(w.hurt, hurt)
  tick()
  tick()
  assert.ok(w.hurt > hurt)
}

// The attacker still gripping the vest keeps its progress when another
// recoils. Neither the crowd bonus nor the landing direction counts the latter.
{
  const player = { x: 0, z: 0 }
  const claw = { alive: true, mode: 'claw' as const, root: { visible: true, position: { x: 0.8, z: 0 } } }
  const crowd = [
    claw, { ...claw, mode: 'stagger' as const }, { ...claw, alive: false },
    { ...claw, root: { ...claw.root, visible: false } },
    { ...claw, root: { visible: true, position: { x: 0, z: WEARER.touch } } },
  ]
  const hands = crowd.filter(z => holdsVest(player, z))
  assert.deepEqual(hands, [claw])
  const w = makeWearer()
  maul(w, 2, 1)
  const before = w.hurt
  maul(w, hands.length, 0.1)
  assert.ok(Math.abs(w.hurt - before - 0.1 / WEARER.lasts) < 1e-9)
}

// Goes down once, and a paused frame does nothing.
{
  const w = makeWearer()
  assert.equal(maul(w, 1, 0), false)
  assert.equal(maul(w, 1, 60), true)
  assert.equal(maul(w, 3, 60), false)
}

for (const reduced of [false, true]) {
  // Standing at both ends, lying in between, with no jump the eye would catch.
  const start = collapse(0, reduced), end = collapse(DOWN.up, reduced)
  for (const p of [start, end]) for (const n of [p.drop, p.turn, p.empty, p.tug]) assert.ok(Math.abs(n) < 1e-9)
  const lying = collapse(DOWN.cut, reduced)
  assert.ok(Math.abs(lying.drop - 1) < 1e-9 && lying.turn === 1 && lying.empty === 1)
  let last = start
  for (let t = 0; t <= DOWN.up; t += 0.005) {
    const p = collapse(t, reduced)
    // Never through the floor: the lens rests 17 cm up and stands at 1.46 m.
    assert.ok(p.drop <= 1 + 1e-9 && p.drop > -1e-9, `drop ${p.drop} at ${t}`)
    assert.ok(Math.abs(p.drop - last.drop) < 0.03 && Math.abs(p.turn - last.turn) < 0.03, `jump at ${t}`)
    if (reduced) assert.equal(p.tug, 0)
    last = p
  }
}

// The rig actually drawn must follow the fall, even with both pistols loaded.
for (const setup of ['both', 'pistol', 'viewmodel']) {
  const node = (name: string, visible = true) => ({ name, visible, rotation: { x: 0.05 }, children: [] })
  const pistol = node(PISTOL_ROOT)
  const viewmodel = { ...node(VIEWMODEL_ROOT), children: [node('Grip')] }
  const hidden = node(PISTOL_ROOT, false), light = node('Flashlight')
  const camera = { children: [hidden, light, ...(
    setup === 'both' ? [pistol, viewmodel] : setup === 'pistol' ? [pistol] : [viewmodel]
  )] }
  const active = setup === 'pistol' ? pistol : viewmodel
  const gate = createSinglePistolHooks(camera), hands = createFallHands(camera)
  assert.ok(gate.order < hands.order)
  for (const t of [0, 0.2, DOWN.ground, DOWN.wake, DOWN.up - 0.2, DOWN.up]) {
    hands.empty = collapse(t).empty
    gate.onBeforeRender()
    hands.onBeforeRender()
    if (setup === 'both') assert.equal(pistol.visible, false)
    if (t === DOWN.ground || t === DOWN.wake) assert.equal(active.visible, false)
    else {
      assert.ok(active.visible)
      if (t === 0 || t === DOWN.up) assert.equal(active.rotation.x, 0.05)
      else assert.ok(active.rotation.x < 0.05)
    }
    assert.deepEqual(light, node('Flashlight'))
    gate.onAfterRender()
    hands.onAfterRender()
    assert.ok(pistol.visible && viewmodel.visible && !hidden.visible)
    assert.equal(active.rotation.x, 0.05)
  }

  // An interrupted draw must not accumulate pitch or leave the gun hidden.
  hands.empty = 0.5
  hands.onBeforeRender()
  const pitch = active.rotation.x
  hands.onBeforeRender()
  assert.equal(active.rotation.x, pitch)
  hands.empty = 1
  hands.onBeforeRender()
  hands.dispose()
  assert.equal(active.rotation.x, 0.05)
  assert.ok(active.visible && !hidden.visible)
}

// It hits the tiles hard, and lies still by the time the picture goes black.
assert.ok(collapse(DOWN.ground - 0.02).drop < 0.95 && collapse(DOWN.ground).drop > 0.999)

// The move happens while nothing can be seen, and the captions fit around it.
assert.ok(DOWN.cut < DOWN.drag && DOWN.drag < DOWN.move && DOWN.move < DOWN.wake && DOWN.wake < DOWN.up)
for (const reduced of [false, true]) {
  assert.ok(dark(DOWN.cut, reduced) && dark(DOWN.move, reduced) && !dark(DOWN.wake, reduced) && !dark(1, reduced))
}
assert.ok(dark(DOWN.cut - 0.3) && !dark(DOWN.cut - 0.3, true))

// Thrown away from the attacker and looking back at it, on the open floor.
{
  const from = landing({ x: 0, z: 0 }, { x: 0, z: -0.8 })
  assert.ok(from.z > 0.5 && Math.abs(from.yaw) < 1e-9) // yaw 0 looks down -Z
  for (const [x, z] of [[1.68, 0], [-1.68, 4.2], [0, -7.2], [1.68, -7.2]]) {
    for (let a = 0; a < 6.3; a += 0.7) {
      const attacker = { x: x + 0.7 * Math.cos(a), z: z + 0.7 * Math.sin(a) }
      const at = landing({ x, z }, attacker)
      assert.ok(Math.abs(at.x) <= FOOTPRINT.x && at.z <= FOOTPRINT.near && at.z >= FOOTPRINT.far)
      const dx = attacker.x - at.x, dz = attacker.z - at.z, d = Math.hypot(dx, dz)
      assert.ok((-Math.sin(at.yaw) * dx - Math.cos(at.yaw) * dz) / d > 0.999)
    }
  }
  assert.ok(Number.isFinite(landing({ x: 0, z: 0 }, { x: 0, z: 0 }).yaw))
}

// Woken at the emptier end, facing into the hall.
{
  const far = refuge([{ x: 0, z: 3 }]), near = refuge([{ x: 1, z: -6 }, { x: 0, z: -2 }])
  assert.ok(far.z < -6 && -Math.cos(far.yaw) > 0.99)
  assert.ok(near.z > 3 && -Math.cos(near.yaw) < -0.99)
  assert.ok(Number.isFinite(refuge([]).z))
}
console.log('bodycam wearer down tests passed')
