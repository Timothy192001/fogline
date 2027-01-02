import assert from 'node:assert/strict'
import {
  BLOCKERS, FADE, NARROWEST, SAMPLES, acrossSight, easeOpen, haloResponse, rigVolumes, segmentGap, shadeOpen,
  sightClearance, type Vec3, type Volume,
} from './actorHaloOcclusion.ts'

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`)

// Segment distance: crossing, parallel, degenerate and limited segments.
near(segmentGap([0, 0, 0], [0, 0, -4], [-1, 0.3, -2], [1, 0.3, -2]).distance, 0.3)
near(segmentGap([0, 0, 0], [0, 0, -4], [-1, 0.3, -2], [1, 0.3, -2]).s, 0.5)
near(segmentGap([0, 0, 0], [0, 0, -4], [0.2, 0, -1], [0.2, 0, -3]).distance, 0.2)
near(segmentGap([0, 0, 0], [0, 0, 0], [1, 0, 0], [1, 2, 0]).distance, 1)
near(segmentGap([0, 0, 0], [0, 0, -4], [0.5, 0, -1], [0.5, 0, -1]).distance, 0.5)
// Past the limit the far end of the sight line no longer counts.
near(segmentGap([0, 0, 0], [0, 0, -4], [-1, 0, -3.5], [1, 0, -3.5], 0.75).distance, 0.5)

// A crossing framed like the reference hall: the camera at chest height,
// a desk lamp's shade 5 m ahead and slightly left, the partner walking
// across between them about 2 m in front of the camera.
const eye: Vec3 = [0, 1.45, 0]
const lamp: Vec3 = [-0.6, 1.6, -5]
const width = 0.472
const up: Vec3 = [0, 1, 0]
const across = acrossSight(eye, lamp)
near(Math.hypot(...across), 1)
near(across[0] * (lamp[0] - eye[0]) + across[2] * (lamp[2] - eye[2]), 0)

/** Upright rig with its spine at (x, z). Bone heights of a 1.8 m figure. */
function rig(x: number, z: number): (name: string) => Vec3 | undefined {
  const bones: Record<string, Vec3> = {
    pelvis: [x, 1.0, z], spine_03: [x, 1.35, z], neck_01: [x, 1.55, z], Head: [x, 1.68, z],
    upperarm_l: [x - 0.19, 1.45, z], upperarm_r: [x + 0.19, 1.45, z],
  }
  return name => bones[name]
}
const at = (x: number, z: number) => rigVolumes(rig(x, z))
const open = (volumes: Volume[]) => shadeOpen(eye, lamp, across, up, width, volumes)

// Where the sight line to the shade passes the plane z = -2.
const crossX = eye[0] + (lamp[0] - eye[0]) * (2 / 5)

// Clear hall: the halo is exactly as the lamp module left it.
assert.equal(open([]), 1)
assert.equal(open(at(crossX + 2, -2)), 1)
assert.deepEqual(haloResponse(1), { opacity: 1, scale: 1 })

// Full: the torso squarely in front hides every sample ray.
assert.equal(open(at(crossX, -2)), 0)
assert.deepEqual(haloResponse(0), { opacity: 0, scale: NARROWEST })

// Partial: as the shoulder slides across the cloth, the visible fraction
// falls step by step and the halo narrows and dims with it.
let previous = 1
const sweep: number[] = []
for (let i = 0; i <= 40; i++) {
  const x = crossX + 0.8 - i * 0.02
  const value = open(at(x, -2))
  assert.ok(value <= previous + 1e-12, `cover grows monotonically at ${x}`)
  previous = value
  sweep.push(value)
}
assert.equal(sweep[0], 1)
assert.equal(sweep[sweep.length - 1], 0)
const partial = sweep.filter(v => v > 0 && v < 1)
assert.ok(partial.length >= 6, `a gradual fade, not a switch: ${partial.length} partial steps`)
const half = sweep.find(v => v > 0.35 && v < 0.65)!
assert.ok(half !== undefined)
const mid = haloResponse(half)
assert.ok(mid.opacity > 0 && mid.opacity < half)
assert.ok(mid.scale > NARROWEST && mid.scale < 1)
// Response is monotonic: more cover never brightens or widens the halo.
for (let i = 1; i <= 20; i++) {
  const a = haloResponse((i - 1) / 20), b = haloResponse(i / 20)
  assert.ok(b.opacity >= a.opacity && b.scale >= a.scale)
}

// Shoulder first: with the spine just right of the shade, the near shoulder
// yoke covers cloth that the head and torso alone would leave showing.
const shoulderFirst = at(crossX + 0.2, -2)
const yoke = shoulderFirst.filter(v => v.radius === BLOCKERS[3][2])
assert.equal(yoke.length, 1)
assert.ok(open(yoke) < 1, 'the shoulder takes some of the cloth')
const core = open(shoulderFirst.filter(v => !yoke.includes(v)))
assert.ok(open(shoulderFirst) < core, `the yoke adds cover: ${open(shoulderFirst)} < ${core}`)
assert.ok(open(shoulderFirst) > 0, 'cloth still shows beside the shoulder')

// Overlap: two figures each hiding one side add up to full cover, and a
// second figure behind the first changes nothing.
const left = at(crossX - 0.2, -2), right = at(crossX + 0.2, -1.6)
const leftOpen = open(left), rightOpen = open(right)
assert.ok(leftOpen > 0 && leftOpen < 1 && rightOpen > 0 && rightOpen < 1)
const both = open([...left, ...right])
assert.ok(both <= Math.min(leftOpen, rightOpen))
assert.equal(open([...at(crossX, -2), ...at(crossX, -2.5)]), 0)
near(open([...at(crossX, -2), ...at(crossX, -1.2)]), 0)
// Clearance takes the strongest blocker, never darker than full cover.
const doubled = [...left, ...left]
near(open(doubled), leftOpen)

// Behind the lamp: a figure crossing a metre past the shade, even squarely
// on the sight line, is lit by it and never hides it.
const beyond = (lamp[2] - 1) / lamp[2]
const behindX = eye[0] + (lamp[0] - eye[0]) * beyond
assert.equal(open(at(behindX, lamp[2] - 1)), 1)
// Touching the far rim of the shade still does not count.
assert.equal(open(at(lamp[0], lamp[2] - 0.32)), 1)
// Behind the camera does not count either.
assert.equal(open(at(eye[0], 0.6)), 1)

// One ray grazing the silhouette edge is partly clear, so there is no hard step.
const capsule: Volume = { a: [0, 0, -2], b: [0, 3, -2], radius: 0.1 }
assert.equal(sightClearance([0.3, 1, 0], [0.3, 1, -4], [capsule]), 1)
assert.equal(sightClearance([0.05, 1, 0], [0.05, 1, -4], [capsule]), 0)
const graze = sightClearance([0.1, 1, 0], [0.1, 1, -4], [capsule])
assert.ok(graze > 0 && graze < 1)
// The inset stops the sight line before a blocker sitting at the shade.
assert.equal(sightClearance([0, 1, 0], [0, 1, -2.2], [capsule], 0.4), 1)
assert.equal(sightClearance([0, 1, 0], [0, 1, -2.2], [capsule], 0.1), 0)
assert.equal(sightClearance([0, 1, 0], [0, 1, -0.1], [capsule], 0.2), 1)

// Missing bones: a rig without a skeleton contributes nothing; a missing head
// keeps the torso.
assert.deepEqual(rigVolumes(() => undefined), [])
const headless = rigVolumes(name => name === 'Head' ? undefined : rig(0, 0)(name))
assert.equal(headless.length, BLOCKERS.length - 1)
// The head volume reaches above the head bone to the crown.
const head = at(0, 0).find(v => v.radius === BLOCKERS[0][2])!
assert.ok(head.b[1] > 1.68 + 0.05)
assert.equal(open([]), 1)
assert.equal(shadeOpen(eye, lamp, across, up, 0, at(crossX, -2)), 1)

// Seven sample rays across the cloth, symmetric about the centre.
assert.equal(SAMPLES.length, 7)
near(SAMPLES.reduce((sum, [x]) => sum + x, 0), 0)
assert.ok(SAMPLES.every(([x, y]) => Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5))

// The fade follows the figure quickly, then settles exactly so a cleared
// lamp is back at its flicker level, not a hair below it.
let shown = 1
shown = easeOpen(shown, 0, 1 / 60)
assert.ok(shown < 1 && shown > 0)
for (let i = 0; i < 30; i++) shown = easeOpen(shown, 0, 1 / 60)
assert.equal(shown, 0)
for (let i = 0; i < 30; i++) shown = easeOpen(shown, 1, 1 / 60)
assert.equal(shown, 1)
assert.equal(easeOpen(0.5, 1, 0), 0.5)
assert.equal(easeOpen(0.5, 1, Number.NaN), 0.5)
assert.ok(easeOpen(0, 1, FADE) > 0.6)
