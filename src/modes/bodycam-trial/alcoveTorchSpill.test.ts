import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOORS, HALL } from './asylum.ts'
import {
  ALCOVE, SPILL_TAG, SPOT_LINE, SpillHooks, alcoveSpillGlsl, alcoveVisibility, faceLight, inAlcove, leafLight,
  patchFragment, spillWanted, torchUniforms, unshadowedTier, type Vec3,
} from './alcoveTorchSpill.ts'

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)

// The geometry follows the one ajar, unboarded door on the left wall.
const door = DOORS.find(d => d.side < 0 && d.ajar > 0 && !d.boarded)!
const [hallFace, roomFace] = ALCOVE.faces
near(hallFace.centre, door.at)
near(roomFace.half, door.width / 2)
near(roomFace.lintel, door.height)
near(roomFace.x, -(HALL.wall + 0.12))
assert.ok(hallFace.x > -HALL.wall && hallFace.half < roomFace.half && hallFace.lintel < roomFace.lintel)
// Leaf hinged on the far jamb and swung into the ward, as asylum.ts places it.
near(ALCOVE.leaf.hinge[1], door.at - door.width / 2)
near(Math.hypot(...ALCOVE.leaf.along), 1)
assert.ok(ALCOVE.leaf.along[0] < -0.8 && ALCOVE.leaf.along[1] > 0, 'leaf swings into the room toward the hall')

// Surfaces the ward owns, and some it does not.
const BED_RAIL: Vec3 = [-3.62, 0.8, -3.75]
const BED_HEAD: Vec3 = [-4.1, 0.95, -3.3]
const BACK_WALL: Vec3 = [-4.69, 1.2, -3.9]
assert.ok(inAlcove(BED_RAIL) && inAlcove(BED_HEAD) && inAlcove(BACK_WALL))
assert.ok(!inAlcove([-2.25, 1.2, -3.0]), 'hall face of the left wall')
assert.ok(!inAlcove([-2.3, 1.2, -3.42]), 'the reveal belongs to the doorway')
assert.ok(!inAlcove([-1.0, 1.35, -3.9]), 'the partner stands in the hall')

// Through the gap: full light.
near(alcoveVisibility([-1.0, 1.35, -3.6], [-3.9, 0.8, -4.0]), 1)
near(alcoveVisibility([-1.0, 1.35, -3.9], BACK_WALL), 1)
// Through plaster: none, from up the hall and from down it.
assert.equal(alcoveVisibility([-1.0, 1.3, -1.0], [-3.9, 0.8, -4.2]), 0)
assert.equal(alcoveVisibility([-1.2, 1.3, -6.4], BACK_WALL), 0)
assert.equal(alcoveVisibility([1.5, 1.4, 1.0], BED_HEAD), 0)
// Above the lintel: the ward ceiling corner from a torch close to the wall.
assert.equal(alcoveVisibility([-1.6, 1.5, -3.9], [-2.9, 3.3, -3.9]), 0)
assert.equal(faceLight([-1.6, 1.5, -3.9], [-2.9, 3.3, -3.9], hallFace), 0)
// Low enough to pass under it.
near(alcoveVisibility([-1.6, 1.5, -3.9], [-2.9, 1.9, -3.9]), 1)

// The swung leaf shades the far side of the bed from a torch up the hall.
assert.equal(leafLight([-1.0, 1.35, -3.0], [-3.9, 0.8, -4.5]), 0)
assert.equal(alcoveVisibility([-1.0, 1.35, -3.0], [-3.9, 0.8, -4.5]), 0)
// Over its top edge it does not.
near(leafLight([-1.0, 2.9, -3.0], [-3.9, 2.8, -4.5]), 1)
// Rays that never reach the leaf's plane between the ends are untouched.
near(leafLight([-1.0, 1.35, -3.9], BACK_WALL), 1)

// Anything without an end in the ward is not this module's business: the
// hall stays lit exactly as before, whatever the segment does.
for (const [torch, point] of [
  [[-1.0, 1.35, -3.0], [-2.25, 1.2, -1.5]],
  [[1.2, 1.4, 2.0], [-2.25, 0.4, -6.5]],
  [[-1.0, 1.35, -3.9], [0.4, 0.0, -7.9]],
] as [Vec3, Vec3][]) assert.equal(alcoveVisibility(torch, point), 1)
// Both ends inside: no face is crossed.
near(alcoveVisibility([-3.0, 1.3, -3.2], BACK_WALL), 1)
// Symmetric: a torch carried into the ward cannot light the hall through plaster.
assert.equal(alcoveVisibility([-3.6, 1.3, -3.1], [-2.25, 1.2, -1.4]), 0)
near(alcoveVisibility([-3.6, 1.3, -3.9], [-1.2, 0, -3.9]), 1)

// Soft edge: narrow, monotone, and centred on the jamb's projection.
{
  // A little up the hall, so the near jamb's shadow falls on the back wall.
  const torch: Vec3 = [-1.0, 1.35, -3.3]
  const at = (z: number) => alcoveVisibility(torch, [-4.69, 1.2, z])
  // Project the near jamb (the architrave, binding on this side) through to
  // the back wall: z on the wall where the shadow line falls.
  const s = (torch[0] - hallFace.x) / (torch[0] + 4.69)
  const jamb = hallFace.centre + hallFace.half
  const edge = torch[2] + (jamb - torch[2]) / s
  near(at(edge), 0.5, 0.02)
  assert.ok(at(edge - 0.08) > 0.99 && at(edge + 0.08) < 0.01, 'penumbra under 16 cm at the back wall')
  let previous = 1
  for (let z = edge - 0.1; z < edge + 0.1; z += 0.002) {
    const v = at(z)
    assert.ok(v <= previous + 1e-9, 'light falls off monotonically across the jamb')
    previous = v
  }
}
// The lintel edge too, on the back wall, from across the hall (nearer the
// wall the shadow line climbs past the ward ceiling).
{
  const torch: Vec3 = [1.5, 1.35, -3.9]
  let first = -1, last = -1
  for (let y = 1.5; y < 3.5; y += 0.005) {
    const v = alcoveVisibility(torch, [-4.69, y, -3.9])
    if (first < 0 && v < 0.99) first = y
    if (last < 0 && v < 0.01) last = y
  }
  assert.ok(first > 2.4 && last > first && last - first < 0.2, `lintel shadow line ${first}..${last}`)
}

// A sideways sweep past the doorway (reference c_016): the bed rail catches
// one moving strip of light through the gap and loses it behind each wall.
{
  const samples: number[] = []
  for (let z = -1.5; z >= -6.5; z -= 0.01) samples.push(alcoveVisibility([-1.1, 1.35, z], BED_RAIL))
  const lit = samples.map(v => v > 0.5)
  const rises = lit.filter((l, i) => i && l && !lit[i - 1]).length
  const falls = lit.filter((l, i) => i && !l && lit[i - 1]).length
  assert.equal(rises, 1)
  assert.equal(falls, 1)
  assert.equal(samples[0], 0)
  assert.equal(samples[samples.length - 1], 0)
  const span = lit.filter(Boolean).length * 0.01
  assert.ok(span > 0.8 && span < 3, `strip lasts ${span} m of travel`)
  // No step bigger than the soft edge allows in one centimetre of travel.
  for (let i = 1; i < samples.length; i++) assert.ok(Math.abs(samples[i] - samples[i - 1]) < 0.5)
}

// Lifecycle decisions. A missing partner, a missing hall or a shadow-mapped
// torch all mean the original hooks.
assert.equal(unshadowedTier('auto'), true)
assert.equal(unshadowedTier('low'), true)
assert.equal(unshadowedTier('medium'), false)
assert.equal(unshadowedTier('high'), false)
assert.equal(spillWanted({ hall: true, torch: true, shadowed: false }), true)
assert.equal(spillWanted({ hall: true, torch: false, shadowed: false }), false)
assert.equal(spillWanted({ hall: false, torch: true, shadowed: false }), false)
assert.equal(spillWanted({ hall: true, torch: true, shadowed: true }), false)

// Uniforms carry three's convention: direction = position - target.
{
  const u = torchUniforms([1, 2, 3], [1, 2, 5], 11)!
  assert.deepEqual([...u.torch], [1, 2, 3, 1])
  assert.deepEqual([...u.aim], [0, 0, -1, 11])
  assert.equal(torchUniforms([1, 2, 3], [1, 2, 3], 11), null)
  assert.equal(torchUniforms([NaN, 2, 3], [1, 2, 5], 11), null)
}

// Shader patch. The real three chunk must still have the spot line once.
const realChunk = readFileSync('node_modules/three/src/renderers/shaders/ShaderChunk/lights_fragment_begin.glsl.js', 'utf8')
assert.equal(realChunk.split(SPOT_LINE).length - 1, 1, 'three still computes each spot with getSpotLightInfo')
const chunk = `// spots\nfor ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {\n\t\t${SPOT_LINE}\n\t\tRE_Direct();\n}`
const fragment = '#include <common>\n#include <lights_pars_begin>\nvoid main() {\n#include <lights_fragment_begin>\n}'
{
  const out = patchFragment(fragment, chunk)!
  assert.ok(out)
  assert.ok(!out.includes('#include <lights_fragment_begin>'), 'the chunk is expanded in place')
  assert.ok(out.includes('#include <lights_pars_begin>'), 'three still declares the light structs')
  const mask = out.indexOf('directLight.color *= alcoveTorchLight( spotLight, geometryPosition );')
  assert.ok(mask > out.indexOf(SPOT_LINE) && mask < out.indexOf('RE_Direct'), 'masked before the BRDF')
  assert.ok(out.indexOf('float alcoveTorchLight') > out.indexOf('#include <lights_pars_begin>'))
  assert.ok(out.indexOf('float alcoveTorchLight') < out.indexOf('void main'))
  // Unknown layouts are left alone rather than half patched.
  assert.equal(patchFragment(fragment, '// no spots'), null)
  assert.equal(patchFragment('void main() {}', chunk), null)
  assert.equal(patchFragment(fragment + fragment, chunk), null)
}
// The GLSL carries the same numbers as the reference test.
{
  const glsl = alcoveSpillGlsl()
  for (const face of ALCOVE.faces) assert.ok(glsl.includes(`${face.x}, ${face.centre}, ${face.half}, ${face.lintel}`))
  assert.ok(glsl.includes(String(ALCOVE.leaf.length)) && glsl.includes(String(ALCOVE.edge.lens)))
  assert.equal((glsl.match(/#if NUM_SPOT_LIGHTS > 0/g) ?? []).length, 1)
  assert.equal((glsl.match(/#endif/g) ?? []).length, 1)
  // Floats only where GLSL ES wants floats.
  assert.ok(!/alcoveFace\(torch, p, -?\d+,/.test(glsl))
}

// Hooks: install, compile, restore. Material stand-ins with three's shape.
interface Shader { fragmentShader: string; uniforms: Record<string, unknown> }
class Proto {
  version = 0
  set needsUpdate(value: boolean) { if (value) this.version++ }
  onBeforeCompile(_shader: Shader, _renderer: unknown) {}
  customProgramCacheKey(): string { return this.onBeforeCompile.toString() }
}
type Fake = Proto & { name: string }
const uniforms = { alcoveTorch: { value: 'torch' }, alcoveTorchAim: { value: 'aim' } }
let misses = 0
const hooks = new SpillHooks<Shader, unknown, Fake>(source => patchFragment(source, chunk), uniforms, () => misses++)
const compile = (m: Fake) => {
  const shader: Shader = { fragmentShader: fragment, uniforms: {} }
  m.onBeforeCompile(shader, null)
  return shader
}
{
  // An asylum surface: own hook and own key, e.g. the plaster.
  const wall = Object.assign(new Proto(), { name: 'wall' })
  const ownHook = (shader: Shader) => { shader.uniforms.decay = 1 }
  const ownKey = () => 'bodycam-asylum-wall'
  wall.onBeforeCompile = ownHook
  wall.customProgramCacheKey = ownKey
  // A plain one (the iron): prototype key, own hook.
  const iron = Object.assign(new Proto(), { name: 'iron' })
  const ironHook = (shader: Shader) => { shader.fragmentShader = shader.fragmentShader.replace('<common>', '<common> ') }
  iron.onBeforeCompile = ironHook
  const ironKey = iron.customProgramCacheKey()

  hooks.install(wall)
  hooks.install(iron)
  hooks.install(iron) // idempotent
  assert.equal(hooks.size, 2)
  assert.equal(wall.version, 1)
  assert.equal(wall.customProgramCacheKey(), `bodycam-asylum-wall|${SPILL_TAG}`)
  assert.equal(iron.customProgramCacheKey(), `${ironKey}|${SPILL_TAG}`)
  const lit = compile(wall)
  assert.equal(lit.uniforms.decay, 1, 'the original hook still runs first')
  assert.equal(lit.uniforms.alcoveTorch, uniforms.alcoveTorch, 'shared uniform objects, set live')
  assert.ok(lit.fragmentShader.includes('alcoveTorchLight( spotLight'))
  assert.ok(compile(iron).fragmentShader.includes('<common> '))

  // Another material calling the iron hook for itself is not patched.
  const casing = Object.assign(new Proto(), { name: 'casing' })
  const borrowed: Shader = { fragmentShader: fragment, uniforms: {} }
  iron.onBeforeCompile.call(casing, borrowed, null)
  assert.ok(!borrowed.fragmentShader.includes('alcoveTorch'))
  assert.ok(borrowed.fragmentShader.includes('<common> '))

  // The partner leaves: everything is put back as it was, by identity.
  hooks.restoreAll()
  assert.equal(hooks.size, 0)
  assert.equal(wall.onBeforeCompile, ownHook)
  assert.equal(wall.customProgramCacheKey, ownKey)
  assert.equal(iron.onBeforeCompile, ironHook)
  assert.ok(!Object.prototype.hasOwnProperty.call(iron, 'customProgramCacheKey'), 'prototype key restored')
  assert.equal(iron.customProgramCacheKey(), ironKey)
  assert.equal(wall.version, 2, 'recompiled without the mask')
  assert.ok(!compile(wall).fragmentShader.includes('alcoveTorch'))
  hooks.restoreAll() // idempotent
  assert.equal(wall.version, 2)

  // A material with no own hook at all comes back to the prototype's.
  const bare = Object.assign(new Proto(), { name: 'bare' })
  hooks.install(bare)
  assert.ok(Object.prototype.hasOwnProperty.call(bare, 'onBeforeCompile'))
  hooks.restore(bare)
  assert.ok(!Object.prototype.hasOwnProperty.call(bare, 'onBeforeCompile'))
  assert.equal(bare.onBeforeCompile, Proto.prototype.onBeforeCompile)

  // Somebody wraps on top while the mask is in: theirs survives the
  // restore and ours stops patching inside their chain.
  hooks.install(wall)
  const mine = wall.onBeforeCompile
  const theirs = (shader: Shader, renderer: unknown) => {
    mine.call(wall, shader, renderer)
    shader.fragmentShader += '\n// theirs'
  }
  wall.onBeforeCompile = theirs
  hooks.restore(wall)
  assert.equal(wall.onBeforeCompile, theirs)
  const after = compile(wall)
  assert.ok(after.fragmentShader.includes('// theirs') && !after.fragmentShader.includes('alcoveTorch'))
  assert.equal(after.uniforms.decay, 1)
  assert.equal(wall.customProgramCacheKey(), 'bodycam-asylum-wall')
  assert.equal(misses, 0)
}
{
  // A three upgrade that moves the spot line: no patch, one report, no throw.
  const moved = new SpillHooks<Shader, unknown, Fake>(source => patchFragment(source, '// moved'), uniforms, () => misses++)
  const m = Object.assign(new Proto(), { name: 'm' })
  moved.install(m)
  const shader = compile(m)
  assert.equal(shader.fragmentShader, fragment)
  assert.deepEqual(shader.uniforms, {})
  assert.equal(misses, 1)
}

console.log('alcoveTorchSpill tests passed')
