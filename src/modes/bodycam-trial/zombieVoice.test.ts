import assert from 'node:assert/strict'
import type { Object3D, Vector3 } from 'three'
import { zombieVoice } from './zombieVoice.ts'

let facing = 1, height = 1.55, forward = -3
const head = {
  localToWorld(at: Vector3) {
    at.y += height
    at.z = forward + facing * at.z
    return at
  },
}
const root = {
  visible: true,
  position: { clone: () => ({
    set(x: number, y: number, z: number) { return Object.assign(this, { x, y, z }) },
  }) },
  getObjectByName: (name: string) => name === 'Head' ? head : undefined,
} as unknown as Object3D

const panner = {} as PannerNode
const samples: number[][] = []
let made = 0, released = 0
function move(node: PannerNode, at: Vector3) {
  assert.equal(node, panner)
  samples.push([at.x, at.y, at.z].map(v => Math.round(v * 1000)))
}
function place(at: Vector3) {
  made++
  move(panner, at)
  return { panner, release() { released++ } }
}

const voice = zombieVoice(root, place, move)
voice.update()
assert.equal(made, 0)
const first = voice.output
assert.deepEqual(samples, [[0, 1597, -2884]])

// The actor turns and falls with the root still at the original spot.
facing = -1
voice.update()
assert.equal(first, voice.output)
assert.deepEqual(samples.at(-1), [0, 1597, -3116])
height = 0.13
forward = -4.1
voice.update()
assert.deepEqual(samples.at(-1), [0, 177, -4216])

// A hidden model cannot drag a sound to a new spawn. On reuse, read the
// fresh pose without adding another panner.
root.visible = false
forward = 2
voice.update()
assert.equal(samples.length, 3)
root.visible = true
height = 1.2
voice.update()
assert.deepEqual(samples.at(-1), [0, 1247, 1884])
assert.equal(made, 1)
voice.dispose()
voice.dispose()
voice.update()
assert.equal(released, 1)
assert.equal(samples.length, 4)

// No head bone leaves the existing body output in charge.
const fallback = zombieVoice({ getObjectByName: () => undefined } as unknown as Object3D, place, move)
assert.equal(fallback.output, undefined)
fallback.update()
fallback.dispose()
assert.equal(made, 1)
assert.equal(released, 1)
