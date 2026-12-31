import assert from 'node:assert/strict'
import { buildAsylum, generator } from './asylum.ts'
import {
  DAMAGE, KINDS, SCARS, driftPuff, dropChip, impactBudget, kindOf, plough, puffLook, scarSheet, throwChip, throwPuff,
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
assert.equal(sheet.width, side * KINDS.length)
assert.equal(sheet.height, side * SCARS)
assert.equal(sheet.color.length, sheet.width * sheet.height * 4)
assert.equal(sheet.normal.length, sheet.color.length)
KINDS.forEach((kind, column) => {
  const shapes = Array.from({ length: SCARS }, (_, row) => {
    const pixel = (i: number, j: number) => {
      const k = ((row * side + j) * sheet.width + column * side + i) * 4
      return { light: sheet.color[k] + sheet.color[k + 1] + sheet.color[k + 2], alpha: sheet.color[k + 3], up: sheet.normal[k + 2] }
    }
    const middle = pixel(side / 2, side / 2)
    assert.ok(middle.alpha > 250 && middle.light < 60, `${kind} hole ${middle.light}`)
    let brightest = 0
    const alphas: number[] = []
    for (let i = 0; i < side; i++) {
      for (const [a, b] of [[i, 0], [i, side - 1], [0, i], [side - 1, i]]) assert.ok(pixel(a, b).alpha < 3, `${kind} border`)
      for (let j = 0; j < side; j++) {
        const p = pixel(i, j)
        alphas.push(p.alpha)
        if (p.alpha > 200) brightest = Math.max(brightest, p.light)
        assert.ok(p.up > 127) // no normal points into the wall
      }
    }
    assert.ok(brightest > middle.light + 100, `${kind} rim`)

    if (kind !== 'wood') {
      // Under a flashlight an even pale ring reads as a glow. Look out from
      // the hole every 5 degrees: the clean break only shows here and there.
      let pale = 0
      for (let n = 0; n < 72; n++) {
        const a = n * Math.PI / 36
        let most = 0
        for (let r = 0.1; r < 0.95; r += 0.03) {
          const p = pixel(Math.floor(side / 2 * (1 + r * Math.cos(a))), Math.floor(side / 2 * (1 + r * Math.sin(a))))
          if (p.alpha > 200) most = Math.max(most, p.light)
        }
        if (most > middle.light + 0.8 * (brightest - middle.light)) pale++
      }
      assert.ok(pale > 0 && pale < 0.6 * 72, `${kind} ${row} halo ${pale}`)
      // Little of the surface beyond the crater is painted over in a pale tone.
      let veil = 0, area = 0
      for (let i = 0; i < side; i++) {
        for (let j = 0; j < side; j++) {
          const r = Math.hypot(2 * (i + 0.5) / side - 1, 2 * (j + 0.5) / side - 1)
          if (r < 0.45 || r > 0.7) continue
          const p = pixel(i, j)
          veil += p.alpha * p.light / 765
          area++
        }
      }
      assert.ok(veil / area < { plaster: 21, tile: 5, iron: 8 }[kind], `${kind} ${row} veil ${veil / area}`)
    }
    return alphas
  })
  // No two are the same hole, whatever way up.
  const solid = (alphas: number[]) => alphas.filter(v => v > 128).length
  for (let i = 0; i < SCARS; i++) {
    for (let j = 0; j < i; j++) {
      const apart = shapes[i].filter((v, k) => v > 128 !== shapes[j][k] > 128).length
      assert.ok(apart > 0.12 * solid(shapes[i]), `${kind} ${i} ${j} ${apart}`)
    }
  }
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

// A pool must hold several shots' worth, or fresh dust would vanish mid-air.
for (const quality of ['low', 'auto', 'high']) {
  const { scars, puffs, chips, share } = impactBudget(quality)
  assert.equal(scars % SCARS, 0) // the shader picks a hole by its slot, also as they wrap round
  for (const d of Object.values(DAMAGE)) assert.ok(puffs >= 5 * Math.ceil(d.puffs * share) && chips >= 5 * Math.ceil(d.chips * share))
}
console.log('bodycam trial impact tests passed')
