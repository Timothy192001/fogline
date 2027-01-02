import assert from 'node:assert/strict'
import { ZombieBlend } from './zombieBlend.ts'

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9,
  `${actual} vs ${expected}`)

function rig() {
  const blend = new ZombieBlend()
  const loops = ['walk', 'run', 'hit', 'grab'].map(() => ({
    time: 0, weight: 0, enabled: false,
    setEffectiveWeight(value: number) { this.weight = value },
  }))
  const [walk, run, hit, grab] = loops
  const body = {
    current: '',
    action(name: string) { return ({ walk, run, hit, grab })[name] ?? null },
    play(name: string) {
      if (name === this.current) return
      // Body.play resets the incoming clip, even on a reversal.
      Object.assign(this.action(name)!, { time: 0, weight: 1, enabled: true })
      this.current = name
    },
  }
  function play(name: string, fade: number, dt: number) {
    blend.play(body, name, fade, 1, dt)
    near(loops.reduce((sum, a) => sum + a.weight, 0), 1)
    for (const a of loops) {
      assert.ok(a.weight >= 0 && a.weight <= 1)
      if (a.weight > 0) assert.ok(a.enabled)
    }
  }
  play('walk', 0.22, 0)
  near(walk.weight, 1)
  return { walk, run, hit, grab, play }
}

for (const hz of [15, 30, 60, 120, 144]) {
  const { walk, run, hit, grab, play } = rig()
  const dt = 1 / hz
  play('run', 0.16, 0.04)
  near(run.weight, 0.25)
  // A grab takes over from both loops in their existing 3:1 ratio.
  play('grab', 0.22, dt)
  near(grab.weight, dt / 0.22)
  near(walk.weight, 3 * run.weight)
  // Interrupt again with a nonfatal shot. All prior loops must be
  // gone by the end of the hit fade, including the original walk.
  for (let i = 1; i <= Math.ceil(0.08 * hz); i++) {
    play('hit', 0.08, dt)
    near(hit.weight, Math.min(1, i * dt / 0.08))
    near(walk.weight, 3 * run.weight)
  }
  for (const a of [walk, run, grab]) assert.equal(a.enabled, false)
  play('run', 0.16, 0.3)
  near(run.weight, 1)
  assert.equal(hit.enabled, false)
}

// Going back to a fading clip must preserve both phase and weight.
{
  const { play, walk, run } = rig()
  play('run', 0.16, 0.04)
  walk.time = 0.31
  play('walk', 0.22, 0)
  near(walk.time, 0.31)
  near(walk.weight, 0.75)
  play('walk', 0.22, 0.11)
  near(run.weight, 0.125)
  play('walk', 0.22, 0.11)
  near(walk.weight, 1)
  assert.equal(run.enabled, false)
}
