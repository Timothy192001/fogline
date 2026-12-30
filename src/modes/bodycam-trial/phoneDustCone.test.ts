import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generator } from './asylum.ts'
import { CHEST_CAMERA } from './cameraMotion.ts'
import { dustPool, FLASHLIGHT, lightingBudget } from './lighting.ts'
import { DUST_RADIUS, installDustCone, patchDustVertex } from './modules/phoneDustCone.ts'

// Exercise the actual lighting strings without loading the renderer.
const source = readFileSync(new URL('./modules/lighting.ts', import.meta.url).pathname, 'utf8')
function shader(text: string, marker: string) {
  const start = text.indexOf(marker)
  assert.ok(start >= 0, marker)
  return text.slice(start).split('`')[1]
}
const points = source.slice(source.indexOf('const dust = new THREE.Points'))
const vertex = shader(points, 'vertexShader:')
const fragment = shader(points, 'fragmentShader:').replace('${scattering}', shader(source, 'const scattering ='))
const clip = 'if (brightness <= 0.0) gl_Position'
const material = { vertexShader: vertex, fragmentShader: fragment, needsUpdate: false }
const restore = installDustCone(material)
assert.ok(restore && material.needsUpdate)
const patched = material.vertexShader
assert.equal(material.fragmentShader, fragment)
assert.ok(patched.includes('vec2 dustOffset = 2.0 * lightCoord.xy - lightCoord.ww;'))
assert.ok(patched.includes(`float dustRadius = ${DUST_RADIUS} * lightCoord.w;`))
assert.ok(patched.includes('if (dot(dustOffset, dustOffset) > dustRadius * dustRadius) brightness = 0.0;'))
assert.equal(patched.replace(/vec2 dustOffset[^{}]*?brightness = 0\.0;\s*/, ''), vertex)
material.needsUpdate = false
assert.equal(installDustCone(material), undefined)
assert.equal(material.needsUpdate, false)
restore!()
assert.equal(material.vertexShader, vertex)
assert.ok(material.needsUpdate)
material.needsUpdate = false
restore!()
assert.equal(material.needsUpdate, false)
const undo = installDustCone(material)
material.vertexShader = 'another module took ownership'
undo!()
assert.equal(material.vertexShader, 'another module took ownership')

// The optional partner variant already evaluates its own visibility once
// per mote. Its clip and its independent warm contribution must survive.
const warmVertex = 'varying vec3 warm;\n' + vertex
  .replace('gl_PointSize =', 'warm = torchTint * glint * handTorch(world);\n gl_PointSize =')
  .replace(clip, 'if (brightness <= 0.0 && warm.r <= 0.0) gl_Position')
const warmFragment = fragment
  .replace('varying float brightness;', 'varying vec3 warm; varying float brightness;')
  .replace(/gl_FragColor = [^;]+;/, `vec3 light = warm;
    if (brightness > 0.0) light += vec3(0.88, 0.94, 1.0) * brightness * visibility();
    gl_FragColor = vec4(light * b * b, 1.0);`)
const warmPatched = patchDustVertex(warmVertex, warmFragment)
assert.equal(warmPatched?.replace(/vec2 dustOffset[^{}]*?brightness = 0\.0;\s*/, ''), warmVertex)
assert.ok(warmPatched!.indexOf('dustOffset') > warmPatched!.indexOf('handTorch(world)'))
assert.equal(patchDustVertex(vertex, warmFragment), null)
assert.equal(patchDustVertex(warmVertex, fragment), null)
assert.equal(patchDustVertex(vertex.replace(clip, 'gl_Position'), fragment), null)
assert.equal(patchDustVertex(vertex.replace('lightMatrix * world', 'world'), fragment), null)
assert.equal(patchDustVertex(vertex, fragment.replace('1.0, r', '1.2, r')), null)
assert.equal(patchDustVertex(vertex, fragment.replace('brightness * visibility()', 'brightness')), null)
assert.equal(patchDustVertex(shader(source, 'vertexShader:'), fragment), null) // haze

const f = Math.fround
// Float32 mirror of the inserted GLSL. Compare with the original, divided
// coordinates independently, without squaring or rounding the reference.
function outside(x: number, y: number, w: number) {
  const dx = f(2 * f(x) - f(w)), dy = f(2 * f(y) - f(w))
  const radius = f(f(DUST_RADIUS) * f(w))
  return f(f(dx * dx) + f(dy * dy)) > f(radius * radius)
}

for (const w of [0.22001, 0.8, 1.6, 4.99]) {
  for (let i = 0; i < 64; i++) {
    const a = Math.PI * i / 32
    for (const r of [0, 0.1, 0.999999, 1, 1.002, 1.006, 1.2]) {
      assert.equal(outside(w * (1 + r * Math.cos(a)) / 2, w * (1 + r * Math.sin(a)) / 2, w), r >= 1.006)
    }
  }
}
assert.ok(outside(0.9, 0.9, 1), 'dark corner inside the shadow square')

function smooth(low: number, high: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

const width = FLASHLIGHT.dustWidth
const wrap = (x: number) => x - width * Math.floor(x / width + 0.5)
const halfHeight = Math.tan(CHEST_CAMERA.fov * Math.PI / 360)
const halfWidth = halfHeight * 844 / 390

// Two seconds from the left sconce to the bars. Advect the real seeded
// pool through the view, with the beam lagging the turn. Count point-frame
// pairs, excluding the original fade/near rejects and offscreen centres.
function sweep(quality: string, partner: boolean) {
  const pool = dustPool(lightingBudget(quality).motes)
  const random = generator(0xc033)
  let candidates = 0, removed = 0, lost = 0, lit = 0, fringe = 0, warmOnly = 0
  for (let frame = 0; frame <= 120; frame++) {
    const time = frame / 60
    const yaw = 0.8 * (1 - smooth(0, 2, time))
    const lag = 0.8 * (1 - smooth(0, 2, time - 0.05)) - yaw + 0.029
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    for (let i = 0; i < pool.length; i += 4) {
      const phase = pool[i + 3]
      const t = time * (0.28 + phase * 0.4) + phase * 139
      const dx = wrap(pool[i] + 0.036 * time + 0.08 * Math.sin(t))
      const dy = wrap(pool[i + 1] - (0.013 + 0.017 * phase) * time + 0.08 * Math.cos(t * 0.83) - 1.46)
      const dz = wrap(pool[i + 2] + 0.009 * time + 0.08 * Math.sin(t * 0.72) + 3.6)
      const side = cos * dx - sin * dz, forward = -sin * dx - cos * dz
      if (forward < 0.035 || Math.abs(side) > forward * halfWidth || Math.abs(dy) > forward * halfHeight) continue
      const fade = 1 - smooth(width * 0.36, width * 0.5, Math.hypot(dx, dy, dz))
      if (fade === 0) continue

      // Homogeneous shadow coordinates after Three's bias to [0,1].
      const u = side - 0.145, v = forward - 0.24
      const w = v * Math.cos(lag) - u * Math.sin(lag)
      const x = (w + (u * Math.cos(lag) + v * Math.sin(lag)) / Math.tan(FLASHLIGHT.angle)) / 2
      const y = (w + (dy + 0.21) / Math.tan(FLASHLIGHT.angle)) / 2
      const glint = fade * (0.07 + 0.48 * phase * phase) * (0.76 + 0.24 * Math.sin(t * 3))
      const brightness = glint * smooth(0.22, 0.8, w)
      // A second, narrower torch crossing the body beam from the left.
      const torchZ = forward - 0.85
      const torchR = Math.hypot(side + 0.85 - torchZ * 0.35 * Math.sin(3 * time), dy + 0.25)
      const warm = partner && torchZ > 0.14 ? glint * smooth(0.14, 0.55, torchZ) *
        (1 - smooth(0.08, 1, torchR / (torchZ * Math.tan(0.31)))) : 0
      if (brightness <= 0 && warm <= 0) continue
      candidates++

      const r = Math.hypot(x / w * 2 - 1, y / w * 2 - 1)
      const z = FLASHLIGHT.range * (w - 0.12) / (FLASHLIGHT.range - 0.12)
      const depth = random() < 0.2 ? random() : 1
      const visibility = z / w <= depth ? 1 - smooth(0.10, 1, r) : 0
      const body = brightness * visibility
      if (body > 0 || warm > 0) lit++
      if (body > 0 && r > 0.98) fringe++
      if (body === 0 && warm > 0 && r > DUST_RADIUS) warmOnly++
      const next = outside(x, y, w) ? 0 : brightness
      if (next <= 0 && warm <= 0) removed++
      if (next * visibility !== body || ((body > 0 || warm > 0) && next <= 0 && warm <= 0)) lost++
    }
  }
  assert.ok(fringe > 0 && (!partner || warmOnly > 0))
  assert.ok(removed > candidates / 2 && removed <= candidates - lit)
  assert.equal(lost, 0)
  console.log(`Dust ${quality}${partner ? ' + partner' : ''}: ${removed}/${candidates} in-view points removed as invisible, ` +
    `${lost}/${lit} lit points lost (${fringe} fringe, ${warmOnly} partner-only outside cone).`)
}

for (const quality of ['low', 'auto']) {
  sweep(quality, false)
  sweep(quality, true)
}
