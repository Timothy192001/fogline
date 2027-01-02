import assert from 'node:assert/strict'
import {
  GLINTS, GlintBatch, findSparks, floorPlane, glintAt, lowestY, quadRange, shown, transformPoint,
  type SceneNode, type Shown, type SparkSource, type Vec3,
} from './sparkFloorGlints.ts'

let failures = 0
function check(name: string, run: () => void) {
  try { run() } catch (error) {
    failures++
    console.error(`✗ ${name}`)
    console.error(error)
  }
}
const close = (a: number, b: number, eps = 1e-6, what = '') =>
  assert.ok(Math.abs(a - b) <= eps, `${what} expected ${b}, got ${a}`)
const closeVec = (a: ArrayLike<number>, b: ArrayLike<number>, eps = 1e-6, what = '') => {
  for (let k = 0; k < b.length; k++) close(a[k], b[k], eps, `${what}[${k}]`)
}

// Column-major 4x4, the same layout as three's Matrix4.elements.
type Mat = number[]
const identity = (): Mat => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
function multiply(a: Mat, b: Mat): Mat {
  const out = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
    }
  }
  return out
}
const translate = (x: number, y: number, z: number): Mat => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
const scale = (x: number, y: number, z: number): Mat => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]
const rotateY = (a: number): Mat => {
  const c = Math.cos(a), s = Math.sin(a)
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]
}
const rotateX = (a: number): Mat => {
  const c = Math.cos(a), s = Math.sin(a)
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]
}
const compose = (...m: Mat[]) => m.reduce(multiply, identity())

/** A pool laid out exactly like the generator's sparks mesh: four vertices
 * per quad all carrying the head and heat, six indices per quad, drawn up
 * to `drawn` quads. Quads past `drawn` keep whatever they held before. */
function pool(sparks: { at: Vec3; heat: number }[], drawn = sparks.length, cap = 12): SparkSource {
  const position = new Float32Array(cap * 12)
  const heat = new Float32Array(cap * 4)
  sparks.forEach((s, q) => {
    for (let c = 0; c < 4; c++) {
      position.set(s.at, (q * 4 + c) * 3)
      heat[q * 4 + c] = s.heat
    }
  })
  return { position, heat, start: 0, count: drawn * 6, indices: cap * 6 }
}

const flat = floorPlane(identity(), 0)!
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

check('floor plane of an untransformed generator is the boards at its feet', () => {
  const plane = floorPlane(translate(0, 0, 0), 0.25)!
  closeVec(plane.point, [0, 0.25, 0])
  closeVec(plane.normal, [0, 1, 0])
  close(dot(plane.u, plane.v), 0)
  close(dot(plane.u, plane.normal), 0)
  // Right handed: u x v = normal.
  const u = plane.u, v = plane.v
  closeVec([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], plane.normal)
  assert.equal(floorPlane(scale(0, 1, 1), 0), undefined, 'degenerate matrix')
  assert.equal(floorPlane([...identity().slice(0, 15), NaN], 0), undefined, 'broken matrix')
  assert.equal(floorPlane(identity(), NaN), undefined, 'broken floor height')
})

check('falloff: brightest at contact, gone at the top of the band', () => {
  const touch = glintAt(0, 1)
  assert.ok(touch.strength > 0.9, `contact strength ${touch.strength}`)
  close(touch.radius, GLINTS.spread * GLINTS.core)
  let last = touch.strength
  for (let h = 0.002; h < GLINTS.band; h += 0.002) {
    const { strength, radius } = glintAt(h, 1)
    if (last === 0) assert.equal(strength, 0, `relit at ${h}`)
    else assert.ok(strength < last, `strength must fall with height at ${h}`)
    if (strength) assert.ok(radius > GLINTS.spread * GLINTS.core, 'the spot widens as the spark rises')
    last = strength
  }
  assert.equal(glintAt(GLINTS.band, 1).strength, 0)
  assert.equal(glintAt(GLINTS.band - 1e-4, 1).strength, 0, 'fades to nothing, not to a step')
  assert.equal(glintAt(0.3, 1).strength, 0)
  // A rounding error below the boards still touches; far below is another floor.
  close(glintAt(-0.002, 1).strength, touch.strength)
  assert.equal(glintAt(-0.05, 1).strength, 0)
  // Hotter is brighter, capped at the splash peak.
  assert.ok(glintAt(0, 0.5).strength < touch.strength)
  close(glintAt(0, 50).strength, glintAt(0, GLINTS.maxHeat).strength)
})

check('a bounce: lit on the way down, brightest at the strike, dark above the band after the skip', () => {
  // A spark off the vent at 0.36 m, a skip that rises above 4 cm, then a skid.
  const g = 9.81, restitution = 0.42, floor = 0
  let y = 0.36, vy = 0.6, x = -1.9, vx = 0.9, contacts = 0
  const dt = 1 / 240
  const trace: { t: number; y: number; strength: number; up: boolean; contact: boolean; centre?: Vec3 }[] = []
  const batch = new GlintBatch()
  for (let t = 0; t < 0.6; t += dt) {
    vy -= g * dt
    y += vy * dt
    x += vx * dt
    let contact = false
    if (y <= floor) {
      y = floor
      contact = true
      if (contacts++ === 0) { vy = -vy * restitution; vx *= 0.52 } else { vy = 0; vx = 0 }
    }
    const n = batch.gather(pool([{ at: [x, y, -1.4], heat: 1 }]), identity(), flat)
    const centre = n ? Array.from(batch.spot.subarray(0, 3)) as Vec3 : undefined
    trace.push({ t, y, strength: n ? batch.glow[0] : 0, up: vy > 0, contact, centre })
    if (contacts >= 2) break
  }
  const strike = trace.findIndex(s => s.contact)
  assert.ok(strike > 0, 'the spark reaches the boards')
  const apex = Math.max(...trace.slice(strike).map(s => s.y))
  assert.ok(apex > GLINTS.band, `test skip should clear the band, apex ${apex}`)

  // High in its fall it lights nothing.
  for (const s of trace) if (s.y >= GLINTS.band) assert.equal(s.strength, 0, `lit at ${s.y.toFixed(3)} m`)
  // Approaching: the spot brightens monotonically down to the strike.
  const falling = trace.slice(0, strike + 1).filter(s => s.strength > 0)
  assert.ok(falling.length >= 2, 'a few frames of approach are lit')
  for (let i = 1; i < falling.length; i++) assert.ok(falling[i].strength >= falling[i - 1].strength)
  // The strike is the brightest moment of the whole flight.
  const peak = Math.max(...trace.map(s => s.strength))
  close(trace[strike].strength, peak, 1e-9, 'strike')
  // Rising off the skip: dimmer every frame until it is gone.
  const rising = trace.slice(strike + 1).filter(s => s.up)
  assert.ok(rising.length > 3)
  for (let i = 1; i < rising.length; i++) assert.ok(rising[i].strength <= rising[i - 1].strength)
  assert.ok(rising.some(s => s.strength === 0), 'dark at the top of the skip')
  // Directly beneath the spark, a hair above the boards.
  for (const s of trace) {
    if (!s.centre) continue
    close(s.centre[1], floor + GLINTS.lift, 1e-6, 'spot height')
    close(s.centre[2], -1.4, 1e-6, 'spot depth')
  }
})

check('a cooling spark on the boards dims and reddens to nothing', () => {
  const batch = new GlintBatch()
  let last = Infinity, warm = Infinity
  for (const heat of [1.2, 0.8, 0.5, 0.25, 0.1]) {
    assert.equal(batch.gather(pool([{ at: [0, 0, 0], heat }]), identity(), flat), 1)
    assert.ok(batch.glow[0] < last)
    assert.ok(batch.glow[1] <= warm)
    last = batch.glow[0]
    warm = batch.glow[1]
  }
  assert.equal(batch.gather(pool([{ at: [0, 0, 0], heat: 0.001 }]), identity(), flat), 0, 'too dull to matter')
})

check('zero heat lights nothing, and does not hide hot sparks after it', () => {
  const batch = new GlintBatch()
  assert.equal(batch.gather(pool([{ at: [0, 0, 0], heat: 0 }]), identity(), flat), 0)
  assert.equal(batch.gather(pool([{ at: [0, 0.005, 0], heat: -1 }]), identity(), flat), 0)
  assert.equal(batch.gather(pool([{ at: [0, 0.005, 0], heat: NaN }]), identity(), flat), 0)
  const mixed = pool([
    { at: [0, 0, 0], heat: 0 },
    { at: [0.1, 0.01, 0], heat: 0 },
    { at: [0.2, 0.003, 0.05], heat: 0.9 },
  ])
  assert.equal(batch.gather(mixed, identity(), flat), 1)
  closeVec(batch.spot.subarray(0, 3), [0.2, GLINTS.lift, 0.05], 1e-6)
  assert.equal(batch.sphere[3] > 0, true)
  batch.gather(pool([{ at: [0, 0, 0], heat: 0 }]), identity(), flat)
  assert.deepEqual([...batch.sphere], [0, 0, 0, 0], 'empty batch has an empty bound')
})

check('only the live draw range is read, never stale quads past it', () => {
  const sparks = [0, 1, 2, 3, 4, 5].map(i => ({ at: [i * 0.1, 0.004, 0] as Vec3, heat: 1 }))
  const batch = new GlintBatch()
  // Six quads hold hot data from an earlier burst, two are live now.
  const short = pool(sparks, 2)
  assert.equal(batch.gather(short, identity(), flat), 2)
  close(batch.spot[0], 0)
  close(batch.spot[4], 0.1)
  // A partial trailing quad is not a whole spark.
  assert.equal(batch.gather({ ...short, count: 2 * 6 + 3 }, identity(), flat), 2)
  // A range that starts later skips the quads before it.
  assert.equal(batch.gather({ ...short, start: 6, count: 12 }, identity(), flat), 2)
  close(batch.spot[0], 0.1)
  close(batch.spot[4], 0.2)
  // Idle and three's default open range.
  assert.equal(batch.gather({ ...short, count: 0 }, identity(), flat), 0)
  assert.equal(batch.gather({ ...pool(sparks, 6), count: Infinity }, identity(), flat), 6)
  // The range is clamped to the index and attribute buffers.
  assert.deepEqual(quadRange({ ...short, count: 1000 }), { first: 0, end: 12 })
  assert.deepEqual(quadRange({ ...short, count: 1000, indices: 18 }), { first: 0, end: 3 })
  assert.deepEqual(quadRange({ ...short, heat: new Float32Array(9) }), { first: 0, end: 2 })
  assert.deepEqual(quadRange({ ...short, start: 7, count: 12 }), { first: 2, end: 3 })
  assert.deepEqual(quadRange({ ...short, count: NaN }), { first: 0, end: 0 })
})

check('the batch never grows past its capacity', () => {
  const sparks = [0, 1, 2, 3, 4].map(i => ({ at: [i * 0.1, 0, 0] as Vec3, heat: 1 }))
  const batch = new GlintBatch(3)
  assert.equal(batch.gather(pool(sparks), identity(), flat), 3)
  assert.equal(batch.spot.length, 12)
})

check('positions go through the generator transform and height is in world metres', () => {
  const floorY = 0.02
  const move = compose(translate(5, 1.2, -3), rotateY(0.7))
  const plane = floorPlane(move, floorY)!
  closeVec(plane.normal, [0, 1, 0])
  closeVec(plane.point, [5, 1.2 + floorY, -3])
  const batch = new GlintBatch()
  const at: Vec3 = [0.3, floorY + 0.01, -0.2]
  assert.equal(batch.gather(pool([{ at, heat: 1 }]), move, plane), 1)
  const beneath = transformPoint(move, at[0], floorY, at[2])
  closeVec(batch.spot.subarray(0, 3), [beneath[0], beneath[1] + GLINTS.lift, beneath[2]], 1e-5)
  close(batch.glow[0], glintAt(0.01, 1).strength, 1e-6)

  // Twice the size: 1.5 cm in its own units is 3 cm on the world's boards.
  const big = compose(translate(-2, 0, 1), rotateY(-1.1), scale(2, 2, 2))
  const bigPlane = floorPlane(big, floorY)!
  assert.equal(batch.gather(pool([{ at: [0.1, floorY + 0.015, 0], heat: 1 }]), big, bigPlane), 1)
  close(batch.glow[0], glintAt(0.03, 1).strength, 1e-6)
  assert.equal(batch.gather(pool([{ at: [0.1, floorY + 0.025, 0], heat: 1 }]), big, bigPlane), 0, '5 cm is too high')
  // Squashed flat: the floor stays level, the height shrinks with it.
  const squat = scale(1, 0.5, 1)
  assert.equal(batch.gather(pool([{ at: [0, 0.07, 0], heat: 1 }]), squat, floorPlane(squat, 0)!), 1)

  // On a tilted deck the spot drops along the deck's normal, not world down.
  const tilt = compose(translate(0, 2, 0), rotateX(0.4))
  const tilted = floorPlane(tilt, 0)!
  closeVec(tilted.normal, [0, Math.cos(0.4), Math.sin(0.4)], 1e-6)
  assert.equal(batch.gather(pool([{ at: [0.05, 0.012, 0.1], heat: 1 }]), tilt, tilted), 1)
  const foot = transformPoint(tilt, 0.05, 0, 0.1)
  const lift = tilted.normal.map(c => c * GLINTS.lift)
  closeVec(batch.spot.subarray(0, 3), [foot[0] + lift[0], foot[1] + lift[1], foot[2] + lift[2]], 1e-5)
  // The bound covers the spot.
  assert.ok(batch.sphere[3] >= batch.spot[3] - 1e-6)
})

check('mirrored matrices keep the floor normal pointing up', () => {
  const mirror = scale(-1, 1, 1)
  const plane = floorPlane(mirror, 0)!
  closeVec(plane.normal, [0, 1, 0])
  const u = plane.u, v = plane.v
  closeVec([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], plane.normal)
})

check('the source is found through the hall and the generator, and only when shown', () => {
  const node = (name: string, children: SceneNode[] = []): SceneNode => ({ name, children })
  const sparks = node('Generator sparks')
  const generator = node('Ward generator', [node('Generator pilot'), sparks])
  const hall = node('Asylum corridor', [node('Asylum iron'), generator])
  const found = findSparks([node('Camera'), hall])!
  assert.equal(found.sparks, sparks)
  assert.equal(found.generator, generator)
  assert.equal(findSparks([node('Camera')]), undefined, 'no hall')
  assert.equal(findSparks([node('Asylum corridor', [node('Asylum iron')])]), undefined, 'no generator')
  assert.equal(findSparks([node('Asylum corridor', [node('Ward generator')])]), undefined, 'no sparks')

  const scene: Shown = { visible: true, parent: null }
  const machine: Shown = { visible: true, parent: { visible: true, parent: scene } }
  const leaf: Shown = { visible: true, parent: machine }
  assert.equal(shown(leaf), true)
  machine.visible = false
  assert.equal(shown(leaf), false, 'hidden with its generator')
  machine.visible = true
  leaf.visible = false
  assert.equal(shown(leaf), false, 'hidden between bursts')
})

check('the casing stands on its lowest baked vertex', () => {
  assert.equal(lowestY([0, 0.4, 0, 1, 0.016, 2, -1, 0, 0.5]), 0)
  assert.equal(lowestY([0, 0.4, 0, 1, -0.2, 2]), -0.2)
  assert.equal(lowestY([]), undefined)
  assert.equal(lowestY([0, NaN, 0]), undefined)
})

if (failures) throw new Error(`${failures} sparkFloorGlints check(s) failed`)
console.log('sparkFloorGlints: ok')
