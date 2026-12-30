import assert from 'node:assert/strict'
import { strideAdvance, strideAt } from './cadence.ts'
import { CHEST_CAMERA, walkBob } from './cameraMotion.ts'
import { footfalls } from './foley.ts'
import { registerBodycamModule } from './modules/cadence.ts'

const WALK = CHEST_CAMERA.walkSpeed, RUN = 3.6
const near = (a: number, b: number, by: number, why: string) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} vs ${b}`)

/** Drive the module as the host does, and give back the stride each frame. */
function travel(speedAt: (t: number) => number, seconds: number, fps: number, wall = false) {
  const player = { speed: 0, stride: 0 }
  let update = (_dt: number, _state: { player: typeof player }) => {}
  registerBodycamModule({ state: { player }, register(hooks) { update = hooks.onUpdate } })
  const strides = [0]
  for (let i = 1; i <= seconds * fps; i++) {
    const speed = speedAt(i / fps)
    player.speed = speed
    player.stride += speed / fps
    if (wall) { // as modules/asylum.ts takes back the ground a wall refused
      player.stride -= speed / fps
      player.speed = 0
    }
    update(1 / fps, { player })
    strides.push(player.stride)
  }
  return strides
}
const landings = (strides: number[]) => strides.slice(1).flatMap((to, i) => footfalls(strides[i], to))

// The walk is untouched. A run lands under three boots a second, not four.
near(strideAt(WALK), CHEST_CAMERA.strideLength, 1e-12, 'walking stride')
near(landings(travel(() => WALK, 20, 60)).length / 20, 2.06, 0.06, 'walking steps a second')
const run = landings(travel(() => RUN, 20, 60))
near(run.length / 20, 2.87, 0.06, 'running steps a second')
assert.ok(run.every((foot, i) => !i || foot !== run[i - 1]), 'left and right still take turns')

// Faster is always both a longer step and a quicker one.
for (let v = 0.5; v < 4; v += 0.1) {
  assert.ok(strideAt(v + 0.1) > strideAt(v))
  assert.ok((v + 0.1) / strideAt(v + 0.1) > v / strideAt(v))
}

// Frame rate makes no difference, and nor does breaking into a run on the way.
const breaking = (t: number) => WALK + (RUN - WALK) * Math.min(1, t / 2)
near(travel(breaking, 4, 30).at(-1)!, travel(breaking, 4, 144).at(-1)!, 0.03, '30 and 144 fps')

// Standing still, held at a wall, or backing the count down: finite, no steps.
assert.equal(strideAdvance(0, 0), 0)
assert.deepEqual(landings(travel(() => 0, 2, 60)), [])
near(travel(() => RUN, 2, 60, true).at(-1)!, 0, 1e-9, 'held at a wall')
assert.ok(Number.isFinite(strideAdvance(1e-6, 1e-9)))
const stopping = travel(t => RUN * Math.exp(-13 * t), 2, 60)
assert.ok(landings(stopping).length <= 1, 'no patter of steps on stopping')
assert.ok(stopping.every((s, i) => !i || s >= stopping[i - 1]))

// The chest still bottoms out as each boot lands.
const strides = travel(() => RUN, 4, 240)
const height = strides.map(s => walkBob(s, RUN).up)
for (let i = 1; i < strides.length - 1; i++) {
  if (height[i] < height[i - 1] && height[i] <= height[i + 1]) {
    assert.equal(footfalls(strides[i] - 0.08, strides[i] + 0.08).length, 1, 'a boot under every dip')
  }
}

console.log('bodycam cadence tests passed')
