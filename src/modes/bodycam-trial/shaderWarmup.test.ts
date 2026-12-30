import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PARTNER_LAMP, compileForFilm, holdSlot } from './shaderWarmup.ts'

function host() {
  const canvas = { dispose() { throw new Error('not ours to dispose') } }
  let bound: { dispose(): void } | null = canvas
  return {
    canvas,
    getRenderTarget: () => bound,
    setRenderTarget(target: { dispose(): void } | null) { bound = target },
  }
}

// Compiles with the buffer bound, then puts everything back.
{
  const renderer = host()
  let disposed = 0
  const buffer = { dispose() { disposed++ } }
  const result = compileForFilm(renderer, buffer, () => {
    assert.equal(renderer.getRenderTarget(), buffer)
    assert.equal(disposed, 0)
    return 'compiled'
  })
  assert.equal(result, 'compiled')
  assert.equal(renderer.getRenderTarget(), renderer.canvas)
  assert.equal(disposed, 1)
}

// A driver that throws must not leave the game drawing into a 1x1 buffer.
{
  const renderer = host()
  let disposed = 0
  assert.throws(() => compileForFilm(renderer, { dispose() { disposed++ } }, () => { throw new Error('lost') }))
  assert.equal(renderer.getRenderTarget(), renderer.canvas)
  assert.equal(disposed, 1)
}

// Every step has one partner lamp, real or not: never none, never two.
{
  const lights = [{ name: 'Body flashlight' }, { name: 'Muzzle flash' }]
  const scene = new Set(['slot'])
  let dropped = 0
  const slot = holdSlot(() => { dropped++; scene.delete('slot') })
  for (let frame = 0; frame < 10; frame++) {
    if (frame === 6) { lights.push({ name: PARTNER_LAMP }); scene.add('partner') } // between frames
    slot.update(lights)
    assert.equal(scene.size, 1, `frame ${frame}`)
  }
  assert.ok(scene.has('partner'))
  slot.release()
  assert.equal(dropped, 1)
}

// Leaving before the partner arrives still cleans up, once.
{
  let dropped = 0
  const slot = holdSlot(() => { dropped++ })
  slot.release()
  slot.update([{ name: PARTNER_LAMP }])
  slot.release()
  assert.equal(dropped, 1)
}

// The slot only works while it matches the real lamp's name and shadow.
{
  const read = (name: string) => readFileSync(new URL(`./modules/${name}.ts`, import.meta.url).pathname, 'utf8')
  const partner = read('partner'), warmup = read('shaderWarmup')
  assert.ok(partner.includes(`.name = '${PARTNER_LAMP}'`))
  const shadow = /castShadow = (settings\.quality.*)/
  assert.equal(shadow.exec(warmup)?.[1], shadow.exec(partner)?.[1])
}
