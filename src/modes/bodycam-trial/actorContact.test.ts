import assert from 'node:assert/strict'
import { ContactFrame, MAX_PATCHES, type ContactPose } from './actorContact.ts'

const floor = { minX: -2.25, maxX: 2.25, minZ: -8, maxZ: 5, y: 0 }
const point = (x: number, y: number, z: number) => ({ x, y, z })
function standing(z = 0) {
  return {
    foot_l: point(-0.16, 0.085, z), ball_l: point(-0.16, 0.03, z + 0.15),
    foot_r: point(0.16, 0.085, z), ball_r: point(0.31, 0.03, z),
    pelvis: point(0, 0.92, z), spine_03: point(0, 1.27, z),
    upperarm_l: point(-0.2, 1.4, z), upperarm_r: point(0.2, 1.4, z),
    calf_l: point(-0.16, 0.47, z), calf_r: point(0.16, 0.47, z),
  }
}

const frame = new ContactFrame()
function draw(pose: ContactPose, surface = floor) {
  frame.clear()
  frame.add(pose, surface)
  return frame.patches.slice(0, frame.count).map(p => ({ ...p }))
}

const planted = draw(standing())
assert.deepEqual(planted.map(p => p.joint), ['foot_l', 'foot_r'])
assert.equal(planted[0].z, 0.075)
assert.equal(planted[0].yaw, 0)
assert.equal(planted[1].yaw, Math.PI / 2)
assert.ok(planted[0].length > planted[0].width)

// The swinging boot fades independently. A lifted toe shortens the
// footprint toward the heel and a raised heel shifts it toward the toe.
let previous = planted[0].opacity
for (const lift of [0.02, 0.05, 0.08, 0.12, 0.15, 0.16]) {
  const pose = standing()
  pose.foot_l.y += lift
  pose.ball_l.y += lift
  const patches = draw(pose)
  assert.deepEqual(patches.at(-1), planted[1])
  const alpha = patches.find(p => p.joint === 'foot_l')?.opacity ?? 0
  assert.ok(alpha < previous && alpha >= 0)
  previous = alpha
}
assert.equal(previous, 0)
const roll = standing()
roll.ball_l.y = 0.21
assert.equal(draw(roll)[0].z, roll.foot_l.z)
roll.foot_l.y = 0.26
roll.ball_l.y = 0.03
const toe = draw(roll)[0]
assert.equal(toe.z, roll.ball_l.z)
assert.ok(toe.length < planted[0].length && toe.opacity < planted[0].opacity)

// Trailing boot on the low-detail zombie walk. Only the toe is close
// enough to darken the floor, even before the heel fully clears it.
roll.foot_l.y = 0.196
roll.ball_l.y = 0.075
const trailing = draw(roll)[0]
assert.ok(Math.abs(trailing.z - roll.ball_l.z) < 0.01)
assert.ok(trailing.opacity < planted[0].opacity / 2)

// Landing hip first, then rolling onto the left shoulder with the right
// leg in the air. The torso has moved sideways from its standing origin.
const body = standing()
body.pelvis = point(0.58, 0.26, -0.25)
const falling = draw(body)
assert.deepEqual(falling.map(p => p.joint), ['foot_l', 'foot_r', 'pelvis'])
assert.ok(falling[0].opacity < planted[0].opacity)
body.pelvis.y = 0.12
body.spine_03 = point(0.94, 0.14, -0.25)
body.upperarm_l = point(1.06, 0.06, -0.31)
body.upperarm_r = point(1.06, 0.41, -0.19)
body.calf_l = point(0.26, 0.06, -0.4)
body.foot_r.y = body.ball_r.y = 0.32
const resting = draw(body)
assert.deepEqual(resting.map(p => p.joint), ['foot_l', 'pelvis', 'spine_03', 'upperarm_l', 'calf_l'])
const [boot, hips, chest, shoulder] = resting
assert.ok(boot.opacity < falling[0].opacity && hips.opacity > falling[2].opacity)
assert.ok(hips.opacity > boot.opacity && shoulder.opacity > boot.opacity)
assert.equal(hips.x, body.pelvis.x)
assert.equal(hips.yaw, Math.PI / 2)
assert.equal(shoulder.z, body.upperarm_l.z)
assert.ok(hips.x + hips.length / 2 > chest.x - chest.length / 2)
assert.deepEqual(draw(body), resting, 'a frozen ragdoll keeps its contacts')

// Reuse the same rig and frame with neither a death timer nor an empty
// frame between poses. Only the new pair of boots is submitted.
Object.assign(body, standing(-6))
assert.deepEqual(draw(body), draw(standing(-6)))
assert.equal(frame.count, 2)
assert.ok(frame.patches.slice(0, frame.count).every(p => p.z < -5.8))
frame.clear()
assert.equal(frame.count, 0)
assert.deepEqual(draw({}), [])

// No fallback patch at the origin. Invalid or unsupported samples cannot
// poison a good neighbour. All heights are relative to the receiver.
const edge = standing()
edge.foot_l.x = edge.ball_l.x = -3
edge.pelvis.y = -1
edge.spine_03.y = NaN
assert.deepEqual(draw(edge), [planted[1]])
assert.deepEqual(draw(standing(7)), [])
const raised = standing()
for (const p of Object.values(raised)) p.y += 2
assert.deepEqual(draw(raised), [])
const upstairs = draw(raised, { ...floor, y: 2 })
assert.equal(upstairs.length, 2)
assert.ok(upstairs.every(p => p.y === 2 && p.opacity === planted[0].opacity))

// Stress the fixed allocation and then shrink to one visible actor.
frame.clear()
const crowded = standing()
for (const p of Object.values(crowded)) p.y = 0.05
for (let i = 0; i < 100; i++) frame.add(crowded, floor)
assert.equal(frame.count, MAX_PATCHES)
assert.equal(frame.patches.length, MAX_PATCHES)
assert.deepEqual(draw(standing()), planted)
