import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PUDDLES } from './puddles.ts'
import { PUDDLE_MASK, addWaterLight, waterUniforms } from './waterLight.ts'

const read = (path: string) => readFileSync(path, 'utf8') // from the project root, like the other tests
const count = (text: string, part: string) => text.split(part).length - 1

// Nothing is lit before there is a lamp, or on Low, where the module stays out.
const uniforms = waterUniforms()
assert.deepEqual(uniforms.lampPower.value, [0, 0, 0])
assert.equal(uniforms.waterRings.value.length, 4 * PUDDLES.rings)
assert.notEqual(waterUniforms().lampPower.value, uniforms.lampPower.value, 'a second visit starts afresh')

// The light has to leave from where the floor shows water.
const materials = read('src/modes/bodycam-trial/asylumMaterials.ts')
assert.ok(materials.includes(`float water = ${PUDDLE_MASK};`), 'the floor and its light disagree about the puddles')

// A Three update that moves these hooks would drop the light without an error.
const source = read('node_modules/three/src/renderers/shaders/ShaderLib/meshphysical.glsl.js')
const [vertexShader, fragmentShader] = [/export const vertex = [^`]*`([^`]*)`/, /export const fragment = [^`]*`([^`]*)`/]
  .map(part => source.match(part)![1])
const shader = { uniforms: {} as Record<string, unknown>, vertexShader, fragmentShader }
addWaterLight(shader, uniforms)
assert.equal(count(shader.vertexShader, 'varying vec3 vWaterAt;'), 1)
assert.equal(count(shader.vertexShader, 'vWaterAt = '), 1)
assert.equal(count(shader.fragmentShader, 'vec3 waterLight('), 1)
assert.equal(count(shader.fragmentShader, 'totalEmissiveRadiance += '), 1)
const at = (part: string) => shader.fragmentShader.indexOf(part)
assert.ok(at('#include <packing>') < at('vec3 waterLight('), 'it reads the packed shadow map')
assert.ok(at('#include <normal_fragment_maps>') < at('totalEmissiveRadiance += '), 'it needs the finished normal')

// Every uniform it declares is supplied, by the same object the module updates.
const declared = [...shader.fragmentShader.slice(at('varying vec3 vWaterAt;'), at('vec3 waterLight(')).matchAll(/uniform \w+ ([^;]+);/g)]
  .flatMap(match => match[1].split(',').map(name => name.trim().replace(/\[.*/, '')))
assert.deepEqual(declared.sort(), Object.keys(uniforms).sort())
for (const [name, value] of Object.entries(uniforms)) assert.equal(shader.uniforms[name], value)
console.log('water light: ok')
