// The trench segment: a WW1 fire trench under low cloud, two bays and a traverse
// (layout.ts), cut into wet ground, revetted with planks, posts and iron,
// sandbagged along the parapet, with duckboards over the mud, standing water,
// two hurricane lamps and distant shellfire on the horizon. Replaces the
// host's flat blockout while it stays healthy.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { fieldPose, placeField, type FieldProp } from '../../../engine/fieldkit.ts'
import type { TrenchAPI, TrenchContext } from '../registry.ts'
import {
  DUCKBOARDS, MOUTH, STEPS, TRENCH, WALLS, groundCells, wallFace, type Rect, type Wall,
} from '../layout.ts'
import { fieldHeight, wireGap } from '../battlefield.ts'
import { createTrenchMaterials, type TrenchMaterials } from '../trenchMaterials.ts'

/** Distant guns: a flash on the horizon, then (audio) a rumble after the sound's travel time. */
export const SHELLFIRE_EVENT = 'bodycam-trench:shellfire'
export interface Shellfire { bearing: number; distance: number; strength: number }
export const SHELL_REPORT_EVENT = 'bodycam-trench:shell-report'

const MUD_TILE = 1.6
const PLANK_TOP = 1.45

/** Small deterministic generator, so the trench is the same every visit. */
function random(seed: number) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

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

interface Lamp { light: THREE.PointLight; glass: THREE.Mesh; base: number; phase: number }

function buildTrench(ctx: TrenchContext) {
  const { scene, settings } = ctx
  const lite = settings.quality === 'low'
  const M: TrenchMaterials = createTrenchMaterials(settings.quality)
  const root = new THREE.Group()
  root.name = 'Trench segment'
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

  // ---- floor: mud in the bottom, slightly uneven, wetter in the low middle
  {
    const list: THREE.BufferGeometry[] = []
    for (const r of [
      { x0: -1.1, x1: 1.1, z0: -8.2, z1: 4.2 }, { x0: 0.8, x1: 3.0, z0: -14, z1: -6 }, { x0: -1.1, x1: 1.1, z0: -24.2, z1: -11.8 },
    ] satisfies Rect[]) {
      const w = r.x1 - r.x0, d = r.z1 - r.z0
      const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / 0.2), Math.ceil(d / 0.2)).rotateX(-Math.PI / 2)
      const p = g.getAttribute('position'), uv = g.getAttribute('uv')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + (r.x0 + r.x1) / 2, z = p.getZ(i) + (r.z0 + r.z1) / 2
        p.setXYZ(i, x, TRENCH.mud + 0.025 * smoothNoise(x * 2.2, z * 1.7), z)
        uv.setXY(i, x / MUD_TILE, z / MUD_TILE)
      }
      // Less skylight reaches the mud beneath the walkway and runners.
      const shade = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i)
        let light = 1
        for (const d of DUCKBOARDS) {
          const edge = Math.max(d.x0 - x, x - d.x1, d.z0 - z, z - d.z1)
          light = Math.min(light, 0.19 + 0.81 * THREE.MathUtils.smoothstep(edge, -0.12, 0.17))
        }
        shade.setXYZ(i, light, light, light)
      }
      g.setAttribute('color', shade)
      g.computeVertexNormals()
      list.push(g)
    }
    add(merged(list), M.wetMud, false, 'Trench mud')
  }

  // ---- standing water beside the boards
  for (const [x, z, r] of [[0.72, -1.4, 0.34], [-0.3, -4.6, 0.26], [0.74, -6.9, 0.42], [2.5, -9.6, 0.38],
    [1.25, -10.8, 0.3], [0.72, -16.2, 0.4], [-0.3, -19.6, 0.3], [0.7, 2.9, 0.26]]) {
    const g = new THREE.PlaneGeometry(2 * r * (1 + rand() * 0.6), 2 * r).rotateX(-Math.PI / 2).rotateY(rand() * Math.PI)
    g.translate(x, TRENCH.mud + 0.03, z)
    add(g, M.puddle, false, 'Standing water').renderOrder = 1
  }

  // ---- duckboards: slats across two runners, a few missing or sunk
  {
    const slat = new THREE.BoxGeometry(1, 0.028, 0.085)
    // Cut a single board from the vertical plank photo. Run its grain
    // across the walkway, keeping the top and sides at the same scale.
    const slatUV = slat.getAttribute('uv')
    for (let i = 0; i < slatUV.count; i++) {
      slatUV.setXY(i, 0.187 + 0.084 * slatUV.getY(i), slatUV.getX(i))
    }
    const runner = new THREE.BoxGeometry(0.06, 0.07, 1)
    const slats: THREE.Matrix4[] = [], runners: THREE.Matrix4[] = []
    const o = new THREE.Object3D()
    for (const d of DUCKBOARDS) {
      const alongZ = d.along === 'z'
      const length = alongZ ? d.z1 - d.z0 : d.x1 - d.x0
      const width = alongZ ? d.x1 - d.x0 : d.z1 - d.z0
      const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2
      for (let s = 0.06; s < length - 0.04; s += 0.115) {
        if (rand() < 0.035) continue // a missing slat
        const sunk = rand() < 0.08 ? 0.03 : 0
        o.position.set(alongZ ? cx : d.x0 + s, TRENCH.floor - 0.014 - sunk - rand() * 0.008, alongZ ? d.z0 + s : cz)
        o.rotation.set((rand() - 0.5) * 0.04, (alongZ ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05 + sunk)
        o.scale.set(width * (0.96 + rand() * 0.06), 1, 1)
        o.updateMatrix()
        slats.push(o.matrix.clone())
      }
      for (const side of [-0.36, 0.36]) {
        o.position.set(alongZ ? cx + side * width : cx, TRENCH.floor - 0.063, alongZ ? cz : cz + side * width)
        o.rotation.set(0, alongZ ? 0 : Math.PI / 2, 0)
        o.scale.set(1, 1, length)
        o.updateMatrix()
        runners.push(o.matrix.clone())
      }
    }
    for (const [g, list, name] of [[slat, slats, 'Duckboard slats'], [runner, runners, 'Duckboard runners']] as const) {
      const mesh = new THREE.InstancedMesh(keep(g), M.duckboard, list.length)
      list.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, new THREE.Color().setScalar(g === slat ? 0.54 + 0.5 * weather() : 0.32))
      })
      mesh.castShadow = mesh.receiveShadow = true
      mesh.name = name
      root.add(mesh)
    }
  }

  // ---- walls
  const bags: Bag[] = []
  const posts: THREE.Matrix4[] = []
  WALLS.forEach((w: Wall, i) => {
    const sandbagged = !lite && (w.kind === 'traverse' || w.kind === 'end')
    const iron = w.kind === 'rear' && wallFace(i).length > 7 && w.nx !== 0 && w.x0 > 2
    if (sandbagged) {
      // Sandbag revetment all the way up, earth showing behind the gaps.
      add(wallSurface(i, { y0: TRENCH.mud, y1: TRENCH.ground, tile: MUD_TILE, inset: -0.16 }), M.bank, false, 'Trench earth')
      bagCourses(i, TRENCH.mud, Math.ceil((TRENCH.ground - TRENCH.mud) / 0.122), 0, bags, rand)
    } else {
      add(wallSurface(i, { y0: TRENCH.mud, y1: PLANK_TOP, tile: MUD_TILE, corrugate: iron ? [0.012, 0.076] : undefined }),
        iron ? M.iron : M.planks, true, iron ? 'Corrugated revetment' : 'Plank revetment')
      add(wallSurface(i, { y0: PLANK_TOP - 0.02, y1: TRENCH.ground, tile: MUD_TILE, lumps: 0.035, inset: -0.015 }), M.bank, false, 'Trench earth')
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
    const courses = w.kind === 'front' ? 4 : w.kind === 'rear' ? 2 : 1
    bagCourses(i, TRENCH.ground - 0.065, courses, 0.05, bags, rand, true)
  })
  {
    const post = new THREE.CylinderGeometry(0.055, 0.065, 1.84, 7)
    const mesh = new THREE.InstancedMesh(keep(post), M.post, posts.length)
    posts.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = 'Revetment posts'
    root.add(mesh)
  }
  {
    const mesh = new THREE.InstancedMesh(keep(sandbagGeometry(lite)), M.sack, bags.length)
    const o = new THREE.Object3D()
    bags.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z)
      o.rotation.set(b.tilt, b.yaw, b.roll, 'YXZ')
      o.scale.setScalar(b.scale)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
      mesh.setColorAt(i, new THREE.Color().setScalar((0.65 + 0.43 * weather()) * (0.65 + 0.35 * Math.min(1, b.y / TRENCH.ground))))
    })
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = 'Sandbags'
    root.add(mesh)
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
    add(merged(boards), M.duckboard, true, 'Fire step')
    add(merged(battens), M.post, true, 'Step posts')
    const front = new THREE.PlaneGeometry(length, h - TRENCH.mud, n, 2).rotateY(Math.PI / 2)
    const uv = front.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * length / MUD_TILE, uv.getY(i) * (h - TRENCH.mud) / MUD_TILE)
    }
    front.translate(s.x1, (h + TRENCH.mud) / 2, (s.z0 + s.z1) / 2)
    add(front, M.planks, true, 'Fire step board')
    for (const [z, dir] of [[s.z0, -1], [s.z1, 1]] as const) {
      const end = new THREE.PlaneGeometry(s.x1 - s.x0 + 0.05, h - TRENCH.mud)
      if (dir < 0) end.rotateY(Math.PI)
      end.translate((s.x0 + s.x1) / 2 - 0.025, (h + TRENCH.mud) / 2, z)
      add(end, M.bank, false, 'Fire step end')
    }
  }

  // ---- the ground above, out to the horizon
  {
    // Keep the close grid inside the fight. The outer strips need only a
    // handful of rows, with matching vertices where they join the field.
    const edge = MOUTH[0].x0
    const cells: Rect[] = []
    for (const r of groundCells()) {
      if (r.x1 > edge) { cells.push(r); continue }
      const xs = [r.x0, -28, r.x1]
      const zs = [r.z0, ...[-27, 7].filter(z => z > r.z0 && z < r.z1), r.z1]
      for (let i = 1; i < xs.length; i++) {
        for (let j = 1; j < zs.length; j++) {
          cells.push({ x0: xs[i - 1], x1: xs[i], z0: zs[j - 1], z1: zs[j] })
        }
      }
    }
    const list = cells.map(r => {
      const w = r.x1 - r.x0, d = r.z1 - r.z0
      const field = r.x1 <= edge
      const spacing = lite ? 0.35 : 0.24
      const g = new THREE.PlaneGeometry(w, d,
        field && r.x0 >= -28 ? Math.ceil(w / spacing) : Math.min(24, Math.ceil(w / 2)),
        field && r.z0 >= -27 && r.z1 <= 7 ? Math.ceil(d / spacing) : Math.min(24, Math.ceil(d / 2))).rotateX(-Math.PI / 2)
      const p = g.getAttribute('position'), uv = g.getAttribute('uv')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + (r.x0 + r.x1) / 2, z = p.getZ(i) + (r.z0 + r.z1) / 2
        // Shell-torn further out, level at the lip so the walls meet it.
        const far = Math.min(1, Math.max(0, (Math.min(Math.abs(x + 0.2), Math.abs(x - 1.9)) - 2) / 6))
        p.setXYZ(i, x, field ? fieldHeight(Math.min(x, edge), z) : TRENCH.ground + far * 0.35 * smoothNoise(x * 0.35, z * 0.3), z)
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
    const doorWall = WALLS.findIndex(w => w.kind === 'rear' && w.nx === -1 && w.z0 < -20)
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

    // Barbed wire on pickets out in front: silhouettes against the sky.
    const pickets: THREE.BufferGeometry[] = []
    const wire: number[] = []
    for (let z = 5; z > -28; z -= 2.6) {
      for (const x of [-4.2, -6.3]) {
        const px = x + (rand() - 0.5) * 0.5, pz = z + (rand() - 0.5) * 0.6
        if (wireGap(pz)) continue
        const h = 0.9 + rand() * 0.4
        pickets.push(new THREE.CylinderGeometry(0.02, 0.025, h, 5).rotateZ((rand() - 0.5) * 0.3).translate(px, TRENCH.ground + h / 2 - 0.05, pz))
      }
    }
    for (const x of [-4.2, -6.3]) {
      for (const level of [0.35, 0.7, 1.0]) {
        let prev: [number, number, number] | null = null
        for (let z = 5; z > -28; z -= 0.35) {
          if (wireGap(z)) { prev = null; continue }
          const sag = 0.08 * Math.sin(((z % 2.6) / 2.6) * Math.PI)
          const p: [number, number, number] = [x + 0.12 * Math.sin(z * 2.1 + level * 5), TRENCH.ground + level - sag + (rand() - 0.5) * 0.04, z]
          if (prev) wire.push(...prev, ...p)
          prev = p
        }
      }
    }
    add(merged(pickets), M.post, false, 'Wire pickets')
    const wg = keep(new THREE.BufferGeometry())
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3))
    const lines = new THREE.LineSegments(wg, M.wire)
    lines.name = 'Barbed wire'
    root.add(lines)
  }

  // The shattered tree line silhouettes the far trench. Keep the trunks
  // behind the rifles or outside the sector so they cannot interrupt a rush.
  let active = true
  const skyline: [FieldProp, THREE.Matrix4][] = []
  const grove = random(318)
  for (let i = 0; i < (lite ? 11 : 22); i++) {
    const x = -26.2 - grove() * 6, z = grove() * 54 - 37
    skyline.push([i % 3 === 0 ? 'snag_a' : i % 3 === 1 ? 'snag_b' : 'snag_c',
      fieldPose(x, fieldHeight(x, z) - 0.3, z, grove() * 6, 0.56 + grove() * 0.61, grove() * 0.2 - 0.1)])
  }
  for (const [x, z] of [[-11, 6], [-18, 9], [-13, -28], [-9, -31]]) {
    skyline.push(['snag_b', fieldPose(x, fieldHeight(x, z) - 0.32, z, grove() * 6, 0.83)])
  }
  if (!lite) skyline.push(['ruin_a', fieldPose(-34, 1.7, -7, -0.4, 0.9)])
  const backdrop = new THREE.Group()
  root.add(backdrop)
  void placeField(backdrop, skyline, { tint: 0x766b60, alive: () => active })

  // ---- hurricane lamps hung on the revetment posts
  const lamps: Lamp[] = []
  function lamp(x: number, y: number, z: number, intensity: number, phase: number) {
    const group = new THREE.Group()
    group.position.set(x, y, z)
    const cap = keep(new THREE.CylinderGeometry(0.035, 0.05, 0.04, 10).translate(0, 0.09, 0))
    const fount = keep(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).translate(0, -0.075, 0))
    const globe = keep(new THREE.SphereGeometry(0.045, 12, 8).scale(1, 1.35, 1))
    const bail = keep(new THREE.TorusGeometry(0.06, 0.003, 4, 14, Math.PI).translate(0, 0.1, 0))
    for (const g of [cap, fount, bail]) group.add(new THREE.Mesh(g, M.tin))
    const glass = new THREE.Mesh(globe, M.glass)
    group.add(glass)
    const light = new THREE.PointLight(0xff9a4a, intensity, 7.5, 2)
    light.position.set(0, 0, 0.02)
    group.add(light)
    root.add(group)
    lamps.push({ light, glass, base: intensity, phase })
    ctx.state.lights.push(light)
  }
  lamp(0.8, 1.62, -4.4, 1.5, 0)
  lamp(2.72, 1.55, -11.6, 1.3, 2.1)
  lamp(0.8, 1.6, -21.3, 1.1, 4.4)

  // ---- stratified overcast with a brighter, hazy horizon
  const flash = { value: 0 }, flashDir = { value: new THREE.Vector3(-1, 0.05, -0.3).normalize() }
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(90, 32, 16)), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { flash, flashDir, time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 dir;
      void main() {
        dir = normalize(position);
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
        vec3 grey = mix(vec3(0.38, 0.46, 0.55), vec3(1.7, 1.82, 1.88), smoothstep(0.18, 0.8, cloud));
        vec3 c = mix(vec3(1.95, 1.94, 1.87), grey, smoothstep(0.0, 0.65, h));
        // Shellfire behind the clouds: a wide warm glow toward its bearing.
        float toward = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(flashDir.x, 0.0, flashDir.z))), 0.0), 6.0);
        c += vec3(1.7, 0.8, 0.28) * flash * toward * (1.0 - smoothstep(0.0, 0.45, h)) * (0.6 + 0.6 * cloud);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  sky.name = 'Overcast sky'
  sky.renderOrder = -10
  sky.frustumCulled = false
  root.add(sky)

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
  root.add(fill, daylight, daylight.target, glow)
  ctx.state.lights.push(fill, daylight, glow)

  const previousFog = scene.fog
  const previousBackground = scene.background
  scene.fog = new THREE.FogExp2(0xc5c9c9, 0.02)
  scene.background = new THREE.Color(0xdfe4e6)
  scene.add(root)

  const reports = new Set<ReturnType<typeof setTimeout>>()
  let nextShell = 3 + rand() * 5, shellAge = Infinity, shellStrength = 0
  const shellDir = new THREE.Vector3()
  return {
    update(dt: number, time: number) {
      sky.position.copy(ctx.state.player.position)
      sky.material.uniforms.time.value = time
      for (const l of lamps) {
        // A wick in a draught: slow breathing plus a quick gutter now and then.
        const t = time + l.phase
        const flicker = 0.9 + 0.06 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 7.9 + Math.sin(t * 1.3) * 2) + 0.03 * Math.sin(t * 17.3)
        l.light.intensity = l.base * flicker
        ;(l.glass.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.4
      }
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
      scene.remove(root)
      scene.fog = previousFog
      scene.background = previousBackground
      for (const light of [...lamps.map(l => l.light), fill, daylight, glow]) {
        const i = ctx.state.lights.indexOf(light)
        if (i >= 0) ctx.state.lights.splice(i, 1)
        light.dispose()
      }
      root.traverse(o => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose() })
      ;(sky.material as THREE.Material).dispose()
      for (const g of geometries) g.dispose()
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
