// The trench line under low cloud: seven fire bays with their traverses,
// rear passages, dugouts, firing gaps and sap ramps (layout.ts, line.ts),
// cut into wet ground, revetted with planks, posts and iron, sandbagged along
// the parapet, with duckboards over the mud, standing water, hurricane lamps
// and distant shellfire on the horizon. The repeating front (field.ts) copies
// it for every section. The close joinery is built in short stretches shown
// by distance (earthworks.ts). Replaces the host's flat blockout while it
// stays healthy.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { fieldPose, placeField, type FieldProp } from '../../../engine/fieldkit.ts'
import type { TrenchAPI, TrenchContext } from '../registry.ts'
import { STEPS, TRENCH, WALLS, groundCells, wallFace, type Wall } from '../layout.ts'
import { APRON, PITCH } from '../assault.ts'
import { joinery, sections } from '../earthworks.ts'
import { sectors, timber } from '../field.ts'
import { PORTS, SHELTERS, random } from '../line.ts'
import { createTrenchMaterials, type TrenchMaterials } from '../trenchMaterials.ts'

/** Distant guns: a flash on the horizon, then (audio) a rumble after the sound's travel time. */
export const SHELLFIRE_EVENT = 'bodycam-trench:shellfire'
export interface Shellfire { bearing: number; distance: number; strength: number }
export const SHELL_REPORT_EVENT = 'bodycam-trench:shell-report'

const MUD_TILE = 1.6
const PLANK_TOP = 1.45

function smoothNoise(x: number, z: number) {
  return Math.sin(x * 1.7 + Math.sin(z * 0.9) * 1.3) * 0.5 + Math.sin(z * 2.3 + x * 0.6) * 0.3 + Math.sin((x + z) * 4.1) * 0.12
}

// ------------------------------------------------------------------ walls

interface FaceOptions {
  y0: number
  y1: number
  /** Out from the battered face toward the trench (m). */
  inset?: number
  tile: number
  /** Lumpy earth: bulge in and out along the normal. */
  lumps?: number
  /** Corrugated sheeting: ripple height (m) and pitch (m). */
  corrugate?: [number, number]
}

/** One battered wall surface between two heights, mitred at its ends. */
function wallSurface(i: number, o: FaceOptions): THREE.BufferGeometry {
  const w = WALLS[i]
  const face = wallFace(i)
  const span = TRENCH.ground - TRENCH.mud
  const along = o.corrugate ? Math.max(8, Math.ceil(face.length / (o.corrugate[1] / 4))) : Math.max(2, Math.ceil(face.length / 0.4))
  const rows = Math.max(2, Math.ceil((o.y1 - o.y0) / 0.35))
  const positions: number[] = [], uvs: number[] = []
  for (let r = 0; r <= rows; r++) {
    const y = o.y0 + (o.y1 - o.y0) * (r / rows)
    const k = (y - TRENCH.mud) / span // 0 at the mud, 1 at ground level
    for (let c = 0; c <= along; c++) {
      const t = c / along
      const bx = face.bottom[0][0] + (face.bottom[1][0] - face.bottom[0][0]) * t
      const bz = face.bottom[0][1] + (face.bottom[1][1] - face.bottom[0][1]) * t
      const tx = face.top[0][0] + (face.top[1][0] - face.top[0][0]) * t
      const tz = face.top[0][1] + (face.top[1][1] - face.top[0][1]) * t
      let x = bx + (tx - bx) * k, z = bz + (tz - bz) * k
      let push = o.inset ?? 0
      const s = t * face.length
      if (o.lumps) push += o.lumps * smoothNoise(s * 1.3 + i * 7, y * 1.9)
      if (o.corrugate) push += o.corrugate[0] * Math.sin((2 * Math.PI * s) / o.corrugate[1])
      x += w.nx * push
      z += w.nz * push
      positions.push(x, y, z)
      uvs.push(s / o.tile, y / o.tile)
    }
  }
  const index: number[] = []
  const row = along + 1
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < along; c++) {
      const a = r * row + c, b = a + 1, d = a + row, e = d + 1
      index.push(a, b, d, b, e, d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  // Face the trench whichever way the outline runs.
  const n = g.getAttribute('normal')
  if (n.getX(0) * w.nx + n.getZ(0) * w.nz < 0) {
    for (let k = 0; k < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]]
    g.setIndex(index)
    g.computeVertexNormals()
  }
  return g
}

/** A point on wall i's battered face at height y, `t` 0..1 along it. */
function facePoint(i: number, t: number, y: number) {
  const face = wallFace(i)
  const k = (y - TRENCH.mud) / (TRENCH.ground - TRENCH.mud)
  const bx = face.bottom[0][0] + (face.bottom[1][0] - face.bottom[0][0]) * t
  const bz = face.bottom[0][1] + (face.bottom[1][1] - face.bottom[0][1]) * t
  const tx = face.top[0][0] + (face.top[1][0] - face.top[0][0]) * t
  const tz = face.top[0][1] + (face.top[1][1] - face.top[0][1]) * t
  return { x: bx + (tx - bx) * k, z: bz + (tz - bz) * k }
}

// ------------------------------------------------------------------ sandbags

/** A filled sack: a box slumped into a pillow, tied ends pinched. Long along x. */
function sandbagGeometry(lite: boolean): THREE.BufferGeometry {
  const L = 0.46, H = 0.13, D = 0.27
  const g = new THREE.BoxGeometry(L, H, D, lite ? 3 : 6, 2, lite ? 2 : 3)
  const p = g.getAttribute('position')
  const shade = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (L / 2), y = p.getY(i) / (H / 2), z = p.getZ(i) / (D / 2)
    // Round off the edges, belly out the long faces, pinch toward the ends.
    const end = Math.abs(x) ** 3
    // Occlusion at seams between courses. Keep the exposed belly light.
    const light = (1 - 0.47 * end) * (1 - 0.56 * y * y)
    shade.setXYZ(i, light, light, light)
    const belly = 1 + 0.16 * (1 - x * x) * (1 - y * y)
    p.setX(i, p.getX(i) * (1 - 0.06 * Math.abs(y) * Math.abs(z)))
    p.setY(i, p.getY(i) * (1 - 0.32 * end) * (1 - 0.12 * Math.abs(z) ** 4) + (y < 0 ? 0.012 * (1 - Math.abs(z)) : 0))
    p.setZ(i, p.getZ(i) * belly * (1 - 0.22 * end))
  }
  g.setAttribute('color', shade)
  g.computeVertexNormals()
  return g
}

/** A block for the far parapet silhouette, its top lit and its foot in the seam. */
function courseBlock(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry()
  const p = g.getAttribute('position')
  const shade = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
  for (let i = 0; i < p.count; i++) {
    const light = 0.62 + 0.38 * (p.getY(i) + 0.5)
    shade.setXYZ(i, light, light, light)
  }
  return g.setAttribute('color', shade)
}

interface Bag { x: number; y: number; z: number; yaw: number; tilt: number; roll: number; scale: number }

/** Sandbags laid in courses against a wall (stretchers, joints broken). */
function bagCourses(i: number, from: number, courses: number, setback: number, out: Bag[], rand: () => number,
  outside = false) {
  const w = WALLS[i]
  const face = wallFace(i)
  const yaw = Math.atan2(-(w.z1 - w.z0), w.x1 - w.x0)
  const count = Math.max(1, Math.round(face.length / 0.43))
  for (let c = 0; c < courses; c++) {
    const y = from + 0.065 + c * 0.122
    const shift = (c % 2) * 0.5
    for (let b = -1; b <= count; b++) {
      const t = (b + shift + 0.5) / count
      if (t < -0.02 || t > 1.02) continue
      const at = facePoint(i, Math.min(1, Math.max(0, t)), Math.min(y, TRENCH.ground))
      // Leave the firing gaps open.
      if (outside && w.kind === 'front' && PORTS.some(z => Math.abs(z - at.z) < 1.07)) continue
      // Against the face the bag sits behind the wall line; on top, outside it.
      const back = (outside ? 0.14 + c * setback : -0.12) + (rand() - 0.5) * 0.03
      out.push({
        x: at.x - w.nx * back + (rand() - 0.5) * 0.02,
        y: y + (rand() - 0.5) * 0.012,
        z: at.z - w.nz * back + (rand() - 0.5) * 0.02,
        yaw: yaw + (rand() - 0.5) * 0.12,
        tilt: (rand() - 0.5) * 0.06 + (outside ? 0 : 0.06),
        roll: (rand() - 0.5) * 0.08,
        scale: 0.94 + rand() * 0.12,
      })
    }
  }
}

// ------------------------------------------------------------------ the world

interface Lamp { at: THREE.Vector3; base: number; phase: number; distance: number }

function buildTrench(ctx: TrenchContext) {
  const { scene, settings } = ctx
  const lite = settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches)
  const M: TrenchMaterials = createTrenchMaterials(lite ? 'low' : settings.quality)
  const root = new THREE.Group()
  const world = new THREE.Group()
  world.name = 'Trench segment'
  root.name = 'Fire trench'
  const geometries: THREE.BufferGeometry[] = []
  const rand = random(1917)
  const weather = random(1918) // Keep patina independent of placement and shell timing.
  const keep = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g }
  function add(g: THREE.BufferGeometry, m: THREE.Material, cast = false, name = '') {
    const mesh = new THREE.Mesh(keep(g), m)
    mesh.receiveShadow = true
    mesh.castShadow = cast
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const merged = (list: THREE.BufferGeometry[]) => {
    const g = mergeGeometries(list, false)!
    list.forEach(x => x.dispose())
    return g
  }

  // ---- mud, standing water, duckboards, treads, ramps and dugouts
  const line = sections(root, lite)
  joinery(line, M, lite)

  // ---- walls
  const bags: Bag[] = []
  const posts: THREE.Matrix4[] = []
  const distant: THREE.Matrix4[] = []
  WALLS.forEach((w: Wall, i) => {
    if (w.kind === 'crest') return
    const z = (w.z0 + w.z1) / 2
    const sandbagged = !lite && (w.kind === 'end' || (w.kind === 'traverse' && !w.nx))
    const iron = w.kind === 'rear' && wallFace(i).length > 7 && w.nx !== 0 && w.x0 > 2
    if (sandbagged) {
      // Sandbag revetment all the way up, earth showing behind the gaps.
      line.batch(wallSurface(i, { y0: TRENCH.mud, y1: TRENCH.ground, tile: MUD_TILE, inset: -0.16 }), M.bank, z)
      bagCourses(i, TRENCH.mud, Math.ceil((TRENCH.ground - TRENCH.mud) / 0.122), 0, bags, rand)
    } else {
      line.batch(wallSurface(i, { y0: TRENCH.mud, y1: PLANK_TOP, tile: MUD_TILE, corrugate: iron ? [0.012, 0.076] : undefined }),
        iron ? M.iron : M.planks, z)
      line.batch(wallSurface(i, { y0: PLANK_TOP - 0.02, y1: TRENCH.ground, tile: MUD_TILE, lumps: 0.035, inset: -0.015 }), M.bank, z)
      // Round posts hold the revetment back, leaning with the wall.
      const face = wallFace(i)
      const count = Math.max(1, Math.floor(face.length / 1.25))
      for (let k = 0; k <= count; k++) {
        const t = (k + 0.5) / (count + 1)
        const low = facePoint(i, t, TRENCH.mud), high = facePoint(i, t, 1.75)
        const o = new THREE.Object3D()
        const lean = new THREE.Vector3(high.x - low.x, 1.75 - TRENCH.mud, high.z - low.z)
        o.position.set((low.x + high.x) / 2 + w.nx * 0.07, (TRENCH.mud + 1.75) / 2, (low.z + high.z) / 2 + w.nz * 0.07)
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean.normalize())
        o.rotateY(rand() * Math.PI)
        o.scale.set(0.9 + rand() * 0.25, 1, 0.9 + rand() * 0.25)
        o.updateMatrix()
        posts.push(o.matrix.clone())
      }
    }
    // Along the top: a high parapet toward the enemy, a lower parados behind.
    // Dugout roofs carry their own cover.
    if (w.kind === 'shelter') return
    const courses = w.kind === 'front' ? 4 : w.kind === 'rear' ? 2 : 1
    // At range keep only the parapet silhouette, with the firing gaps open.
    const count = Math.ceil(wallFace(i).length / 0.66)
    const o = new THREE.Object3D()
    for (let j = 0; j < count; j++) {
      const p = facePoint(i, (j + 0.5) / count, TRENCH.ground)
      if (w.kind === 'front' && PORTS.some(port => Math.abs(p.z - port) < 1.07)) continue
      const h = courses * 0.122
      o.position.set(p.x - w.nx * 0.19, 1.94 + h * 0.5, p.z - w.nz * 0.19)
      o.scale.set(0.39, h, wallFace(i).length / count + 0.055)
      o.rotation.y = w.nx ? 0 : Math.PI / 2
      o.updateMatrix()
      distant.push(o.matrix.clone())
    }
    bagCourses(i, TRENCH.ground - 0.065, courses, 0.05, bags, rand, true)
  })
  line.instances(new THREE.CylinderGeometry(0.055, 0.065, 1.84, 7), M.post, posts, 'Revetment posts')
  line.instances(courseBlock(), M.sack, distant, 'Distant parapet', true)
  {
    const o = new THREE.Object3D()
    // Sacks weather unevenly, and the lower courses stay damp and dark.
    const patina = bags.map(b => (0.65 + 0.43 * weather()) * (0.65 + 0.35 * Math.min(1, b.y / TRENCH.ground)))
    line.instances(sandbagGeometry(lite), M.sack, bags.map(b => {
      o.position.set(b.x, b.y, b.z)
      o.rotation.set(b.tilt, b.yaw, b.roll, 'YXZ')
      o.scale.setScalar(b.scale)
      o.updateMatrix()
      return o.matrix.clone()
    }), 'Sandbags', false, i => patina[i])
  }

  // ---- fire steps: an earth bank fronted with a board, planked on top
  for (const s of STEPS) {
    const h = TRENCH.stepHeight
    const boards: THREE.BufferGeometry[] = [], battens: THREE.BufferGeometry[] = []
    const length = s.z1 - s.z0, n = Math.ceil(length / 0.19)
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry(s.x1 - s.x0 + 0.1, 0.05, length / n - 0.005)
      // Cut each tread across the step, before its placement and rotation.
      // Sample a different stretch of grain without consuming placement RNG.
      const p = g.getAttribute('position'), uv = g.getAttribute('uv')
      const start = weather()
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j), y = p.getY(j), z = p.getZ(j)
        uv.setXY(j, 0.23 + (z + y) / MUD_TILE, start + (x + y) / MUD_TILE)
      }
      g.rotateY(0.012 * (rand() - 0.5))
      boards.push(g.translate((s.x0 + s.x1) * 0.5 - 0.025, h - 0.025, s.z0 + (i + 0.5) * length / n))
    }
    for (let z = s.z0 + 0.15; z < s.z1; z += 1.1) {
      battens.push(new THREE.BoxGeometry(0.065, h - TRENCH.mud - 0.07, 0.09)
        .translate(s.x1 + 0.026, (h + TRENCH.mud - 0.07) / 2, z))
    }
    const mid = (s.z0 + s.z1) / 2
    for (const g of boards) line.batch(g, M.duckboard, mid)
    for (const g of battens) line.batch(g, M.post, mid)
    const front = new THREE.PlaneGeometry(length, h - TRENCH.mud, n, 2).rotateY(Math.PI / 2)
    const uv = front.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * length / MUD_TILE, uv.getY(i) * (h - TRENCH.mud) / MUD_TILE)
    }
    front.translate(s.x1, (h + TRENCH.mud) / 2, (s.z0 + s.z1) / 2)
    line.batch(front, M.planks, mid)
    for (const [z, dir] of [[s.z0, -1], [s.z1, 1]] as const) {
      const end = new THREE.PlaneGeometry(s.x1 - s.x0 + 0.05, h - TRENCH.mud)
      if (dir < 0) end.rotateY(Math.PI)
      end.translate((s.x0 + s.x1) / 2 - 0.025, (h + TRENCH.mud) / 2, z)
      line.batch(end, M.bank, mid)
    }
  }
  line.finish()

  // ---- the level apron, flush with the adjoining field strips
  {
    const list = groundCells(62).map(r => ({
      ...r, x0: Math.max(-APRON, r.x0), x1: Math.min(APRON, r.x1),
    // The dugouts reach back under the next section's field strip, which
    // already lies there: drop the cells the apron clamps away entirely.
    })).filter(r => r.x1 - r.x0 > 1e-3 && r.z1 - r.z0 > 1e-3).map(r => {
      const w = r.x1 - r.x0, d = r.z1 - r.z0
      const g = new THREE.PlaneGeometry(w, d, Math.min(24, Math.ceil(w / 2)), Math.min(24, Math.ceil(d / 2))).rotateX(-Math.PI / 2)
      const p = g.getAttribute('position'), uv = g.getAttribute('uv')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + (r.x0 + r.x1) / 2, z = p.getZ(i) + (r.z0 + r.z1) / 2
        p.setXYZ(i, x, TRENCH.ground, z)
        uv.setXY(i, x / MUD_TILE, z / MUD_TILE)
      }
      return g
    })
    const ground = merged(list)
    ground.computeVertexNormals()
    add(ground, M.mud, false, 'Ground')
  }

  // ---- props: ammunition boxes on the step, a bucket, a shovel, a gas curtain over a dugout
  {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, yaw: number) => {
      const g = new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y + h / 2, z)
      add(g, M.crate, true, 'Ammunition box')
    }
    box(0.42, 0.22, 0.3, -0.72, TRENCH.stepHeight, -2.4, 0.08)
    box(0.42, 0.22, 0.3, -0.7, TRENCH.stepHeight + 0.22, -2.36, -0.12)
    box(0.42, 0.22, 0.3, -0.73, TRENCH.stepHeight, -15.2, 0.2)
    box(0.5, 0.3, 0.34, 2.45, TRENCH.mud, -12.9, 0.5)

    const bucket = new THREE.CylinderGeometry(0.13, 0.1, 0.27, 14).translate(0.74, TRENCH.mud + 0.135, 1.7)
    add(bucket, M.tin, true, 'Bucket')
    const handle = new THREE.TorusGeometry(0.12, 0.006, 4, 16, Math.PI).rotateY(0.6).translate(0.74, TRENCH.mud + 0.27, 1.7)
    add(handle, M.tin, true, 'Bucket handle')

    const shaft = new THREE.CylinderGeometry(0.018, 0.02, 0.95, 6)
    const blade = new THREE.BoxGeometry(0.2, 0.26, 0.012).translate(0, -0.6, 0)
    const shovel = merged([shaft, blade])
    shovel.rotateZ(-0.33).rotateY(Math.PI / 2).translate(0.82, 0.38, -3.6)
    add(shovel, M.tin, true, 'Shovel')

    // Dugout entrance in bay 2's rear wall: timber frame, blanket hung across it.
    const doorWall = WALLS.findIndex(w => w.kind === 'rear' && w.nx === -1 && w.x0 === 0.95 &&
      Math.min(w.z0, w.z1) < -19.6 && Math.max(w.z0, w.z1) > -18.2)
    if (doorWall >= 0) {
      const t = (-18.9 - WALLS[doorWall].z0) / (WALLS[doorWall].z1 - WALLS[doorWall].z0)
      const foot = facePoint(doorWall, t, TRENCH.mud), head = facePoint(doorWall, t, 1.6)
      const x = (foot.x + head.x) / 2 - 0.02
      const frame = merged([
        new THREE.BoxGeometry(0.12, 1.75, 0.12).translate(x, 0.78, -18.9 - 0.52),
        new THREE.BoxGeometry(0.12, 1.75, 0.12).translate(x, 0.78, -18.9 + 0.52),
        new THREE.BoxGeometry(0.16, 0.14, 1.3).translate(x, 1.68, -18.9),
      ])
      add(frame, M.post, true, 'Dugout frame')
      const curtain = new THREE.PlaneGeometry(0.94, 1.62, 6, 8).rotateY(-Math.PI / 2)
      const p = curtain.getAttribute('position')
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.03 * Math.sin(p.getZ(i) * 13) * (0.8 - p.getY(i)))
      curtain.computeVertexNormals()
      curtain.translate(x - 0.03, 0.78, -18.9)
      add(curtain, M.blanket, true, 'Gas curtain')
    }
  }

  // ---- hurricane lamps hung on the revetment posts
  // Every copy of the line carries the housings. A few lights follow the
  // wearer to the nearest wicks, so the long line costs no more to light.
  const lamps: Lamp[] = []
  const cap = keep(new THREE.CylinderGeometry(0.035, 0.05, 0.04, 10).translate(0, 0.09, 0))
  const fount = keep(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).translate(0, -0.075, 0))
  const globe = keep(new THREE.SphereGeometry(0.045, 12, 8).scale(1, 1.35, 1))
  const bail = keep(new THREE.TorusGeometry(0.06, 0.003, 4, 14, Math.PI).translate(0, 0.1, 0))
  const lights = Array.from({ length: lite ? 2 : 3 }, () => new THREE.PointLight(0xff9a4a, 0, 7.5, 2))
  world.add(...lights)
  ctx.state.lights.push(...lights)
  const housings: THREE.Matrix4[] = []
  function lamp(x: number, y: number, z: number, base: number) {
    const at = new THREE.Vector3(x, y, z)
    housings.push(new THREE.Matrix4().makeTranslation(at))
    lamps.push({ at, base, phase: rand() * 6, distance: 0 })
  }
  lamp(0.8, 1.62, -4.4, 1.5)
  lamp(2.72, 1.55, -11.6, 1.3)
  lamp(0.8, 1.6, -21.3, 1.1)
  for (const z of PORTS) lamp(0.79, 1.56, z - 4.4, 1.3)
  for (const z of SHELTERS) lamp(2.6, 1.54, z + 0.66, 1.1)
  for (const g of [cap, fount, bail, globe]) {
    const mesh = new THREE.InstancedMesh(g, g === globe ? M.glass : M.tin, housings.length)
    housings.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.name = 'Hurricane lamps'
    root.add(mesh)
  }

  keep(timber(root, M, !ctx.infected))
  const ring = sectors(world, root, M, lite, rand)
  // The front copies the finished line for the sections either side.
  const lines = world.children.filter(o => o.name === root.name)
  ring.sync(ctx.state.assault)
  // Behind the oldest line the apron continues under the haze.
  const rear = new THREE.Mesh(keep(new THREE.PlaneGeometry(60, 190).rotateX(-Math.PI / 2)), M.mud)
  rear.position.set(PITCH + APRON + 30, 2, -35)
  const horizon = rear.clone()
  horizon.position.x = -2 * PITCH + APRON - 30
  world.add(rear, horizon)

  // The shattered tree line silhouettes the far trench. Keep the trunks
  // behind the rifles or outside the sector so they cannot interrupt a rush.
  let active = true
  const skyline: [FieldProp, THREE.Matrix4][] = []
  const grove = random(318)
  for (let i = 0; i < (lite ? 11 : 22); i++) {
    // Past either end of the long line, where no section's trench runs.
    const x = -52 + grove() * 76, z = (i % 2 ? 7 : -108) + (i % 2 ? 1 : -1) * grove() * 16
    skyline.push([i % 3 === 0 ? 'snag_a' : i % 3 === 1 ? 'snag_b' : 'snag_c',
      fieldPose(x, 1.7, z, grove() * 6, 0.56 + grove() * 0.61, grove() * 0.2 - 0.1)])
  }
  for (const [x, z] of [[-11, 6], [-18, 9], [-13, -28], [-9, -31]]) {
    skyline.push(['snag_b', fieldPose(x, 1.68, z, grove() * 6, 0.83)])
  }
  if (!lite) skyline.push(['ruin_a', fieldPose(-38, 1.7, -30, -0.4, 0.9)])
  const backdrop = new THREE.Group()
  world.add(backdrop)
  void placeField(backdrop, skyline, { tint: 0x766b60, alive: () => active })

  // ---- stratified overcast with a brighter, hazy horizon
  const flash = { value: 0 }, flashDir = { value: new THREE.Vector3(-1, 0.05, -0.3).normalize() }
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(90, 32, 16)), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    defines: ctx.infected ? { FIELD_HORIZON: 1 } : {},
    uniforms: { flash, flashDir, time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 dir;
      void main() {
        #ifdef FIELD_HORIZON
          // The dome follows the feet. Measure the horizon from the lens.
          dir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        #else
          dir = normalize(position);
        #endif
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        gl_Position.z = gl_Position.w; // always at the back
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 dir;
      uniform float flash, time;
      uniform vec3 flashDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        vec3 ray = normalize(dir);
        float h = max(ray.y, 0.0);
        vec2 p = ray.xz / (0.19 + h) * 2.6 + time * vec2(0.012, 0.003);
        // Ragged layers of stratus lit through thinner patches. Lose detail
        // toward the horizon as the sightline through the haze lengthens.
        float cloud = 0.5 * noise(p) + 0.26 * noise(p * 2.3 + 4.0)
          + 0.14 * noise(p * 5.1) + 0.07 * noise(p * 10.3) + 0.03 * noise(p * 21.0);
        // The bright exposure washes the layers out to a flat white sheet.
        // Spread them further apart so the cloud banks and gaps read, while
        // keeping the same average so the daylight stays as bright.
        cloud = clamp((cloud - 0.5) * 1.9 + 0.52, 0.0, 1.0);
        vec3 grey = mix(vec3(0.38, 0.46, 0.55), vec3(1.7, 1.82, 1.88), smoothstep(0.18, 0.8, cloud));
        vec3 c = mix(vec3(1.95, 1.94, 1.87), grey, smoothstep(0.0, 0.65, h));
        // Shellfire behind the clouds: a wide warm glow toward its bearing.
        float toward = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(flashDir.x, 0.0, flashDir.z))), 0.0), 6.0);
        c += vec3(1.7, 0.8, 0.28) * flash * toward * (1.0 - smoothstep(0.0, 0.45, h)) * (0.6 + 0.6 * cloud);
        #ifdef FIELD_HORIZON
          // Seen from above the parapet, distant cuts lose their floor and
          // walls to LOD. Continue the mud into the fog below the skyline.
          vec3 earth = mix(vec3(0.14, 0.11, 0.08), vec3(0.56, 0.584, 0.584), smoothstep(-0.065, -0.014, ray.y));
          c = mix(earth, c, smoothstep(-0.012, 0.1, ray.y));
        #endif
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  sky.name = 'Overcast sky'
  sky.renderOrder = -10
  sky.frustumCulled = false
  world.add(sky)

  // Broad cool fill from above, warm earth bounce underneath. Only the
  // brightest part of the cloud deck casts a shadow. The set is static,
  // so cache the whole trench in one map instead of following the player.
  const fill = new THREE.HemisphereLight(0xe1edff, 0xa58c76, 5.2)
  const daylight = new THREE.DirectionalLight(0xfff4df, 2.65)
  daylight.target.position.set(1, 0, -10)
  daylight.position.set(-6, 20, -15)
  daylight.castShadow = !lite
  daylight.shadow.mapSize.set(1024, 1024)
  Object.assign(daylight.shadow.camera, { left: -15, right: 15, top: 13, bottom: -13, near: 1, far: 42 })
  daylight.shadow.camera.updateProjectionMatrix()
  daylight.shadow.normalBias = 0.018
  daylight.shadow.bias = -0.0002
  daylight.shadow.autoUpdate = false
  daylight.shadow.needsUpdate = true
  const glow = new THREE.DirectionalLight(0xffb070, 0)
  world.add(fill, daylight, daylight.target, glow)
  ctx.state.lights.push(fill, daylight, glow)

  const previousFog = scene.fog
  const previousBackground = scene.background
  scene.fog = new THREE.FogExp2(0xc5c9c9, 0.02)
  scene.background = new THREE.Color(0xdfe4e6)
  scene.add(world)

  const reports = new Set<ReturnType<typeof setTimeout>>()
  let nextShell = 3 + rand() * 5, shellAge = Infinity, shellStrength = 0
  const shellDir = new THREE.Vector3()
  return {
    update(dt: number, time: number) {
      ring.sync(ctx.state.assault)
      const eye = ctx.state.player.position
      const x = eye.x < -PITCH / 2 ? -PITCH : 0
      // Close joinery for the stretches of each line near the wearer.
      const swapped = line.reveal(lines, eye)
      // The cached shadow follows the wearer's section and, in coarse steps,
      // the bay along the line. Redraw it only then or when stretches swap.
      const along = Math.max(-92, Math.min(-10, Math.round(eye.z / 6) * 6))
      if (swapped || daylight.target.position.x !== x + 1 || daylight.target.position.z !== along) {
        daylight.target.position.set(x + 1, 0, along)
        daylight.position.set(x - 6, 20, along - 5)
        daylight.target.updateMatrixWorld()
        daylight.shadow.needsUpdate = true
      }
      sky.position.copy(eye)
      sky.material.uniforms.time.value = time
      ring.update(time, flash.value, eye, scene.fog instanceof THREE.FogExp2 ? scene.fog : null)
      for (const l of lamps) l.distance = (l.at.x + x - eye.x) ** 2 + (l.at.y - eye.y) ** 2 + (l.at.z - eye.z) ** 2
      lamps.sort((a, b) => a.distance - b.distance)
      lights.forEach((light, i) => {
        const l = lamps[i]
        light.position.set(l.at.x + x, l.at.y, l.at.z)
        // A wick in a draught: slow breathing plus a quick gutter now and then.
        const t = time + l.phase
        const flicker = 0.9 + 0.06 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 7.9 + Math.sin(t * 1.3) * 2) + 0.03 * Math.sin(t * 17.3)
        light.intensity = l.base * flicker * Math.min(1, Math.max(0, (72 - l.distance) / 36))
      })
      nextShell -= dt
      if (nextShell <= 0) {
        nextShell = 5 + rand() * 11
        shellAge = 0
        shellStrength = 0.45 + rand() * 0.55
        const bearing = -Math.PI / 2 + (rand() - 0.5) * 2.2 // mostly over the enemy lines
        shellDir.set(Math.sin(bearing), 0.06, -Math.cos(bearing)).normalize()
        flashDir.value.copy(shellDir)
        const detail: Shellfire = { bearing, distance: 1200 + rand() * 3500, strength: shellStrength }
        dispatchEvent(new CustomEvent(SHELLFIRE_EVENT, { detail }))
        // The report and the pressure wave reach the wearer together.
        const timer = setTimeout(() => {
          reports.delete(timer)
          dispatchEvent(new CustomEvent(SHELL_REPORT_EVENT, { detail }))
        }, Math.min(6, detail.distance / 343) * 1000)
        reports.add(timer)
      }
      if (Number.isFinite(shellAge)) {
        shellAge += dt
        // A bright first flash, a flicker, then the glow dies.
        const k = shellStrength * (Math.exp(-shellAge * 7) + 0.35 * Math.exp(-shellAge * 2.2) * (0.7 + 0.3 * Math.sin(shellAge * 40)))
        flash.value = ctx.state.dark ? 0 : k
        glow.intensity = 0.22 * k
        glow.position.copy(shellDir).multiplyScalar(50).setY(8)
        if (shellAge > 3) shellAge = Infinity
      } else {
        flash.value = 0
        glow.intensity = 0
      }
    },
    dispose() {
      active = false
      for (const mesh of backdrop.children) {
        if (!(mesh instanceof THREE.Mesh)) continue
        mesh.geometry.dispose()
        const mat = mesh.material as THREE.MeshStandardMaterial
        mat.map?.dispose()
        mat.normalMap?.dispose()
        mat.roughnessMap?.dispose()
        mat.dispose()
      }
      for (const timer of reports) clearTimeout(timer)
      reports.clear()
      scene.remove(world)
      ring.dispose()
      scene.fog = previousFog
      scene.background = previousBackground
      for (const light of [...lights, fill, daylight, glow]) {
        const i = ctx.state.lights.indexOf(light)
        if (i >= 0) ctx.state.lights.splice(i, 1)
        light.dispose()
      }
      world.traverse(o => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose() })
      ;(sky.material as THREE.Material).dispose()
      for (const g of geometries) g.dispose()
      line.dispose()
      M.dispose()
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let world: ReturnType<typeof buildTrench> | undefined
  api.register({
    order: -200,
    replaces: 'trench',
    onInit(ctx) { world = buildTrench(ctx) },
    onUpdate(dt, state) { world?.update(dt, state.time) },
    dispose() {
      world?.dispose()
      world = undefined
    },
  })
}
