import assert from 'node:assert/strict'
import { DOORS, HALL, buildAsylum, generator, type Surface } from './asylum.ts'
import { DAMAGE, kindOf, plough } from './impacts.ts'
import { buildSightRanges, createRuns, type Runs, type SightRanges, type Vec3 } from './phoneSight.ts'
import {
  PROBE_JOIN_GAP, SCAR_PROBE, fullScanTriangles, groupsInIndexOrder, isScarProbe, phoneScarFitEnabled, probeWindows,
} from './phoneScarFit.ts'

// --- a faithful copy of three's indexed mesh raycast, minus three ----------
//
// Ray.intersectTriangle (r170) on Float32 corners, the hit point at origin +
// t * direction, three's [near, far] world-distance filter, hits pushed in
// visiting order and stably sorted by distance. Hall meshes sit at the origin
// with an identity matrix, so local and world space agree.

interface Mesh { surface: Surface; position: Float32Array; index: Uint32Array; ranges: SightRanges }
interface Hit { mesh: Mesh; face: number; distance: number; point: Vec3 }

const meshes: Mesh[] = [...buildAsylum()].map(([surface, sheet]) => {
  const position = Float32Array.from(sheet.position), index = Uint32Array.from(sheet.index)
  const ranges = buildSightRanges(position, index)
  if (!ranges) throw new Error(`${surface} should be supported`)
  return { surface, position, index, ranges }
})
const byName = (surface: Surface) => meshes.find(m => m.surface === surface)!

/** Every hall material is a FrontSide MeshStandardMaterial. */
const CULL = true

function castMesh(mesh: Mesh, o: Vec3, d: Vec3, near: number, far: number, out: Hit[],
  windows?: Runs, draw = { start: 0, count: Infinity }, cull = CULL) {
  const p = mesh.position, index = mesh.index
  const visit = (start: number, count: number) => {
    const from = Math.max(0, start), to = Math.min(index.length, start + count)
    for (let i = from; i < to; i += 3) {
      const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2]
      const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2]
      let e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2]
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
      let ddn = d.x * nx + d.y * ny + d.z * nz
      let sign: number
      if (ddn > 0) {
        if (cull) continue
        sign = 1
      } else if (ddn < 0) {
        sign = -1
        ddn = -ddn
      } else continue
      const qx = o.x - p[a], qy = o.y - p[a + 1], qz = o.z - p[a + 2]
      // edge2 = diff x edge2
      const cx = qy * e2z - qz * e2y, cy = qz * e2x - qx * e2z, cz = qx * e2y - qy * e2x
      e2x = cx; e2y = cy; e2z = cz
      const ddqxe2 = sign * (d.x * e2x + d.y * e2y + d.z * e2z)
      if (ddqxe2 < 0) continue
      // edge1 x diff
      const fx = e1y * qz - e1z * qy, fy = e1z * qx - e1x * qz, fz = e1x * qy - e1y * qx
      const dde1xq = sign * (d.x * fx + d.y * fy + d.z * fz)
      if (dde1xq < 0) continue
      if (ddqxe2 + dde1xq > ddn) continue
      const qdn = -sign * (qx * nx + qy * ny + qz * nz)
      if (qdn < 0) continue
      const t = qdn / ddn
      const point = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }
      const distance = Math.hypot(point.x - o.x, point.y - o.y, point.z - o.z)
      if (distance < near || distance > far) continue
      out.push({ mesh, face: i / 3, distance, point })
    }
  }
  if (!windows) {
    visit(draw.start, draw.count)
  } else {
    for (let r = 0; r < windows.length; r++) visit(windows.start[r], windows.count[r])
  }
}

const sortHits = (hits: Hit[]) => hits.sort((a, b) => a.distance - b.distance)

/** Triangle.getNormal, as three fills `face.normal`. */
function faceNormal(mesh: Mesh, face: number): Vec3 {
  const p = mesh.position, [a, b, c] = [0, 1, 2].map(k => 3 * mesh.index[3 * face + k])
  const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2]
  const vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2]
  const n = { x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx }
  const l = Math.hypot(n.x, n.y, n.z)
  return { x: n.x / l, y: n.y / l, z: n.z / l }
}

// --- the scar fit of modules/impacts.ts, against either scan -------------

const add = (a: Vec3, b: Vec3, s: number): Vec3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s })
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a.x, a.y, a.z); return { x: a.x / l, y: a.y / l, z: a.z / l } }

interface Tally { full: number; candidates: number; probes: number }
interface Probe { origin: Vec3; full: Hit[]; fast: Hit[] }

/** One fit probe both ways. The accelerated scan sees only the windows. */
function probe(mesh: Mesh, origin: Vec3, inward: Vec3, tally?: Tally): Probe {
  const { reach } = SCAR_PROBE
  assert.ok(isScarProbe(0, reach), 'the impact module\'s probe takes the fast path')
  const full: Hit[] = [], fast: Hit[] = []
  castMesh(mesh, origin, inward, 0, reach, full)
  const windows = probeWindows(mesh.ranges, origin, add(origin, inward, reach), 0, Infinity, createRuns())
  castMesh(mesh, origin, inward, 0, reach, fast, windows)
  if (tally) {
    tally.full += fullScanTriangles(mesh.index.length, 0, Infinity)
    tally.candidates += windows.triangles
    tally.probes++
  }
  return { origin, full: sortHits(full), fast: sortHits(fast) }
}

interface Fit { k: number; size: number; long: number; x: Vec3; y: Vec3; z: Vec3; corners: Probe[] }

/** strike() up to the fit: basis, size and the largest flush fraction. */
function fitScar(hit: Hit, way: Vec3, random: () => number, tally: Tally): { full: Fit; fast: Fit } {
  const kind = kindOf(`Asylum ${hit.mesh.surface}`), damage = DAMAGE[kind]
  let z = faceNormal(hit.mesh, hit.face)
  if (dot(z, way) > 0) z = { x: -z.x, y: -z.y, z: -z.z }
  const facing = dot(z, way)
  let x = add(way, z, -facing)
  if (kind === 'wood') {
    const flat = Math.abs(z.y) > 0.7
    const g = { x: 0, y: flat ? 0 : 1, z: flat ? 1 : 0 }
    x = add(g, z, -dot(g, z))
  } else if (Math.hypot(x.x, x.y, x.z) < 0.35) {
    const g = { x: random() - 0.5, y: random() - 0.5, z: random() - 0.5 }
    x = add(g, z, -dot(g, z))
  }
  if (dot(x, x) < 1e-6) x = cross({ x: z.y, y: z.z, z: z.x }, z)
  x = unit(x)
  const y = cross(z, x)
  const size = damage.scar * (0.8 + 0.4 * random()), long = kind === 'wood' ? 1 : plough(facing)
  const wide = size * long, high = size
  const inward = { x: -z.x, y: -z.y, z: -z.z }
  const result = (scan: 'full' | 'fast'): Fit => {
    for (const k of SCAR_PROBE.steps) {
      const corners: Probe[] = []
      let flush = true
      // Same order and the same early out as `every` in impacts.ts.
      outer: for (const i of [-1, 1]) {
        for (const j of [-1, 1]) {
          let origin = add(hit.point, z, SCAR_PROBE.standoff)
          origin = add(origin, x, i * k * wide * SCAR_PROBE.spread)
          origin = add(origin, y, j * k * high * SCAR_PROBE.spread)
          // Charge candidates once, for the probes the fast fit really casts.
          const p = probe(hit.mesh, origin, inward, scan === 'fast' ? tally : undefined)
          corners.push(p)
          const first = p[scan][0]
          if (!(first && Math.abs(first.distance - SCAR_PROBE.standoff) < SCAR_PROBE.tolerance)) {
            flush = false
            break outer
          }
        }
      }
      if (flush) return { k, size, long, x, y, z, corners }
    }
    return { k: 0, size, long, x, y, z, corners: [] }
  }
  return { full: result('full'), fast: result('fast') }
}

/** The shot's own ray: the whole hall, three's stock test, nearest face. */
function shoot(from: Vec3, target: Vec3): { hit: Hit; way: Vec3 } | null {
  const way = unit({ x: target.x - from.x, y: target.y - from.y, z: target.z - from.z })
  const hits: Hit[] = []
  for (const mesh of meshes) castMesh(mesh, from, way, 0, 30, hits)
  const hit = sortHits(hits)[0]
  return hit ? { hit, way } : null
}

function sameHits(a: Hit[], b: Hit[], what: string) {
  assert.equal(a.length, b.length, `${what}: hit count`)
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].mesh, b[i].mesh, `${what}: mesh ${i}`)
    assert.equal(a[i].face, b[i].face, `${what}: face ${i} in the same order`)
    assert.equal(a[i].distance, b[i].distance, `${what}: distance ${i}`)
  }
}

interface Shot { name: string; from: Vec3; target: Vec3; seed: number }
interface Outcome { shot: Shot; hit: Hit; fit: Fit }

/** Fires one shot both ways and checks every corner probe agrees. Candidate
 * counts go to `tally` for each probe the fast path casts. */
function fire(shot: Shot, tally: Tally): Outcome | null {
  const aimed = shoot(shot.from, shot.target)
  if (!aimed) return null
  const { full, fast } = fitScar(aimed.hit, aimed.way, generator(shot.seed), tally)
  assert.equal(fast.k, full.k, `${shot.name}: same scar size`)
  assert.equal(fast.size, full.size)
  assert.equal(fast.corners.length, full.corners.length, `${shot.name}: same probes cast`)
  fast.corners.forEach((p, i) => {
    sameHits(p.full, p.fast, `${shot.name} corner ${i}`)
    sameHits(full.corners[i].full, p.fast, `${shot.name} corner ${i} vs the full fit`)
  })
  return { shot, hit: aimed.hit, fit: fast }
}

/** No floating corners: each corner of a kept scar sits on the face the
 * full scan finds there, within the fit's own tolerance. */
function grounded({ fit }: Outcome) {
  if (!fit.k) return true
  return fit.corners.length === 4 && fit.corners.every(p =>
    p.full[0] && Math.abs(p.full[0].distance - SCAR_PROBE.standoff) < SCAR_PROBE.tolerance)
}

// --- fixed panel, edge and jamb hits around the closed left door ---------

const door = DOORS.find(d => d.side === -1 && d.ajar === 0 && d.at > -2)!
const wall = -HALL.wall
const leafZ = (u: number) => door.at - door.width / 2 + 0.01 + u // along the leaf from its hinge
const rail = (k: number) => 0.01 + door.height * k
/** Chest height, a step back from the wall, square on to the target. */
const front = (z: number, back = 1.1): Vec3 => ({ x: wall + back, y: 1.45, z })
const at = (z: number, y: number, x = wall): Vec3 => ({ x, y, z })

let seed = 0x5ca2
const named = (name: string, target: Vec3, from = front(target.z)): Shot => ({ name, from, target, seed: seed++ })

const classes: Record<'panel' | 'edge' | 'jamb', Shot[]> = {
  panel: [
    named('upper door panel', at(leafZ(0.475), rail(0.74))),
    named('upper door panel, high left', at(leafZ(0.42), rail(0.8))),
    named('lower door panel', at(leafZ(0.475), rail(0.22))),
    named('wainscot panel', at(-1.95, 0.6)),
    named('plaster above the dado', at(-1.6, 1.75)),
    named('plaster by the lamp', at(2.9, 1.6)),
  ],
  edge: [
    named('dado rail', at(-1.6, HALL.dado)),
    named('dado rail, further on', at(1.8, HALL.dado + 0.01)),
    named('skirting top', at(-1.55, 0.17)),
    named('lock rail of the door', at(leafZ(0.475), rail(0.52))),
    named('hinge stile', at(leafZ(0.055), rail(0.74))),
    named('latch stile', at(leafZ(door.width - 0.065), rail(0.3))),
  ],
  jamb: [
    named('near jamb', at(door.at + door.width / 2 + 0.05, 1.2, wall + 0.07)),
    named('near jamb, low', at(door.at + door.width / 2 + 0.05, 0.75, wall + 0.07)),
    named('far jamb', at(door.at - door.width / 2 - 0.05, 1.5, wall + 0.07)),
    named('far jamb, high', at(door.at - door.width / 2 - 0.05, 1.9, wall + 0.07)),
    named('lintel', at(door.at, door.height + 0.07, wall + 0.07)),
  ],
}

const totals = { full: 0, candidates: 0, probes: 0 }
const outcomes = new Map<string, Outcome>()
for (const [kind, shots] of Object.entries(classes)) {
  const tally: Tally = { full: 0, candidates: 0, probes: 0 }
  for (const shot of shots) {
    const outcome = fire(shot, tally)
    if (!outcome) throw new Error(`${shot.name}: the shot should hit the hall`)
    assert.ok(grounded(outcome), `${shot.name}: no floating corners`)
    outcomes.set(shot.name, outcome)
  }
  assert.ok(tally.probes >= 4 * shots.length, `${kind}: probes were cast`)
  // At least 75 percent fewer candidates, for every class on its own.
  assert.ok(tally.candidates <= 0.25 * tally.full,
    `${kind}: ${tally.candidates} of ${tally.full} candidate triangles`)
  totals.full += tally.full
  totals.candidates += tally.candidates
  totals.probes += tally.probes
}

// What each class is about: broad faces keep the whole mark, narrow trim
// shrinks or drops it, exactly as the full scan decides.
for (const { name } of classes.panel) {
  const { fit, hit } = outcomes.get(name)!
  assert.equal(fit.k, 1, `${name} on ${hit.mesh.surface} keeps its full size`)
}
for (const { name } of [...classes.edge, ...classes.jamb]) {
  const { fit, hit } = outcomes.get(name)!
  assert.ok(fit.k < 1, `${name} on ${hit.mesh.surface} shrinks or goes (k ${fit.k})`)
}
assert.ok([...classes.edge, ...classes.jamb].some(({ name }) => outcomes.get(name)!.fit.k === 0),
  'some trim is too narrow for any mark')
assert.ok([...classes.edge, ...classes.jamb].some(({ name }) => outcomes.get(name)!.fit.k > 0),
  'some trim takes a smaller mark')

// --- a close sweep across the door, as in c_026 --------------------------
// Standing about a metre off the panelled door, the beam and the shots work
// across leaf, stiles, jambs, dado and plaster. Every decision must match.

const sweep: Tally = { full: 0, candidates: 0, probes: 0 }
const sizes = new Map<number, number>()
let sweepShots = 0
for (const [ex, ez] of [[-1.15, 0.8], [-1.3, -0.2], [-0.9, -1.1]]) {
  for (let z = door.at - 0.95; z <= door.at + 0.95; z += 0.045) {
    for (const y of [0.35, 0.62, 0.95, 1.12, 1.38, 1.62, 1.88, 2.2]) {
      const outcome = fire({ name: `sweep ${ex},${ez} -> ${z.toFixed(3)},${y}`, from: { x: ex, y: 1.45, z: ez },
        target: at(z, y), seed: 0x51 + sweepShots }, sweep)
      sweepShots++
      if (!outcome) continue
      assert.ok(grounded(outcome), `${outcome.shot.name}: no floating corners`)
      sizes.set(outcome.fit.k, (sizes.get(outcome.fit.k) ?? 0) + 1)
    }
  }
}
assert.ok((sizes.get(1) ?? 0) > 0 && (sizes.get(0) ?? 0) > 0, 'the sweep keeps some marks whole and drops others')
assert.ok((sizes.get(0.6) ?? 0) + (sizes.get(0.33) ?? 0) > 0, 'and shrinks some')
assert.ok(sweep.candidates <= 0.25 * sweep.full, `sweep: ${sweep.candidates} of ${sweep.full} candidate triangles`)

// --- probes clipped to a draw range, and odd probes ------------------------

const wood = byName('wood'), iron = byName('iron')
const random = generator(0xd1a6)
for (let i = 0; i < 400; i++) {
  const mesh = random() < 0.7 ? wood : iron
  // Aim straight at a random triangle's centre from 3 cm off its face.
  const face = Math.floor(random() * mesh.index.length / 3)
  const n = faceNormal(mesh, face)
  const c = [0, 1, 2].map(k => 3 * mesh.index[3 * face + k])
  const centre = { x: 0, y: 0, z: 0 }
  for (const v of c) { centre.x += mesh.position[v] / 3; centre.y += mesh.position[v + 1] / 3; centre.z += mesh.position[v + 2] / 3 }
  const origin = add(centre, n, SCAR_PROBE.standoff * (0.2 + 1.6 * random()))
  const inward = { x: -n.x, y: -n.y, z: -n.z }
  const drawStart = 3 * Math.floor(random() * mesh.index.length / 6)
  const drawCount = random() < 0.3 ? Infinity : 3 * Math.floor(random() * mesh.index.length / 3)
  const draw = { start: drawStart, count: drawCount }
  const near = random() < 0.8 ? 0 : 0.01, far = near + SCAR_PROBE.reach * random()
  const full: Hit[] = [], fast: Hit[] = []
  castMesh(mesh, origin, inward, near, far, full, undefined, draw, random() < 0.5)
  const cull = full.length ? CULL : false
  full.length = 0
  castMesh(mesh, origin, inward, near, far, full, undefined, draw, cull)
  const windows = probeWindows(mesh.ranges, add(origin, inward, near), add(origin, inward, far), drawStart, drawCount)
  castMesh(mesh, origin, inward, near, far, fast, windows, undefined, cull)
  sameHits(sortHits(full), sortHits(fast), `clipped probe ${i}`)
  for (let r = 0; r < windows.length; r++) {
    assert.ok(windows.start[r] >= drawStart && windows.start[r] + windows.count[r] <= drawStart + drawCount, 'inside the draw range')
    if (r) assert.ok(windows.start[r] > windows.start[r - 1] + windows.count[r - 1], 'ascending, disjoint, not touching')
  }
  assert.ok(windows.triangles <= fullScanTriangles(mesh.index.length, drawStart, drawCount))
}

// Non-finite input selects the whole draw range: the stock test, unchanged.
const everything = probeWindows(wood.ranges, { x: NaN, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 30, 300)
assert.deepEqual([everything.length, everything.start[0], everything.count[0], everything.triangles], [1, 30, 300, 100])
assert.equal(probeWindows(wood.ranges, { x: 50, y: 50, z: 50 }, { x: 50, y: 50, z: 50.06 }, 0, Infinity).length, 0,
  'a probe out in the void needs no triangles')
assert.equal(probeWindows(wood.ranges, at(leafZ(0.475), rail(0.74), wall + 0.2), at(leafZ(0.475), rail(0.74), wall - 0.2),
  0, 0).length, 0, 'an empty draw range leaves nothing')
assert.equal(PROBE_JOIN_GAP, 4)

assert.equal(fullScanTriangles(36, 0, Infinity), 12)
assert.equal(fullScanTriangles(36, 30, 12), 2)
assert.equal(fullScanTriangles(36, 40, Infinity), 0)
assert.equal(fullScanTriangles(36, 6, 0), 0)

// Only the fit probe is short enough. The shot, the tracker and the beam
// reach metres and keep the stock test.
assert.equal(isScarProbe(0, 0.06), true)
assert.equal(isScarProbe(0, 0.03), true)
assert.equal(isScarProbe(0.02, 0.08), true)
assert.equal(isScarProbe(0, 0.0601), false)
assert.equal(isScarProbe(0, 30), false)
assert.equal(isScarProbe(0.035, 4.2), false)
assert.equal(isScarProbe(0, Infinity), false)
assert.equal(isScarProbe(-0.01, 0.03), false)
assert.equal(isScarProbe(0.05, 0.04), false)
assert.equal(isScarProbe(NaN, 0.03), false)

assert.equal(groupsInIndexOrder([]), true)
assert.equal(groupsInIndexOrder([{ start: 0, count: 30 }, { start: 30, count: 6 }, { start: 60, count: Infinity }]), true)
assert.equal(groupsInIndexOrder([{ start: 30, count: 6 }, { start: 0, count: 30 }]), false, 'out of order')
assert.equal(groupsInIndexOrder([{ start: 0, count: 30 }, { start: 27, count: 6 }]), false, 'overlapping')
assert.equal(groupsInIndexOrder([{ start: 0, count: Infinity }, { start: 30, count: 6 }]), false)
assert.equal(groupsInIndexOrder([{ start: 0, count: NaN }]), false)

assert.equal(phoneScarFitEnabled('', true), true)
assert.equal(phoneScarFitEnabled('', false), false)
assert.equal(phoneScarFitEnabled('?mode=bodycam-trial&phonescarfit=1', false), true)
assert.equal(phoneScarFitEnabled('?phonescarfit=on', false), true)
assert.equal(phoneScarFitEnabled('?phonescarfit=0', true), false)
assert.equal(phoneScarFitEnabled('?phonescarfit=off', true), false)
assert.equal(phoneScarFitEnabled('?phonescarfit=maybe', true), true)

const share = (t: { full: number; candidates: number }) => (100 * t.candidates / t.full).toFixed(2)
console.log(`phoneScarFit: fixed set ${totals.probes} probes, ${totals.candidates} of ${totals.full} triangles ` +
  `(${share(totals)}%); sweep ${sweepShots} shots, ${sweep.probes} probes (${share(sweep)}%), sizes ` +
  [...sizes].sort((a, b) => b[0] - a[0]).map(([k, n]) => `${k}:${n}`).join(' '))
