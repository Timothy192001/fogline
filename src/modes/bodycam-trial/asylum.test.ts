import {
  asylumClear, asylumFloor, asylumRandom, bodyRadius, galleryY, moveAsylum, stair,
} from './asylumLayout.ts'
import { surfaceMaps, type Finish } from './asylumSurface.ts'

function check(ok: boolean, message: string) {
  if (!ok) throw new Error(message)
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6
const origin = { x: 0, y: 0, z: 0 }
const a = asylumRandom(7), b = asylumRandom(7), c = asylumRandom(8)
for (let i = 0; i < 512; i++) {
  const value = a()
  check(value >= 0 && value < 1 && value === b() && value !== c(), 'repeatable independent unit random streams')
}

check(asylumClear(0, 0, 0), 'player spawn unobstructed')
check(asylumFloor(0, 0, -11) === 0 && asylumFloor(0, galleryY, -11) === galleryY, 'bridge above hall')
check(asylumFloor(0, galleryY, -4) === undefined, 'open atrium')
check(asylumFloor(20, 0, -4) === undefined, 'outside footprint')
check(!asylumClear(-2, 0, -2) && !asylumClear(1, 0, -5.8), 'counter and support posts block the player')
check(!asylumClear(1.2, 0, -12) && asylumClear(0, 0, -12), 'open central gate')
check(!asylumClear(2.7, 0, -6) && asylumClear(2.45, galleryY, -6), 'bench only on ground floor')

const north = moveAsylum(origin, 0, -50)
check(north.z >= -23 + bodyRadius && north.z < -22.5, 'pass through both gates but stop at glass doors')
const south = moveAsylum(north, 0, 60)
check(south.z <= 12 - bodyRadius && south.z > 11.5, 'return through reception and reach south end')
const slide = moveAsylum({ x: 0, y: 0, z: -19 }, -4, -2)
check(close(slide.z, -21) && slide.x > -1.6 + bodyRadius - 1e-6, 'slide along corridor')
check(moveAsylum({ ...origin, z: -4 }, -10, 0).x > -1.85, 'no tunnelling through desk')
check(moveAsylum({ ...origin, z: -4 }, 10, 0).x < 3, 'no shortcut through stair wall')

let p = moveAsylum(origin, 4.2, 0)
check(close(p.x, 4.2), 'access stairs from spawn')
p = moveAsylum(p, 0, stair.bottom)
for (let i = 1; i <= stair.steps; i++) {
  p = moveAsylum(p, 0, (stair.top - stair.bottom) / stair.steps)
  check(close(p.y, galleryY * i / stair.steps), 'tread ' + i)
}
p = moveAsylum(p, 0, -1)
p = moveAsylum(p, -2.4, 0)
check(close(p.x, 1.8) && close(p.y, galleryY), 'walk onto gallery')
const rail = moveAsylum(p, -4, 0)
check(rail.x >= 1 + bodyRadius && rail.x < 1.45, 'side railing')
const bridge = moveAsylum(moveAsylum(p, 0, -2), -4, 0)
check(close(bridge.x, -2.2) && moveAsylum(bridge, 0, 5).z < -9.6, 'north overlook')
const rear = moveAsylum(moveAsylum(p, 0, 11.5), -4, 0)
check(close(rear.x, -2.2) && moveAsylum(rear, 0, -6).z > 2, 'south overlook')
p = moveAsylum(p, 2.4, 0)
p = moveAsylum(p, 0, 8.6)
p = moveAsylum(p, -4.2, 0)
check(close(p.x, 0) && close(p.z, 0) && p.y === 0, 'return downstairs to spawn')

// Small CPU-only samples. The normal alpha channel stores linear roughness.
function sample(kind: Finish) {
  const { albedo, normal } = surfaceMaps(kind, 128)
  let count = 0, rough = 0, relief = 0, lo = 255, hi = 0
  for (let i = 0; i < albedo.length; i += 4) {
    if (albedo[i + 3] === 0) continue
    count++
    rough += normal[i + 3]
    lo = Math.min(lo, albedo[i])
    hi = Math.max(hi, albedo[i])
    relief += Math.abs(128 - normal[i])
    const length = Math.hypot(normal[i] - 128, normal[i + 1] - 128, normal[i + 2] - 128)
    check(Math.abs(length - 127) < 1 && normal[i + 2] > 128, 'unit tangent-space normal')
  }
  check(hi - lo > 15 && relief / count > 0.5, 'visible variation in ' + kind)
  return { coverage: count / (128 * 128), rough: rough / (255 * count) }
}
for (const dry of ['paper', 'tile', 'parquet', 'stone'] as const) {
  const s = sample(dry)
  check(s.coverage === 1 && s.rough > 0.3, 'continuous dry ' + dry)
}
for (const wet of ['water', 'blood'] as const) {
  const s = sample(wet)
  check(s.coverage > 0.08 && s.coverage < 0.5 && s.rough < 0.21, 'localized gloss ' + wet)
}
