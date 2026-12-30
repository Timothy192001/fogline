import assert from 'node:assert/strict'
import { buildAsylum, generator } from './asylum.ts'
import {
  DAMAGE, KINDS, driftPuff, dropChip, impactBudget, kindOf, plough, puffLook, scarSheet, throwChip, throwPuff, throwSpark, writeSpark,
  type Puff, type Vec,
} from './impacts.ts'

// Every surface in the set, by the name its mesh is given.
const kinds = Object.fromEntries([...buildAsylum().keys()].map(s => [s, kindOf(`Asylum ${s}`)]))
assert.deepEqual(kinds, {
  floor: 'tile', ceiling: 'plaster', wall: 'plaster', wood: 'wood', iron: 'iron', glass: 'tile', paper: 'tile',
})
assert.equal(kindOf(''), 'plaster') // the scaffold corridor's one batch

// Scars: repeatable, a dark hole in paler broken edges, nothing at the border.
const side = 64, sheet = scarSheet(side)
assert.deepEqual(scarSheet(side), sheet)
assert.equal(sheet.color.length, side * side * 4 * KINDS.length)
KINDS.forEach((kind, column) => {
  const pixel = (i: number, j: number) => {
    const k = (j * sheet.width + column * side + i) * 4
    return { light: sheet.color[k] + sheet.color[k + 1] + sheet.color[k + 2], alpha: sheet.color[k + 3], up: sheet.normal[k + 2] }
  }
  const middle = pixel(side / 2, side / 2)
  assert.ok(middle.alpha > 250 && middle.light < 60, `${kind} hole ${middle.light}`)
  let brightest = 0
  for (let i = 0; i < side; i++) {
    for (const [a, b] of [[i, 0], [i, side - 1], [0, i], [side - 1, i]]) assert.ok(pixel(a, b).alpha < 3, `${kind} border`)
    for (let j = 0; j < side; j++) {
      const p = pixel(i, j)
      if (p.alpha > 200) brightest = Math.max(brightest, p.light)
      assert.ok(p.up > 127) // no normal points into the wall
    }
  }
  assert.ok(brightest > middle.light + 100, `${kind} rim`)
})

// Straight in leaves a round hole. A skimming round ploughs, within reason.
assert.equal(plough(-1), 1)
assert.ok(plough(-0.4) > plough(-0.8))
assert.ok(plough(0) <= 2.1)

// Nothing is thrown into the surface it came off, from any angle.
const random = generator(5), long = Math.hypot(1, 0.2, 0.3)
for (const way of [[-1, 0, 0], [-0.1, 0, -0.995], [-1 / long, 0.2 / long, 0.3 / long]] as Vec[]) {
  for (const kind of KINDS) {
    for (let i = 0; i < 100; i++) {
      assert.ok(throwPuff([0, 1, 0], [1, 0, 0], way, kind, random).vx > 0)
      const chip = throwChip([0, 1, 0], [1, 0, 0], way, kind, random)
      assert.ok(chip.vx > 0 && chip.size > 0 && chip.size <= DAMAGE[kind].piece)
    }
  }
}

// Dust ends up in the same place at any frame rate, stops soon and thins out.
const puff = throwPuff([0, 1.4, 0], [1, 0, 0], [-1, 0, 0], 'plaster', random)
function after(hz: number, seconds: number): Puff {
  const p = { ...puff }
  for (let i = 0; i < hz * seconds; i++) driftPuff(p, 1 / hz)
  return p
}
const slow = after(20, 1), quick = after(120, 1)
for (const k of ['x', 'y', 'z'] as const) assert.ok(Math.abs(slow[k] - quick[k]) < 1e-9)
assert.ok(quick.x > 0 && quick.x < 1 && Math.hypot(quick.vx, quick.vy, quick.vz) < 0.02)
assert.ok(puffLook(puff).alpha > 0) // seen on the frame of the shot
assert.ok(puffLook(quick).size > puffLook(puff).size)
assert.equal(puffLook(after(60, puff.life + 0.1)).alpha, 0)
assert.equal(driftPuff({ ...puff }, puff.life + 0.1), false)

// Debris lands on the floor it was given, stays there, and never sinks in.
for (const hz of [14, 60]) {
  for (const floor of [0, 1.2]) {
    for (let i = 0; i < 60; i++) {
      const chip = throwChip([0, floor + 1.4, 0], [1, 0, 0], [-1, 0, 0], 'tile', random)
      for (let n = 0; n < hz * 4; n++) {
        dropChip(chip, 1 / hz, floor)
        assert.ok(chip.y >= floor)
      }
      assert.ok(chip.resting && chip.y < floor + 0.02 && chip.x > 0 && chip.x < 4.5)
      const still = { ...chip }
      dropChip(chip, 1, floor)
      assert.deepEqual(chip, still)
    }
  }
}

// Iron throws hot fragments away from the face. Even a 75 ms frame
// catches the burst, and both tips cool and go dark within 240 ms.
{
  const points = new Float32Array(12), colors = new Float32Array(12)
  const random = generator(36)
  for (let i = 0; i < 100; i++) {
    const spark = throwSpark([0, 1.4, 0], [1, 0, 0], [-0.1, 0, -0.995], 0, random)
    const fast = { ...spark }
    assert.ok(writeSpark(spark, 0.075, points, colors, 6))
    assert.ok(points[6] > points[9] && points[9] > 0)
    assert.ok(colors[6] > colors[7] && colors[7] > colors[8] && colors[6] > colors[9])
    const tip = colors[6]
    const path = points.slice()
    for (let frame = 0; frame < 9; frame++) writeSpark(fast, 1 / 120, points, colors, 6)
    assert.deepEqual(points, path)
    assert.equal(colors[6], tip)
    assert.ok(writeSpark(spark, 0.025, points, colors, 6))
    assert.ok(colors[6] < tip)
    assert.equal(writeSpark(spark, 0.14, points, colors, 6), false)
  }
  assert.deepEqual(points.slice(0, 6), new Float32Array(6))
  assert.deepEqual(colors.slice(0, 6), new Float32Array(6))
  const down = throwSpark([0, 1.21, 0], [0, -1, 0], [0, 1, 0], 1.2, random)
  assert.equal(writeSpark(down, 0.075, points, colors, 0), false)
}

// A pool must hold several shots' worth, or fresh dust would vanish mid-air.
for (const quality of ['low', 'auto', 'high']) {
  const { puffs, chips, share } = impactBudget(quality)
  for (const d of Object.values(DAMAGE)) assert.ok(puffs >= 5 * Math.ceil(d.puffs * share) && chips >= 5 * Math.ceil(d.chips * share))
}
console.log('bodycam trial impact tests passed')
