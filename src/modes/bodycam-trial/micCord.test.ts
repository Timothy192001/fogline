import assert from 'node:assert/strict'
import { MIC_CORD, coilGeometry, makeMicCord, pictureRay, type Lens } from './micCord.ts'
import { CHEST_CAMERA, barrelNdc } from './cameraMotion.ts'

const WIDE = 16 / 9, last = MIC_CORD.nodes - 1, middle = last / 2

/** A lens at x, turned left by `yaw`. */
const lens = (x = 0, yaw = 0): Lens => ({
  at: { x, y: 1.46, z: 0 }, right: { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) },
  up: { x: 0, y: 1, z: 0 }, back: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) },
})
function hung(aspect = WIDE) {
  const cord = makeMicCord()
  cord.fit(CHEST_CAMERA.fov, aspect)
  cord.step(lens(), 0, false)
  return cord
}
const across = (cord: { local: Float32Array }, i = middle) => cord.local[i * 3]
/** Every node as the picture shows it. */
const seen = (local: Float32Array, aspect = WIDE) => Array.from({ length: MIC_CORD.nodes }, (_, i) => {
  const [x, y, z] = local.subarray(i * 3), tall = Math.tan(CHEST_CAMERA.fov * Math.PI / 360)
  return barrelNdc(x / -z / tall / aspect, y / -z / tall, aspect)
})

// pictureRay undoes the lens exactly.
for (const [u, v] of [[0, 0], [-0.6, 0.9], [0.3, -1], [-0.95, 0.2]]) {
  const ray = pictureRay(u, v, CHEST_CAMERA.fov, WIDE), tall = Math.tan(CHEST_CAMERA.fov * Math.PI / 360)
  const back = barrelNdc(ray.x / tall / WIDE, ray.y / tall, WIDE)
  assert.ok(Math.abs(back.x - u) < 1e-9 && Math.abs(back.y - v) < 1e-9)
}

// Both ends stay out of the picture, and the rest keeps to the left of it.
for (const aspect of [WIDE, 4 / 3, 2.2]) {
  const points = seen(hung(aspect).local, aspect)
  assert.ok(points[0].y > 1 && points[last].y < -1, `the ends show at ${aspect}`)
  for (const p of points) assert.ok(p.x < -0.45, `in the way at ${aspect}`)
}

// It starts where it would come to rest, and stays there.
const still = hung(), before = still.local.slice()
for (let i = 0; i < 120; i++) still.step(lens(), 1 / 60, false)
still.local.forEach((n, i) => assert.ok(Math.abs(n - before[i]) < 1e-3, 'drifts at rest'))

/** Sidestep to the right for 0.2 s, then stand. The middle's offset, per frame. */
function sidestep(fps: number, reduced = false) {
  const cord = hung(), rest = across(cord), trail: number[] = []
  for (let i = 1; i <= 2.5 * fps; i++) {
    cord.step(lens(1.2 * Math.min(0.2, i / fps)), 1 / fps, reduced)
    trail.push(across(cord) - rest)
  }
  return trail
}
const trail = sidestep(60)
assert.ok(Math.min(...trail) < -0.012, 'it should trail behind the chest')
assert.ok(Math.max(...trail) > 0.004, 'then swing past')
assert.ok(Math.abs(trail.at(-1)!) < 5e-4, 'and settle')
// The same at any frame rate, and nearly still with reduced motion.
const slow = sidestep(20), fast = sidestep(120)
for (let i = 0; i < slow.length; i++) assert.ok(Math.abs(slow[i] - fast[i * 6 + 5]) < 0.003, 'depends on the frame rate')
assert.ok(Math.max(...sidestep(60, true).map(Math.abs)) < 0.4 * Math.max(...trail.map(Math.abs)))

// However hard the wearer is thrown about, it stays off the lens and out of
// the middle of the picture, and never flies apart.
const thrown = hung()
let x = 0, yaw = 0
for (let i = 0; i < 600; i++) {
  x += 0.25 * Math.sin(i * 1.7)
  yaw += 0.7 * Math.sin(i * 0.9)
  thrown.step(lens(x, yaw), i % 3 ? 1 / 60 : 0.075, false)
  assert.ok(thrown.local.every(n => Math.abs(n) < 1.5))
  seen(thrown.local).forEach((p, n) => {
    // The lens draws the top and bottom of a straight edge in toward the middle.
    if (n > 0 && n < last && Math.abs(p.y) < 1) assert.ok(p.x < MIC_CORD.inner + 0.08, `swung in to ${p.x}`)
    assert.ok(thrown.local[n * 3 + 2] < -0.09, 'touched the lens')
  })
}

// Being dragged clear, or turning the phone, is a cut: it hangs afresh.
const moved = hung()
moved.step(lens(6), 1 / 60, false)
moved.local.forEach((n, i) => assert.ok(Math.abs(n - before[i]) < 1e-2, 'whipped across the cut'))
moved.fit(CHEST_CAMERA.fov, 0.5)
moved.step(lens(6), 1 / 60, false)
assert.ok(moved.local.every(Number.isFinite))

// 16-bit indices must reach every vertex, on any quality.
for (const [turn, sides] of [[8, 4], [12, 6]]) {
  const { winding, index } = coilGeometry(turn, sides), vertices = winding.length / 3
  assert.ok(vertices < 65536)
  assert.equal(index.reduce((a, b) => Math.max(a, b)), vertices - 1)
}
