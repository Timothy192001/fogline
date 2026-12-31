import assert from 'node:assert/strict'
import { bounceFrom, type Vec } from './bounce.ts'
import {
  LampLoan, ReturnFilter, STATUE_RETURN, VOLUMES, blendLamp, blendWeight, castStone, ease, enter, fitted,
  irradiance, readLamp, traceStatue, turnToward, type LampPose, type StatueFrame,
} from './statueLightReturn.ts'

const near = (a: number, b: number, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`)
const unit = (v: readonly number[]) => {
  const d = Math.hypot(...v)
  return [v[0] / d, v[1] / d, v[2] / d] as Vec
}

// The corridor bay from stoneFigurePlacement.ts, as modules/stoneFigure.ts
// places it: rotation.y = -PI/2, so local x runs to world +z along the wall
// and local z (out of the wall) faces world -x, into the hall.
const BAY = { x: 1.945, z: -4.55 }
const matrix = (x: number, z: number) => [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, x, 0, z, 1]
const corridor: StatueFrame = { matrix: matrix(BAY.x, BAY.z), layout: 'corridor' }
const gallery: StatueFrame = { matrix: matrix(2.737, -8.34), layout: 'gallery' }
const world = (x: number, y: number, z: number, at = BAY): Vec => [at.x - z, y, at.z + x]
const toward = (from: Vec, to: Vec) => unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]])

// Where the return should and should not land, with the surface facing.
const OUT: Vec = [-1, 0, 0]
const SPOTS = {
  folds: [world(0, 0.62, 0.17), OUT], base: [world(0, 0.2, 0.2), OUT], baseTop: [world(0, 0.3, 0.12), [0, 1, 0]],
  head: [world(-0.05, 2.4, 0.15), OUT], chin: [world(-0.05, 2.25, 0.15), unit([-1, -1, 0])],
  // The bay corners where the carving meets the wall, and the broken plinth corners.
  wallLeft: [world(-0.75, 1, -0.3), OUT], wallRight: [world(0.95, 1, -0.3), OUT],
  plinthLeft: [world(-0.44, 0.15, 0.19), OUT], plinthRight: [world(0.44, 0.15, 0.19), OUT],
} satisfies Record<string, [Vec, Vec]>
const light = (pose: LampPose) => Object.fromEntries(Object.entries(SPOTS)
  .map(([name, [point, normal]]) => [name, irradiance(pose, point, normal)])) as Record<keyof typeof SPOTS, number>
const dark = (lit: Record<keyof typeof SPOTS, number>) => {
  for (const name of ['head', 'chin', 'wallLeft', 'wallRight', 'plinthLeft', 'plinthRight'] as const) {
    // A fortieth of the folds, or nothing visible while the return is itself faint.
    assert.ok(lit[name] <= Math.max(0.025 * lit.folds, 0.004), `${name} stays dark: ${lit[name]} against ${lit.folds}`)
  }
}

// ---------------------------------------------------------------------------
// The volumes themselves, in carving space.

// Square on to the robe front at knee height: the lower robe, facing out.
const knee = castStone(VOLUMES, [0, 0.62, 3], [0, 0, -1])!
assert.equal(knee.part, 'lower')
assert.ok(knee.t > 3 - 0.19 && knee.t < 3 - 0.13, `robe front at ${3 - knee.t}`)
assert.ok(knee.normal[2] > 0.95)
// Down onto the plinth top beside the robe: through the cap.
const top = castStone(VOLUMES, [0.37, 1, 0], [0, -1, 0])!
assert.equal(top.part, 'plinth')
near(top.t, 1 - 0.3)
assert.deepEqual(top.normal, [0, 1, 0])
// The broken plinth corners, the head and the raised hand are not in them.
assert.equal(castStone(VOLUMES, [0.45, 0.15, 3], [0, 0, -1]), null)
assert.equal(castStone(VOLUMES, [-0.05, 2.4, 3], [0, 0, -1]), null)
assert.equal(castStone(VOLUMES, [0.5, 2.2, 3], [0, 0, -1]), null)
// From inside the stone there is no lit surface, and nothing is behind the lens.
assert.equal(enter(VOLUMES[2], [0, 0.6, 0], [0, 0, -1]), null)
assert.equal(castStone(VOLUMES, [0, 0.62, 3], [0, 0, 1]), null)
// The taper is real: the robe narrows from hem to waist.
const width = (y: number) => 6 - castStone(VOLUMES, [3, y, 0], [-1, 0, 0])!.t - castStone(VOLUMES, [-3, y, 0], [1, 0, 0])!.t
assert.ok(width(0.35) > width(0.9) + 0.1, `${width(0.35)} against ${width(0.9)}`)
// The gallery carving is pressed into its wall, but still stands proud of it.
const pressed = castStone(fitted('gallery'), [0, 0.62, 3], [0, 0, -1])!
assert.ok(3 - pressed.t < 3 - knee.t && 3 - pressed.t > 0.03)

// ---------------------------------------------------------------------------
// Centre hit: from the middle of the corridor, the beam square on the robe.

const eye: Vec = [-0.8, 1.45, -4.3]
const centre = traceStatue({ origin: eye, way: toward(eye, world(0, 0.8, 0.15)) }, corridor)
assert.ok(centre.weight > 0.5, `stone share ${centre.weight}`)
assert.ok(centre.parts.lower > centre.parts.plinth && centre.parts.lower > centre.parts.upper)
near(centre.parts.lower + centre.parts.upper + centre.parts.plinth, centre.weight)
assert.ok(centre.distance > 2.5 && centre.distance < 2.9)
const pose = centre.pose!
// Out in front of the carving, above the folds and looking down into them.
assert.ok(pose.position[0] < BAY.x - 0.5)
assert.ok(pose.target[1] < pose.position[1] && pose.target[1] > 0.4 && pose.target[1] < 0.95)
assert.ok(pose.intensity > 0.2 && pose.intensity <= STATUE_RETURN.limit)
// Neutral limestone, well clear of the warm plaster the hall bounce assumes.
const plaster = bounceFrom(eye, toward(eye, world(0, 0.8, 0.15)))
assert.ok(pose.color[2] / pose.color[0] > 0.8 && plaster.color[2] / plaster.color[0] < 0.6)
// The lower folds take the return, the base a faint share of it, and the
// head and both corners of the bay next to none.
const lit = light(pose)
assert.ok(lit.folds > 0.5, `folds ${lit.folds}`)
assert.ok(lit.base > 0 && lit.base < 0.2 * lit.folds, `base ${lit.base}`)
assert.ok(lit.baseTop > lit.base && lit.baseTop < 0.5 * lit.folds)
dark(lit)

// The same in the gallery bay.
const galleryEye = world(0.1, 1.45, 2.4, { x: 2.737, z: -8.34 })
const far = traceStatue({ origin: galleryEye, way: toward(galleryEye, world(0, 0.8, 0.05, { x: 2.737, z: -8.34 })) }, gallery)
assert.ok(far.weight > 0.4 && far.pose)

// ---------------------------------------------------------------------------
// Grazing sweep, as in reference c_039 to c_040: the beam comes in off the
// left-hand wall and slides across the robe, pitched at the lower folds.

const sweep: { weight: number; folds: number; base: number }[] = []
const filter = new ReturnFilter()
for (let i = 0; i <= 40; i++) {
  const along = -2.4 + 2.4 * i / 40
  const result = traceStatue({ origin: eye, way: toward(eye, world(along, 0.75, 0.1)) }, corridor)
  const blend = filter.step(1 / 60, result)
  const lit = result.pose ? light(result.pose) : undefined
  if (lit) dark(lit)
  if (filter.pose) dark(light(blendLamp(filter.pose, filter.pose, blend)))
  sweep.push({ weight: result.weight, folds: lit?.folds ?? 0, base: lit?.base ?? 0 })
}
assert.equal(sweep[0].weight, 0, 'the beam starts on the bare wall')
assert.ok(sweep[40].weight > 0.5)
for (let i = 1; i < sweep.length; i++) {
  assert.ok(sweep[i].weight >= sweep[i - 1].weight - 0.02, `stone share falls at step ${i}`)
  assert.ok(sweep[i].folds >= sweep[i].base, `base outshines the folds at step ${i}`)
}
// The folds are lit from the first ray to touch stone; the base only later,
// and faintly, once most of the beam is on the carving.
const first = sweep.findIndex(s => s.weight > 0)
assert.ok(first > 0 && sweep[first].folds > 0)
const baseShows = sweep.findIndex(s => s.base > 0.05)
assert.ok(baseShows === -1 || baseShows > first)
assert.ok(sweep[first].folds > 4 * sweep[first].base)
// The eased blend has climbed by the end, and never overshoots.
assert.ok(filter.blend > 0.5 && filter.blend <= 1)

// Grazing down the corridor from near the doors: little of the beam is on
// stone, and the return stands out towards the viewer only so far.
const along: Vec = [1.2, 1.45, 1.5]
const graze = traceStatue({ origin: along, way: toward(along, world(0, 0.9, 0.12)) }, corridor)
assert.ok(graze.weight > 0 && graze.weight < 0.4, `grazing share ${graze.weight}`)
const swing = Math.atan2(graze.pose!.position[2] - graze.pose!.target[2], graze.pose!.target[0] - graze.pose!.position[0])
assert.ok(Math.abs(swing) <= STATUE_RETURN.swing + 1e-6)
assert.ok(blendWeight(graze.weight) < blendWeight(centre.weight))
dark(light(graze.pose!))

// ---------------------------------------------------------------------------
// Someone in between takes the light first.

const way = toward(eye, world(0, 0.8, 0.15))
const between = { x: eye[0] + 1.4 * way[0], y: 0, z: eye[2] + 1.4 * way[2] }
const blocked = traceStatue({ origin: eye, way }, corridor, [between])
assert.equal(blocked.weight, 0)
assert.equal(blocked.pose, null)
// A shoulder in the edge of the cone only takes part of it.
const edge = traceStatue({ origin: eye, way }, corridor, [{ ...between, z: between.z + 0.3 }])
assert.ok(edge.weight > 0 && edge.weight < centre.weight - 0.05)
// Actors out of the way change nothing: one below the floor line, one
// behind the lens and one behind the statue.
for (const actor of [{ ...between, y: -1.75 }, { x: eye[0] - 1, y: 0, z: eye[2] }, { x: BAY.x + 0.2, y: 0, z: BAY.z }]) {
  near(traceStatue({ origin: eye, way }, corridor, [actor]).weight, centre.weight)
}

// ---------------------------------------------------------------------------
// Missing light, missing statue and other ways of not lighting it.

for (const result of [
  traceStatue(null, corridor),
  traceStatue({ origin: eye, way }, null),
  traceStatue({ origin: eye, way }, undefined),
  traceStatue({ origin: eye, way: [0, 0, 0] }, corridor),
  traceStatue({ origin: eye, way }, { matrix: Array(16).fill(0), layout: 'corridor' }),
  traceStatue({ origin: eye, way: [1, 0, 0] }, { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], layout: 'corridor' }),
  traceStatue({ origin: eye, way: toward(eye, world(0, 0.8, 0.15)).map(n => -n) as unknown as Vec }, corridor),
  traceStatue({ origin: world(0, 1.4, -0.4), way: [1, 0, 0] }, corridor), // the lens in the wall
  traceStatue({ origin: [-1, 1.45, 16], way: toward([-1, 1.45, 16], world(0, 0.8, 0.15)) }, corridor), // out of range
]) {
  assert.equal(result.pose, null)
  assert.equal(result.centroid, null)
}

// With nothing to follow the held return fades where it was, then lets go.
const fade = new ReturnFilter()
fade.step(1, centre)
const held = fade.pose
const missing = traceStatue(null, null)
fade.step(STATUE_RETURN.settle, missing)
assert.equal(fade.pose, held)
assert.ok(fade.blend < blendWeight(centre.weight) && fade.blend > 0)
for (let i = 0; i < 60; i++) fade.step(1 / 60, missing)
assert.equal(fade.blend, 0)
assert.equal(fade.pose, null)

// The same settling at any frame rate.
near(1 - (1 - ease(1 / 60)) ** 2, ease(1 / 30))
assert.equal(ease(0), 0)
assert.equal(ease(-1), 0)

// ---------------------------------------------------------------------------
// The bounce lamp is lent for one draw and handed back untouched.

const vector = (x: number, y: number, z: number) => ({ x, y, z })
const bounce = {
  position: vector(2.12, 0.83, -4.59), target: { position: vector(1.13, 0.96, -4.59) },
  color: { r: 1, g: 0.72, b: 0.49 }, intensity: 0.7, angle: Math.PI / 2, penumbra: 1, distance: 13,
}
const original = readLamp(bounce)
assert.equal(blendLamp(original, pose, 0), original)
const whole = blendLamp(original, pose, 1)
for (let i = 0; i < 3; i++) near(whole.position[i], pose.position[i])
const look = toward(pose.position, pose.target)
for (let i = 0; i < 3; i++) near(whole.target[i] - whole.position[i], look[i])
near(whole.angle, STATUE_RETURN.angle)
// Halfway between facing out of the wall and facing back into the stone,
// the lamp turns through a real direction instead of collapsing.
const half = blendLamp(original, pose, 0.5)
near(Math.hypot(half.target[0] - half.position[0], half.target[1] - half.position[1], half.target[2] - half.position[2]), 1)
near(Math.hypot(...turnToward([1, 0, 0], [-1, 0, 0], 0.5)), 1)
assert.ok(turnToward([1, 0, 0], [-1, 0, 0], 0.5)[1] < -0.99)

const loan = new LampLoan()
loan.lend(bounce, half)
assert.ok(loan.active)
near(bounce.intensity, half.intensity)
near(bounce.angle, half.angle)
loan.restore()
assert.deepEqual(readLamp(bounce), original)
loan.restore() // after the draw and again on disposal
assert.deepEqual(readLamp(bounce), original)
assert.ok(!loan.active)
// Lending twice still returns the bounce's own values, not the first loan.
loan.lend(bounce, half)
loan.lend(bounce, whole)
loan.restore()
assert.deepEqual(readLamp(bounce), original)
// If the draw never came, the bounce's next write stands.
loan.lend(bounce, whole)
bounce.intensity = 0.42
loan.forget()
loan.restore()
assert.equal(bounce.intensity, 0.42)
