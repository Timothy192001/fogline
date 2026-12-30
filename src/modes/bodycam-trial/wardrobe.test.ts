import assert from 'node:assert/strict'
import fs from 'node:fs'
import { generator } from './asylum.ts'
import { FIRST, HAIR, HEIGHT, OUTFITS, PALLORS, cuff, nextLook, outfitBody, type Look } from './wardrobe.ts'

const luma = ([r, g, b]: readonly number[]) => 0.3 * r + 0.59 * g + 0.11 * b

{ // three bodies coming back over and over are never the same man twice running
  const random = generator(5087)
  const hall: Look[] = [FIRST, FIRST, FIRST], seen = new Set<string>()
  for (let n = 0; n < 600; n++) {
    const i = n % 3, last = hall[i], others = hall.filter((_, k) => k !== i)
    const look = hall[i] = nextLook(last, others, random)
    assert.ok(look.outfit && look.outfit in OUTFITS)
    assert.notEqual(look.outfit, last.outfit)
    for (const other of others) assert.notEqual(look.outfit, other.outfit) // nor twins side by side
    assert.notEqual(look.pallor, last.pallor)
    assert.notEqual(look.hair, last.hair)
    assert.ok(PALLORS[look.pallor] && HAIR[look.hair])
    assert.ok(look.height >= HEIGHT.least && look.height <= HEIGHT.most)
    const middle = (HEIGHT.least + HEIGHT.most) / 2
    if (n > 2) assert.notEqual(look.height > middle, last.height > middle)
    assert.ok(look.decay?.every(v => v >= 0 && v < 1))
    seen.add([i, look.outfit, look.pallor, look.hair].join())
  }
  assert.ok(seen.size > 100, `${seen.size}`)
}

{ // the ends of the random range stay inside the lists
  for (const edge of [0, 1 - 1e-12, 1]) {
    const look = nextLook(FIRST, [FIRST], () => edge)
    assert.ok(look.outfit && PALLORS[look.pallor] && HAIR[look.hair])
  }
  // and somebody is still found when every outfit is taken
  const crowd = Object.keys(OUTFITS).map(outfit => ({ ...FIRST, outfit }) as Look)
  assert.notEqual(nextLook(crowd[0], crowd, () => 0).outfit, crowd[0].outfit)
}

{ // nothing here brightens skin or a shirt enough to burn out in the beam
  for (const tone of PALLORS) assert.ok(luma(tone) > 0.5 && luma(tone) < 1.1)
  for (const { shirt } of Object.values(OUTFITS)) assert.ok(luma(shirt) < 1.2)
  assert.ok(HEIGHT.least * 1.69 > 1.5 && HEIGHT.most * 1.75 < 1.9) // believable adults
}

{ // the shader finds what it goes by in the real files: names, and the layout
  for (const id of ['rb_zombie', 'rb_zombie_2', 'rb_zombie_3']) {
    const meta = JSON.parse(fs.readFileSync(`public/models/${id}.json`, 'utf8'))
    assert.equal(meta.id, id) // the loader names the root after it
    for (const file of [meta.model, meta.lod]) {
      const text = fs.readFileSync(`public/models/${file}`, 'utf8')
      for (const name of ['mh_outfit', 'mh_skin', 'rb_lashes']) assert.ok(text.includes(`"${name}"`), `${file} ${name}`)
    }
  }
  assert.ok(cuff('rb_zombie') < cuff('rb_zombie_2')) // bare forearms
  assert.equal(cuff('rb_zombie_2'), cuff('rb_zombie_3'))
}

{ // every shade is plain enough to be cloth, never taken for blood by the shader
  for (const { shirt, trousers } of Object.values(OUTFITS)) {
    for (const [r, g, b] of [shirt, trousers]) assert.ok(r / (g + b) < 1.2, `${[r, g, b]}`)
  }
}

{ // braces balance, since a shader that fails to compile takes the zombie with it
  assert.equal(outfitBody.split('{').length, outfitBody.split('}').length)
  assert.equal(outfitBody.split('(').length, outfitBody.split(')').length)
}
console.log('wardrobe: ok')
