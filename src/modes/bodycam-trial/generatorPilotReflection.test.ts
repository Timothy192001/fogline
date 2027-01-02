import assert from 'node:assert/strict'
import {
  PILOT_REFLECTION, crescentAim, crescentGlsl, crescentMesh, crescentWeight, followPilot, lensColour, lensFrame,
  luminance, pilotDrive, reflectionTint, rimRadius, type PilotReading, type Vec3,
} from './generatorPilotReflection.ts'
import { BODYCAM_POSTFX } from './postfx.ts'
import { buildWardGenerator } from './wardGenerator.ts'

const near = (a: number, b: number, eps = 1e-6, label = '') => assert.ok(Math.abs(a - b) <= eps, `${label} ${a} vs ${b}`)
const sub = (a: ArrayLike<number>, b: ArrayLike<number>): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: ArrayLike<number>) => Math.hypot(a[0], a[1], a[2])
// Shop millimetres on the control panel to the baked hall metres (see wardGenerator.ts finish()).
const shop = (x: number, y: number, z: number): Vec3 => [-1.94 + z / 1000, y / 1000, -1.41 - x / 1000]

const { body, lens } = buildWardGenerator()

// ---------------------------------------------------------------------------
// Anchoring: the frame comes from the lens batch the generator actually builds.
const measured = lensFrame(lens.position, lens.normal)
if (!measured) throw new Error('the real lens yields a frame')
const frame = measured
{
  // The lens foot sits on the steel bezel disc at shop z = 199 mm.
  const foot = shop(-92, 328, 199)
  for (let i = 0; i < 3; i++) near(frame.centre[i], foot[i], 2e-5, 'centre')
  near(frame.axis[0], 1, 1e-6, 'axis faces the aisle')
  near(frame.radius, 0.011, 2e-5, 'lens radius')
  near(frame.depth, 0.005, 2e-5, 'lens depth')
  near(len(frame.u), 1)
  near(len(frame.v), 1)
  near(dot(frame.u, frame.axis), 0)
  near(dot(frame.v, frame.axis), 0)
  near(dot(frame.u, frame.v), 0)
}

// The rim is found in the body batch: the 16 mm steel bezel, kept inside its flats.
const outer = rimRadius(frame, body.position)
near(outer, 0.016 * PILOT_REFLECTION.inset, 2e-5, 'bezel radius')
near(rimRadius(frame), 0.011 * PILOT_REFLECTION.fallbackRim, 1e-9, 'fallback rim')
assert.ok(rimRadius(frame, [frame.centre[0], frame.centre[1] + 0.5, frame.centre[2]]) < 0.011 * PILOT_REFLECTION.maxRim + 1e-9)

// A narrow annulus on the bezel face, facing out of the panel, nothing beyond it.
const ring = crescentMesh(frame, outer)
{
  const { position, index, ring: attrs } = ring
  assert.equal(position.length, attrs.length)
  assert.equal(index.length % 3, 0)
  assert.ok(index.every(i => Number.isInteger(i) && i >= 0 && 3 * i < position.length))
  for (let i = 0; i < position.length; i += 3) {
    const d = sub([position[i], position[i + 1], position[i + 2]], frame.centre)
    const along = dot(d, frame.axis)
    near(along, PILOT_REFLECTION.lift, 1e-9, 'on the bezel plane')
    const across = Math.sqrt(Math.max(0, len(d) ** 2 - along ** 2))
    assert.ok(across >= frame.radius - 1e-7 && across <= outer + 1e-7, 'within the rim')
    const t = attrs[i + 2]
    near(across, frame.radius + (outer - frame.radius) * t, 1e-7, 'radial fraction')
  }
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map(k => position.slice(3 * k, 3 * k + 3))
    const e1 = sub(b, a), e2 = sub(c, a)
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    assert.ok(dot(n, frame.axis) > 0, 'faces the aisle')
  }
}

// Neutral neighbours: the receptacles, the rotary switch and the breaker are
// all far outside the ring, so none of their pixels can pick up green.
for (const [x, y, z] of [[66, 310, 205], [174, 310, 205], [-22, 315, 202], [-182, 321, 205]] as const) {
  const socket = shop(x, y, z)
  for (let i = 0; i < ring.position.length; i += 3) {
    assert.ok(len(sub(ring.position.slice(i, i + 3), socket)) > 0.05, 'reflection stays off neighbouring sockets')
  }
}

// Engine vibration: a shaken lens batch yields the same frame, moved by the shake.
{
  const shake: Vec3 = [0.0018, -0.0011, 0.0016]
  const moved = lens.position.map((v, i) => v + shake[i % 3])
  const shaken = lensFrame(moved, lens.normal)!
  for (let i = 0; i < 3; i++) near(shaken.centre[i], frame.centre[i] + shake[i], 1e-9, 'shaken centre')
  const shakenRing = crescentMesh(shaken, outer)
  shakenRing.position.forEach((v, i) => near(v, ring.position[i] + shake[i % 3], 1e-9, 'shaken ring'))
  // Aim is taken in lens coordinates, so a camera shaken with the lens sees no change.
  const eye: Vec3 = [-1.1, 1.4, -1.2]
  const still = crescentAim(frame, eye), carried = crescentAim(shaken, [eye[0] + shake[0], eye[1] + shake[1], eye[2] + shake[2]])
  for (const key of ['x', 'y', 'oblique', 'facing'] as const) near(still[key], carried[key], 1e-9, key)
}

// ---------------------------------------------------------------------------
// Shape: a crescent on the side of the rim facing the eye.
{
  // The c_017 view: standing in the aisle a little over half a metre away,
  // chest height, looking down onto the generator's control panel.
  const eye: Vec3 = [frame.centre[0] + 0.55, 1.36, frame.centre[2] + 0.12]
  const aim = crescentAim(frame, eye)
  assert.ok(aim.facing === 1 && aim.oblique > 0.8)
  // In (u, v), the lobe points up towards the camera.
  const up = [frame.u[1], frame.v[1]]
  assert.ok(aim.x * up[0] + aim.y * up[1] > 0.9, 'crest on the upper side of the bezel')
  const at = (deg: number, t: number) => {
    const a = Math.atan2(aim.y, aim.x) + deg * Math.PI / 180
    return crescentWeight(Math.cos(a), Math.sin(a), t, aim)
  }
  // Brightest against the lens on the facing side, fading out round the horns.
  assert.ok(at(0, 0) > 0.9)
  assert.ok(at(0, 0) > at(45, 0) && at(45, 0) > at(80, 0))
  near(at(120, 0), PILOT_REFLECTION.diffuse, 1e-9, 'back of the rim keeps only the faint spill')
  near(at(180, 0.5), PILOT_REFLECTION.diffuse * 0.25, 1e-9)
  // Thick in the middle, thin at the horns, and nothing at the outer edge.
  assert.ok(at(0, 0.5) > 0.2)
  near(at(75, 0.5), PILOT_REFLECTION.diffuse * 0.25, 1e-9, 'horns are narrow')
  for (const deg of [0, 30, 60, 90, 180]) near(at(deg, 1), 0, 1e-12, 'fades to zero at the rim edge')
  // Face-on there's no grazing lobe, only the even faint ring.
  const faceOn = crescentAim(frame, [frame.centre[0] + 0.5, frame.centre[1], frame.centre[2]])
  near(faceOn.oblique, 0, 1e-9)
  assert.ok(crescentWeight(1, 0, 0, faceOn) <= PILOT_REFLECTION.diffuse + 1e-12)
  // From behind the panel the bezel shows nothing.
  const behind = crescentAim(frame, [frame.centre[0] - 0.5, 1.2, frame.centre[2]])
  assert.equal(behind.facing, 0)
  for (const deg of [0, 90, 180]) assert.equal(crescentWeight(Math.cos(deg), Math.sin(deg), 0, behind), 0)
  // Degenerate eye on the bezel itself.
  assert.equal(crescentAim(frame, frame.centre).facing, 0)
}

// The shader is generated from the same constants.
for (const key of ['sharp', 'horn', 'diffuse', 'graze'] as const) {
  assert.ok(crescentGlsl.includes(PILOT_REFLECTION[key].toFixed(4)), key + ' in the shader')
}

// ---------------------------------------------------------------------------
// Power: the edge is lit by whatever the pilot shows, and by nothing else.
const glass = lensColour(lens.color)
assert.deepEqual(glass, { r: 0.014, g: 0.66, b: 0.06 }, 'brightest baked glass colour')
const white = { r: 1, g: 1, b: 1 }
const full: PilotReading = { color: white, shown: true }
const crest = reflectionTint(glass, full)
{
  // Neither power module installed: the pilot keeps its white multiplier, full brightness.
  near(pilotDrive(full), 1)
  near(crest.g, 0.66 * PILOT_REFLECTION.reflectance, 1e-12)
  assert.ok(crest.g > 4 * crest.b && crest.g > 10 * crest.r, 'green edge')
  // A weaker edge than the pin, and below where the bloom starts to pick up.
  const { threshold, knee } = BODYCAM_POSTFX.bloom
  assert.ok(Math.max(crest.r, crest.g, crest.b) < threshold - knee)
  assert.ok(luminance(crest) < 0.3 * luminance(glass))
}

// Dim: the level flow scales the white multiplier down (0.06 on a stopped engine).
for (const level of [0.06, 0.25, 0.5, 0.8]) {
  const dim = reflectionTint(glass, { color: { r: level, g: level, b: level }, shown: true })
  near(dim.g, crest.g * level, 1e-12, 'linear in the pilot')
  near(pilotDrive({ color: { r: level, g: level, b: level } }), level, 1e-12)
}
// A tinted feed carries its hue over, and a surge never exceeds full power.
{
  const amber = reflectionTint(glass, { color: { r: 1, g: 0.5, b: 0 }, shown: true })
  near(amber.g, crest.g * 0.5, 1e-12)
  assert.equal(amber.b, 0)
  assert.deepEqual(reflectionTint(glass, { color: { r: 3, g: 3, b: 3 }, shown: true }), crest)
  near(pilotDrive({ color: { r: 3, g: 3, b: 3 } }), 1)
}

// Interrupted: dead, hidden, faded or unreadable pilots all leave the bezel black.
const black = { r: 0, g: 0, b: 0 }
for (const reading of [
  { color: black, shown: true },
  { color: white, shown: false },
  { color: white, transparent: true, opacity: 0, shown: true },
  { color: { r: NaN, g: NaN, b: NaN }, shown: true },
  { color: { r: -1, g: -1, b: -1 }, shown: true },
  undefined,
] as (PilotReading | undefined)[]) {
  assert.deepEqual(reflectionTint(glass, reading), black)
  assert.equal(pilotDrive(reading), 0)
}
// Opacity only counts on a transparent pilot, as in three.
assert.deepEqual(reflectionTint(glass, { color: white, opacity: 0, shown: true }), crest)
near(reflectionTint(glass, { color: white, transparent: true, opacity: 0.5, shown: true }).g, crest.g / 2, 1e-12)

// Same frame: each draw is computed from that draw's reading alone, with no
// smoothing, so a flickering feed and a cut take the edge out at once.
{
  const feed = [1, 1, 0.3, 0, 0, 1, 0.06, 0, 1]
  const shown = [true, true, true, true, false, false, true, true, true]
  const edge = feed.map((level, i) => reflectionTint(glass, { color: { r: level, g: level, b: level }, shown: shown[i] }).g)
  edge.forEach((g, i) => {
    const lit = shown[i] && feed[i] > 0
    assert.equal(g > 0, lit, `frame ${i}`)
    if (lit) near(g, crest.g * feed[i], 1e-12)
  })
}

// ---------------------------------------------------------------------------
// Missing or unusable lenses decline cleanly.
assert.equal(lensFrame([], []), undefined)
assert.equal(lensFrame([0, 0, 0, 1, 0, 0], [0, 0, 1]), undefined, 'mismatched normals')
assert.equal(lensFrame([0, 0, 0, 1, 0], [0, 0, 1, 0, 0]), undefined, 'ragged positions')
assert.equal(lensFrame([0, 0, 0, NaN, 0, 0, 0, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1]), undefined, 'not finite')
assert.equal(lensFrame([0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1]), undefined, 'collapsed')
{
  // A closed box has no face to call the front.
  const p: number[] = [], n: number[] = []
  for (const axis of [0, 1, 2]) {
    for (const s of [-1, 1]) {
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const v = [0, 0, 0], w = [0, 0, 0]
        v[axis] = s * 0.01
        v[(axis + 1) % 3] = a * 0.01
        v[(axis + 2) % 3] = b * 0.01
        w[axis] = s
        p.push(...v)
        n.push(...w)
      }
    }
  }
  assert.equal(lensFrame(p, n), undefined)
}
assert.deepEqual(lensColour(undefined), black)
assert.deepEqual(lensColour([0.1, 0.2]), black)

// ---------------------------------------------------------------------------
// Generator replacement: follow identity, release before remounting, decline once.
{
  type Pilot = { name: string }
  type Geometry = { id: number }
  const live = new Set<string>()
  let mounts = 0, releases = 0, declines = 0
  const follow = followPilot<Pilot, Geometry, string>((pilot, geometry) => {
    mounts++
    if (geometry.id < 0) {
      declines++
      return undefined
    }
    const tag = pilot.name + geometry.id
    assert.ok(!live.size, 'previous reflection released first')
    live.add(tag)
    return tag
  }, tag => {
    releases++
    live.delete(tag)
  })
  const a = { name: 'Generator pilot' }, b = { name: 'Generator pilot' }
  const ga = { id: 1 }, gb = { id: 2 }, gc = { id: 3 }, broken = { id: -1 }
  assert.equal(follow.sync(a, ga), 'Generator pilot1')
  follow.sync(a, ga)
  follow.sync(a, ga)
  assert.equal(mounts, 1)
  // The ward rebuilt: a new generator with a pilot of the same name.
  assert.equal(follow.sync(b, gb), 'Generator pilot2')
  assert.deepEqual([mounts, releases, [...live]], [2, 1, ['Generator pilot2']])
  // The lens batch swapped on the same pilot.
  follow.sync(b, gc)
  assert.deepEqual([mounts, releases, [...live]], [3, 2, ['Generator pilot3']])
  // An unusable lens is measured once, not every frame, and leaves nothing behind.
  assert.equal(follow.sync(b, broken), undefined)
  follow.sync(b, broken)
  follow.sync(b, broken)
  assert.deepEqual([mounts, declines, releases, live.size], [4, 1, 3, 0])
  // Fixed again, then the generator goes away entirely.
  follow.sync(b, gc)
  assert.equal(follow.current, 'Generator pilot3')
  assert.equal(follow.sync(undefined, undefined), undefined)
  assert.deepEqual([mounts, releases, live.size], [5, 4, 0])
  follow.sync(a, undefined)
  // The old one comes back; repeated disposal is harmless.
  follow.sync(a, ga)
  follow.dispose()
  follow.dispose()
  assert.deepEqual([mounts, releases, live.size, follow.current], [6, 5, 0, undefined])
}

console.log(`generator pilot reflection: ok, rim ${(outer * 1000).toFixed(1)} mm, crest green ${crest.g.toFixed(3)}, ${ring.index.length / 3} triangles`)
