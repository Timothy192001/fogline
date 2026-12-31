// WW1 night line. Build the close revetments once for both armies.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext } from '../registry.ts'
import { TRENCH, WALLS, wallFace, type Wall } from '../layout.ts'
import { FRONT, PORTS, SHELTERS, random } from '../battlefield.ts'
import { sections, joinery } from '../earthworks.ts'
import { buildField } from '../fieldScene.ts'
import { createTrenchMaterials, type TrenchMaterials } from '../trenchMaterials.ts'

/** Distant guns: a flash on the horizon, then (audio) a rumble after the sound's travel time. */
export const SHELLFIRE_EVENT = 'bodycam-trench:shellfire'
export interface Shellfire { bearing: number; distance: number; strength: number }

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
  const L = 0.48, H = 0.148, D = 0.27
  const g = new THREE.BoxGeometry(L, H, D, lite ? 2 : 4, 2, 2)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (L / 2), y = p.getY(i) / (H / 2), z = p.getZ(i) / (D / 2)
    // Round off the edges, belly out the long faces, pinch toward the ends.
    const end = Math.abs(x) ** 3
    const belly = 1 + 0.16 * (1 - x * x) * (1 - y * y)
    p.setX(i, p.getX(i) * (1 - 0.06 * Math.abs(y) * Math.abs(z)))
    p.setY(i, p.getY(i) * (1 - 0.22 * end) * (1 - 0.12 * Math.abs(z) ** 4) + (y < 0 ? 0.012 * (1 - Math.abs(z)) : 0))
    p.setZ(i, p.getZ(i) * belly * (1 - 0.22 * end))
  }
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
        scale: 0.93 + rand() * 0.15,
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
  root.name = 'Trench segment'
  const geometries: THREE.BufferGeometry[] = []
  const rand = random(1917)
  const keep = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g }
  const line = sections(root, lite)
  joinery(line, M, lite)
  const distant: THREE.Matrix4[] = []
  // ---- walls
  const bags: Bag[] = []
  const posts: THREE.Matrix4[] = []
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
    if (w.kind === 'shelter') return
    const courses = w.kind === 'front' ? 5 : w.kind === 'rear' ? 3 : 1
    // At range keep only the parapet silhouette. Leave the firing slits open.
    const count = Math.ceil(wallFace(i).length / 0.66)
    const o = new THREE.Object3D()
    for (let j = 0; j < count; j++) {
      const p = facePoint(i, (j + 0.5) / count, TRENCH.ground)
      if (w.kind === 'front' && PORTS.some(port => Math.abs(p.z - port) < 1.07)) continue
      const h = courses * 0.12
      o.position.set(p.x - w.nx * 0.19, 1.94 + h * 0.5, p.z - w.nz * 0.19)
      o.scale.set(0.39, h, wallFace(i).length / count + 0.055)
      o.rotation.y = w.nx ? 0 : Math.PI / 2
      o.updateMatrix()
      distant.push(o.matrix.clone())
    }
    bagCourses(i, TRENCH.ground - 0.065, courses, 0.05, bags, rand, true)
  })
  line.instances(new THREE.CylinderGeometry(0.055, 0.065, 1.84, 8), M.post, posts, 'Revetment posts')
  line.instances(new THREE.BoxGeometry(), M.sack, distant, 'Distant parapet', true)
  const bag = new THREE.Object3D()
  line.instances(sandbagGeometry(lite), M.sack, bags.map(b => {
    bag.position.set(b.x, b.y, b.z)
    bag.rotation.set(b.tilt, b.yaw, b.roll, 'YXZ')
    bag.scale.setScalar(b.scale)
    bag.updateMatrix()
    return bag.matrix.clone()
  }), 'Sandbags')
  line.finish()

  // ---- hurricane lamps hung on the revetment posts
  const lamps: Lamp[] = []
  const cap = keep(new THREE.CylinderGeometry(0.035, 0.05, 0.04, 10).translate(0, 0.09, 0))
  const fount = keep(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).translate(0, -0.075, 0))
  const globe = keep(new THREE.SphereGeometry(0.045, 12, 8).scale(1, 1.35, 1))
  const bail = keep(new THREE.TorusGeometry(0.06, 0.003, 4, 14, Math.PI).translate(0, 0.1, 0))
  const lights = Array.from({ length: lite ? 2 : 3 }, () => new THREE.PointLight(0xffad60, 0, 7, 2))
  root.add(...lights)
  ctx.state.lights.push(...lights)
  const housings: THREE.Matrix4[] = []
  function lamp(x: number, y: number, z: number, base: number) {
    const at = new THREE.Vector3(x, y, z)
    housings.push(new THREE.Matrix4().makeTranslation(at))
    lamps.push({ at, base, phase: rand() * 6, distance: 0 })
  }
  for (const x of [0, FRONT]) {
    const side = x ? -1 : 1
    lamp(x + side * 0.8, 1.56, 0.24, 1.85)
    for (const z of PORTS) lamp(x + side * 0.79, 1.56, z - 4.4, x ? 2 : 3)
    for (const z of SHELTERS) lamp(x + side * 2.6, 1.54, z + 0.66, 2.1)
  }
  for (const g of [cap, fount, bail, globe]) {
    const mesh = new THREE.InstancedMesh(g, g === globe ? M.glass : M.tin, housings.length)
    housings.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.name = 'Hurricane lamps'
    root.add(mesh)
  }

  // ---- night sky: low overcast, a dull glow of fires along the horizon
  const flash = { value: 0 }, flashDir = { value: new THREE.Vector3(-1, 0.05, -0.3).normalize() }
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(90, 32, 16)), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { flash, flashDir },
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
      uniform float flash;
      uniform vec3 flashDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        float h = max(dir.y, 0.0);
        vec2 p = dir.xz / (0.25 + h) * 1.6;
        float cloud = noise(p) * 0.6 + noise(p * 2.3 + 4.0) * 0.3 + noise(p * 5.1) * 0.1;
        vec3 zenith = vec3(0.008, 0.013, 0.023);
        vec3 horizon = vec3(0.039, 0.046, 0.062);
        vec3 c = mix(horizon, zenith, smoothstep(0.0, 0.5, h));
        c *= 0.46 + 0.99 * cloud;
        // Shellfire behind the clouds: a wide warm glow toward its bearing.
        float toward = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(flashDir.x, 0.0, flashDir.z))), 0.0), 6.0);
        c += vec3(0.55, 0.36, 0.2) * flash * toward * (1.0 - smoothstep(0.0, 0.45, h)) * (0.6 + 0.6 * cloud);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }))
  sky.name = 'Night sky'
  sky.renderOrder = 1
  sky.frustumCulled = false
  root.add(sky)

  // A whisper of moonlight through the overcast, and the shellfire's spill.
  const moon = new THREE.DirectionalLight(0xb7cef0, 0.49)
  moon.position.set(-8, 20, -6)
  const glow = new THREE.DirectionalLight(0xffb070, 0)
  root.add(moon, glow)
  ctx.state.lights.push(moon, glow)

  const previousFog = scene.fog
  const previousBackground = scene.background
  scene.fog = new THREE.FogExp2(0x363944, lite ? 0.038 : 0.03)
  const field = buildField(root, M, lite, scene.fog)
  scene.background = new THREE.Color(0x020203)
  scene.add(root)

  let nextShell = 3 + rand() * 5, shellAge = Infinity, shellStrength = 0
  const shellDir = new THREE.Vector3()
  return {
    update(dt: number, time: number) {
      const eye = ctx.camera.position
      sky.position.copy(eye)
      line.update(eye)
      field.update(time, flash.value, eye)
      for (const l of lamps) l.distance = l.at.distanceToSquared(eye)
      lamps.sort((a, b) => a.distance - b.distance)
      lights.forEach((light, i) => {
        const l = lamps[i]
        light.position.copy(l.at)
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
      }
      if (Number.isFinite(shellAge)) {
        shellAge += dt
        // A bright first flash, a flicker, then the glow dies.
        const k = shellStrength * (Math.exp(-shellAge * 7) + 0.35 * Math.exp(-shellAge * 2.2) * (0.7 + 0.3 * Math.sin(shellAge * 40)))
        flash.value = ctx.state.dark ? 0 : k
        glow.intensity = 2.8 * k
        glow.position.copy(shellDir).multiplyScalar(50).setY(8)
        if (shellAge > 3) shellAge = Infinity
      } else {
        flash.value = 0
        glow.intensity = 0
      }
    },
    dispose() {
      scene.remove(root)
      scene.fog = previousFog
      scene.background = previousBackground
      for (const light of [...lights, moon, glow]) {
        const i = ctx.state.lights.indexOf(light)
        if (i >= 0) ctx.state.lights.splice(i, 1)
        light.dispose()
      }
      root.traverse(o => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose() })
      ;(sky.material as THREE.Material).dispose()
      for (const g of geometries) g.dispose()
      line.dispose()
      field.dispose()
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
