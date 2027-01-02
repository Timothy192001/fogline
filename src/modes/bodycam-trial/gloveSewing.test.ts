import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  GLOVE, PALM, PISTOL_BOXES, contactFor, markFinger, markPalm, readSewn, sewingColour, sewingHead, sewingNormal, sewnUv,
} from './gloveSewing.ts'

const near = (a: number, b: number, slack = 1e-3) => assert.ok(Math.abs(a - b) < slack, `${a} is not ${b}`)

// The place on a finger survives the trip through the uv, caps included.
for (const bone of [1, 2, 3] as const) {
  for (const length of [18, 21, 47]) {
    for (const along of [-12.2, 0, 9.5, length + 12.2]) {
      for (const round of [0, 0.25, 0.5, 0.999]) {
        // As stored: 32-bit floats.
        const [u, v] = new Float32Array(sewnUv(round, along, length, bone))
        const back = readSewn(u, v)
        assert.equal(back.bone, bone)
        assert.equal(back.length, length)
        near(back.round, round)
        near(back.along, along)
      }
    }
  }
}
// The whole way round a finger, where the cloth meets itself.
near(readSewn(...sewnUv(1, 0, 20, 1)).round, 1)
// Unmarked parts are not taken for fingers.
for (const v of [0, 0.5, 1]) assert.equal(readSewn(0.5, v).bone, 0)

function points(position: number[], uv: number[]) {
  const attribute = (array: number[], size: number) => ({
    count: array.length / size,
    getX: (i: number) => array[i * size],
    getY: (i: number) => array[i * size + 1],
    getZ: (i: number) => array[i * size + 2],
    setXY(i: number, x: number, y: number) { array[i * size] = x; array[i * size + 1] = y },
  })
  return { attributes: { position: attribute(position, 3), uv: attribute(uv, 2) } }
}

// A finger runs down -Z, in metres.
const uv = [0.25, 0, 0.75, 1]
markFinger(points([0.01, 0, 0, -0.01, 0, -0.043], uv), 0.043, 2)
const [root, tip] = [readSewn(uv[0], uv[1]), readSewn(uv[2], uv[3])]
assert.deepEqual([root.bone, root.length, tip.bone, tip.length], [2, 43, 2, 43])
near(root.along, 0)
near(tip.along, 43)
near(root.round, 0.25)
near(tip.round, 0.75)

const palm = [0, 0, 1, 1]
markPalm(points([0, 0.015, 0, 0, -0.015, 0], palm))
near(palm[0], 15)
near(palm[2], -15)
assert.equal(readSewn(palm[0], palm[1]).bone, PALM)
assert.ok(palm[2] < GLOVE.palm && palm[0] > GLOVE.palm, 'leather inside the hand, knit on its back')

// Nothing in the shaders was left for the compiler to trip over.
for (const code of [sewingHead, sewingColour, sewingNormal, contactFor(0.3)]) {
  assert.ok(!/NaN|undefined|RAKE_|\$\{/.test(code))
  assert.equal(code.split('{').length, code.split('}').length)
}

// The boxes follow the pistol they stand for.
const model = readFileSync('src/modes/bodycam-trial/weaponModel.ts', 'utf8')
const [, w, top, rear, front] = model.match(/SLIDE = \{ w: ([\d.]+), top: ([\d.]+), bottom: [\d.]+, rear: ([\d.]+), front: (-[\d.]+)/)!.map(Number)
const { centre, half } = PISTOL_BOXES.slide
near(half[0], w / 2)
near(centre[1] + half[1], top)
near(centre[2] + half[2], rear)
near(centre[2] - half[2], front)

// The trench game shares these gloves and must not be dressed by this trial.
const trench = readFileSync('src/modes/bodycam-trench-warfare/modules/rifle.ts', 'utf8')
assert.ok(!/gloveSewing/.test(trench))
