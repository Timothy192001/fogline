import assert from 'node:assert/strict'
import { ENTRY, entryBoard, inlayFragment } from './entryParquet.ts'
import { registerBodycamModule } from './modules/entryParquet.ts'
import { mirrorPars, mirrorRipple, mirrorSurface } from './puddles.ts'

// Walk both directions along the rotated lattice. Each plank must occupy
// five consecutive squares with a perpendicular neighbour butting each end.
const sample = (u: number, v: number) =>
  entryBoard((u - v) * Math.SQRT1_2, (u + v) * Math.SQRT1_2)
assert.equal(ENTRY.width, 0.1)
assert.equal(ENTRY.cells * ENTRY.width, 0.5)
assert.deepEqual(sample(0.05, 0.05), { kind: 'right', i: 0, j: 0 })
assert.deepEqual(sample(-0.05, 0.05), { kind: 'left', i: -1, j: 0 })
for (let i = -7; i <= 7; i++) {
  for (let j = -7; j <= 7; j++) {
    const board = sample((i + 0.5) / 10, (j + 0.5) / 10)
    if (board.kind !== 'left' && board.kind !== 'right') throw new Error('Missing plank')
    const along = (a: number, b: number) => board.kind === 'right'
      ? sample(board.i / 10 + a, board.j / 10 + b)
      : sample(board.i / 10 + b, board.j / 10 + a)
    for (const a of [0.0001, 0.15, 0.25, 0.35, 0.4999]) {
      for (const b of [0.0001, 0.0999]) assert.deepEqual(along(a, b), board)
      assert.notEqual(JSON.stringify(along(a, -0.001)), JSON.stringify(board))
      assert.notEqual(JSON.stringify(along(a, 0.101)), JSON.stringify(board))
    }
    const perpendicular = board.kind === 'left' ? 'right' : 'left'
    for (const a of [-0.001, 0.501]) assert.equal(along(a, 0.05).kind, perpendicular)
  }
}

// Both crossbeams, both rails, all corners, and the untouched tiles beyond.
for (const side of [-1, 1]) {
  const end = side === 1 ? 2.1 : -2.35
  for (const x of [-2, -1.92, 0, 1.92, 2]) {
    assert.equal(entryBoard(x, end + side * 0.001).kind, 'tile')
    for (const distance of [0, 0.149]) {
      assert.deepEqual(entryBoard(x, end - side * distance), { kind: 'cross', side })
    }
  }
  assert.match(entryBoard(0, end - side * 0.151).kind, /^(left|right)$/)
  for (const z of [-2.19, 0, 1.94]) {
    assert.equal(entryBoard(2.001 * side, z).kind, 'tile')
    assert.deepEqual(entryBoard(1.851 * side, z), { kind: 'rail', side })
    assert.match(entryBoard(1.849 * side, z).kind, /^(left|right)$/)
  }
}

const water = 'float water = smoothstep(0.57, 0.68, wetness);'
const tint = 'diffuseColor.rgb *= tone;'
const floorSource = [
  mirrorPars, 'vec2 p = vMetres;', water, tint, 'vec2 relief = toJoint;', 'float flat_ = water;',
  'float rough = 0.5;', mirrorRipple, 'float roughnessFactor = rough;', 'normal = normalize(tbn * mapN);',
  mirrorSurface, '#include <lights_fragment_end>',
].join('\n')
const patched = inlayFragment(floorSource)
assert.notEqual(patched, floorSource)
assert.equal(inlayFragment(patched), patched)
for (const part of [mirrorPars, water, tint, mirrorRipple, mirrorSurface]) assert.equal(patched.split(part).length, 2)
assert.ok(patched.indexOf('relief = slope') > patched.indexOf(water))
assert.ok(patched.indexOf('relief = slope') < patched.indexOf(mirrorRipple))
assert.ok(patched.indexOf('normal = normalize') < patched.indexOf(mirrorSurface))
assert.ok(patched.indexOf('directSpecular *= oakSpecular') > patched.indexOf(mirrorSurface))
assert.equal(patched.match(/\bwater\s*=(?!=)/g)?.length, 1)
for (const part of [tint, mirrorRipple, mirrorSurface]) {
  const unfamiliar = floorSource.replace(part, '')
  assert.equal(inlayFragment(unfamiliar), unfamiliar)
}

// A stand-in for the two compile hooks already on the slab. Verify receiver,
// renderer and uniforms by identity, including after the hall is replaced.
{
  const renderer = {}
  const mirror = { rings: { value: new Float32Array(24) } }
  function hall() {
    const material = {
      name: 'floor', userData: { mirror }, needsUpdate: false,
      customProgramCacheKey() { return 'asylum-' + this.name },
      onBeforeCompile(shader: { fragmentShader: string; uniforms: object }, context: object) {
        assert.equal(context, renderer)
        Object.assign(shader.uniforms, this.userData.mirror)
        shader.fragmentShader = floorSource
      },
    }
    return { name: 'Asylum corridor', children: [{ name: 'Asylum floor', material }] }
  }
  const listeners = new Map<string, () => void>()
  const scene = {
    children: [] as ReturnType<typeof hall>[],
    addEventListener(name: string, fn: () => void) { listeners.set(name, fn) },
    removeEventListener(name: string, fn: () => void) { if (listeners.get(name) === fn) listeners.delete(name) },
  }
  let hooks!: { onInit(): void; dispose(): void }
  registerBodycamModule({ scene, register: (h: typeof hooks) => { hooks = h } } as unknown as Parameters<typeof registerBodycamModule>[0])
  hooks.onInit()
  const a = hall(), b = hall()
  const first = a.children[0].material, second = b.children[0].material
  const compile = first.onBeforeCompile, key = first.customProgramCacheKey
  const nextCompile = second.onBeforeCompile, nextKey = second.customProgramCacheKey
  scene.children.push(a)
  listeners.get('childadded')!()
  assert.ok(first.needsUpdate)
  assert.match(first.customProgramCacheKey(), /^asylum-floor\|entry-parquet/)
  const shader = { fragmentShader: '', uniforms: { rings: {} } }
  first.onBeforeCompile(shader, renderer)
  assert.equal(shader.fragmentShader, patched)
  assert.equal(shader.uniforms.rings, mirror.rings)
  scene.children.push(b)
  listeners.get('childadded')!()
  first.needsUpdate = false
  scene.children.shift()
  listeners.get('childremoved')!()
  assert.equal(first.onBeforeCompile, compile)
  assert.equal(first.customProgramCacheKey, key)
  assert.ok(first.needsUpdate)
  assert.notEqual(second.onBeforeCompile, nextCompile)
  hooks.dispose()
  hooks.dispose()
  assert.equal(listeners.size, 0)
  assert.equal(second.onBeforeCompile, nextCompile)
  assert.equal(second.customProgramCacheKey, nextKey)
}
