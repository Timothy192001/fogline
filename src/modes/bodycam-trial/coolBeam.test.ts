import assert from 'node:assert/strict'
import { COOL_BEAM, luminance, recolour, type RGB } from './coolBeam.ts'
import { registerBodycamModule } from './modules/coolBeam.ts'
import { registerBodycamModule as balanceShadows } from './modules/shadowBalance.ts'
import { BODYCAM_POSTFX } from './postfx.ts'
import { registerModules, type BodycamContext } from './registry.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const linear = (byte: number) => ((byte / 255 + 0.055) / 1.055) ** 2.4
const lit = (light: RGB, surface: RGB, level = 1): RGB =>
  [light[0] * surface[0] * level, light[1] * surface[1] * level, light[2] * surface[2] * level]

const STOCK: RGB = [linear(0xe4), linear(0xef), 1] // the lighting module's own
const TUNGSTEN: RGB = [1, linear(0xbf), linear(0x78)] // the wall lamps
const PLASTER: RGB = [0.17, 0.15, 0.105] // as in bounce.ts

// The same brightness, whatever it replaces, and the hue it was asked for.
for (const from of [STOCK, TUNGSTEN, [0.2, 0.2, 0.2]] as RGB[]) {
  const to = recolour(from)
  near(luminance(to), luminance(from))
  near(to[0] / to[2], COOL_BEAM[0] / COOL_BEAM[2])
  near(to[1] / to[2], COOL_BEAM[1] / COOL_BEAM[2])
}
assert.deepEqual(recolour([0, 0, 0]), [0, 0, 0])

// Stand-ins for the scene's own light and colour.
class Color {
  r: number; g: number; b: number
  constructor(rgb: RGB) { [this.r, this.g, this.b] = rgb }
  clone() { return new Color(this.rgb) }
  copy(c: Color) { return this.setRGB(...c.rgb) }
  setRGB(r: number, g: number, b: number) { Object.assign(this, { r, g, b }); return this }
  get rgb(): RGB { return [this.r, this.g, this.b] }
}
const lamp = { name: 'Wall lamp', color: new Color(TUNGSTEN) }
const beam = { name: 'Body flashlight', color: new Color(STOCK) }
const session = (lights: object[], camera?: object) => registerModules({ state: { lights, camera } } as unknown as BodycamContext, '', {
  './modules/coolBeam.ts': { registerBodycamModule },
  './modules/shadowBalance.ts': { registerBodycamModule: balanceShadows },
}, (path, error) => { throw new Error(`${path}: ${error}`) })

const trial = session([lamp, beam])
trial.init()
assert.deepEqual(beam.color.rgb, recolour(STOCK))
assert.deepEqual(lamp.color.rgb, TUNGSTEN)

// What the finish shader leaves of it, from highlight compression to the grade.
function graded(colour: RGB): RGB {
  const fx = BODYCAM_POSTFX
  const c = colour.map(v => 1 - Math.exp(-v * fx.exposure * (1 + fx.highlightGain * v * fx.exposure))) as unknown as RGB
  const y = luminance(c)
  const t = Math.min(1, Math.max(0, (y - 0.04) / 0.44)), fade = t * t * (3 - 2 * t)
  return c.map((v, i) => (y + (v - y) * fx.saturation) * (fx.midGain[i] * (1 - fade) + fade)) as unknown as RGB
}
// Yellow plaster used to turn the beam yellow. It now records cool at every
// brightness, but stays short of blue. Tungsten on the same wall stays warm.
for (const level of [0.5, 1, 2, 4]) {
  const before = graded(lit(STOCK, PLASTER, level))
  const [r, g, b] = graded(lit(beam.color.rgb, PLASTER, level))
  const warm = graded(lit(lamp.color.rgb, PLASTER, level))
  assert.ok(before[2] < before[0], `stock beam at ${level}`)
  assert.ok(b > r && b / r < 1.35, `${r}, ${g}, ${b} at ${level}`)
  assert.ok(g < 1.15 * Math.max(r, b), `green at ${level}`)
  assert.ok(warm[0] > 1.3 * warm[2], `tungsten at ${level}`)
}

// Left as it was found, and harmless where there is no flashlight.
trial.dispose()
trial.dispose()
assert.deepEqual(beam.color.rgb, STOCK)
const bare = session([lamp])
bare.init()
bare.render(() => {})
bare.dispose()
assert.deepEqual(lamp.color.rgb, TUNGSTEN)

// Read the live world-space up axis at draw time, including a bank and a
// straight-up view where world up would coincide with the beam direction.
class Axis {
  xyz = [0, 1, 0]
  clone() { return new Axis().copy(this) }
  copy(axis: Axis) { this.xyz = [...axis.xyz]; return this }
  setFromMatrixColumn(matrix: number[], column: number) {
    this.xyz = matrix.slice(4 * column, 4 * column + 3)
    return this
  }
  normalize() {
    const length = Math.hypot(...this.xyz)
    this.xyz = this.xyz.map(n => n / length)
    return this
  }
}
const up = new Axis(), partnerUp = new Axis()
const camera = { matrixWorld: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 2, 1, 3, 1] }
const mounted = session([
  { ...lamp, name: 'Partner torch', shadow: { camera: { up: partnerUp } } },
  { ...beam, shadow: { camera: { up } } },
], camera)
mounted.init()
mounted.render(() => assert.deepEqual(up.xyz, [-1, 0, 0]))
camera.matrixWorld = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 2, 1, 3, 1]
mounted.render(() => assert.deepEqual(up.xyz, [0, 0, 1]))
assert.deepEqual(partnerUp.xyz, [0, 1, 0])
mounted.dispose()
assert.deepEqual(up.xyz, [0, 1, 0])
console.log('Bodycam cool beam tests passed')
