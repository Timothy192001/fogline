import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { goreAmount } from '../spatter.ts'
import { Bodies, Landing, Sole, TRACKS, bootfalls, soleSheet, waterDepth, type Placed, type Print } from '../tracks.ts'

/** Must match the texture modules/asylum.ts builds the floor from. */
const SIDE = 256
const BOOT = 0, SHOE = 1

/** Every print in one draw. Four corners each, moulded flat on the tiles. */
function build() {
  const w = 64, h = 160
  const texture = new THREE.DataTexture(soleSheet(w, h), w * 2, h, THREE.RedFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4 // always seen at a slant
  texture.needsUpdate = true

  const geometry = new THREE.BufferGeometry()
  const corners = TRACKS.most * 4
  for (const [name, size] of [['position', 3], ['uv', 2], ['print', 4]] as const) {
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(corners * size), size).setUsage(THREE.DynamicDrawUsage))
  }
  const normal = new Float32Array(corners * 3)
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setIndex(Array.from({ length: TRACKS.most }, (_, n) => [0, 1, 2, 0, 2, 3].map(k => n * 4 + k)).flat())
  geometry.setDrawRange(0, 0)

  const now = { value: 0 }
  const material = new THREE.MeshStandardMaterial({
    map: texture, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  material.customProgramCacheKey = () => 'bodycam-tracks'
  material.onBeforeCompile = shader => {
    shader.uniforms.now = now
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 print;\nvarying vec4 vPrint;\nvarying vec2 vFloor;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPrint = print;\nvFloor = position.xz;')
    // `print` is water, blood, when it was made, and a number of its own.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', /* glsl */ `
        #include <common>
        varying vec4 vPrint;
        varying vec2 vFloor;
        uniform float now;
        float speck(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f *= f * (3.0 - 2.0 * f);
          #define H(o) fract(sin(dot(i + o, vec2(127.1, 311.7))) * 43758.55)
          return mix(mix(H(vec2(0, 0)), H(vec2(1, 0)), f.x), mix(H(vec2(0, 1)), H(vec2(1, 1)), f.x), f.y);
        }
      `)
      .replace('#include <map_fragment>', /* glsl */ `
        float sole = texture2D(map, vMapUv).r;
        float dry = smoothstep(0.0, ${TRACKS.dries.toFixed(1)}, now - vPrint.z);
        // A lighter load misses more of the tile.
        float load = max(vPrint.x, vPrint.y);
        float patchy = 0.6 * speck(vFloor * 60.0 + vPrint.w) + 0.4 * speck(vFloor * 190.0);
        float cover = smoothstep(0.0, 0.22, sole * (0.35 + load) - 0.62 * patchy * (1.15 - 0.6 * load));
        float red = vPrint.y / max(vPrint.x + vPrint.y, 0.001);
        red = smoothstep(0.05, 0.5, red);
        vec3 dirty = mix(vec3(0.010, 0.009, 0.007), vec3(0.030, 0.026, 0.019), dry);
        vec3 bloody = mix(vec3(0.075, 0.0045, 0.0035), vec3(0.030, 0.004, 0.003), dry);
        diffuseColor.rgb = mix(dirty, bloody, red);
        // Water goes and leaves its dirt. Blood stays where it is.
        float shown = mix(0.8 * (1.0 - 0.72 * dry), 0.92, red);
        diffuseColor.a = cover * shown * smoothstep(0.0, 0.45, load);
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.2, 0.7, dry);')
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Tracks'
  mesh.receiveShadow = true
  mesh.frustumCulled = false // they run the length of the hall
  mesh.renderOrder = -2 // under the contact shadows of the feet that made them
  mesh.userData.bodycamNoCollide = true
  mesh.raycast = () => {}
  let next = 0
  return {
    mesh, now,
    stamp(at: Placed, floor: number, { wet, blood }: Print, kind: number) {
      const { position, uv, print } = geometry.attributes as Record<string, THREE.BufferAttribute>
      const first = next * 4
      // Its inner edge is on the left of a right foot.
      const inward = at.foot ? -1 : 1
      const rx = -at.tz * inward * TRACKS.width / 2, rz = at.tx * inward * TRACKS.width / 2
      const fx = at.tx * TRACKS.length / 2, fz = at.tz * TRACKS.length / 2
      // Wind both feet the same way up, or one of them faces the ground.
      const loop = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      if (inward < 0) loop.reverse()
      loop.forEach(([u, v], i) => {
        position.setXYZ(first + i, at.x + u * rx + v * fx, floor + 0.002, at.z + u * rz + v * fz)
        uv.setXY(first + i, (kind + 0.5 + 0.49 * u) / 2, 0.5 + 0.5 * v)
        print.setXYZW(first + i, wet, blood, now.value, 37 * next)
      })
      for (const attribute of [position, uv, print]) {
        attribute.addUpdateRange(first * attribute.itemSize, 4 * attribute.itemSize)
        attribute.needsUpdate = true
      }
      geometry.setDrawRange(0, Math.max(geometry.drawRange.count, (next + 1) * 6))
      next = (next + 1) % TRACKS.most
    },
    clear() {
      next = 0
      geometry.setDrawRange(0, 0)
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

/** The shoes of a character, and whether each has just come down. */
class Feet {
  readonly soles = [new Sole(), new Sole()]
  private readonly bones: { ankle?: THREE.Object3D; ball?: THREE.Object3D; landing: Landing; at: { x: number; z: number } }[]
  private readonly trunk: (THREE.Object3D | undefined)[]
  private readonly last = new THREE.Vector3(NaN)
  /** Seconds since it fell. Negative once its blood has been counted. */
  private down = 0

  constructor(private readonly root: THREE.Object3D) {
    this.bones = ['l', 'r'].map(s => ({
      ankle: root.getObjectByName(`foot_${s}`), ball: root.getObjectByName(`ball_${s}`), landing: new Landing(), at: { x: NaN, z: NaN },
    }))
    this.trunk = ['pelvis', 'spine_03'].map(name => root.getObjectByName(name))
  }

  walk(dt: number): Placed[] {
    this.down = 0
    const { position } = this.root
    // Put back somewhere else, with clean shoes.
    if (!(position.distanceTo(this.last) < 1)) this.soles.forEach(s => s.wipe())
    this.last.copy(position)
    const landed: Placed[] = []
    this.bones.forEach(({ ankle, ball, landing, at }, foot) => {
      if (!ankle || !ball) return
      ankle.getWorldPosition(v)
      if (!landing.step(v.y - position.y, dt)) return
      if (Math.hypot(v.x - at.x, v.z - at.z) < TRACKS.again) return
      at.x = v.x
      at.z = v.z
      ball.getWorldPosition(w)
      const tx = w.x - v.x, tz = w.z - v.z, length = Math.hypot(tx, tz)
      if (length < 0.02) return // standing on its toes
      // The middle of the shoe is a little behind the ball of the foot.
      const x = tx / length, z = tz / length
      landed.push({ foot, x: w.x - 0.05 * x, z: w.z - 0.05 * z, tx: x, tz: z })
    })
    return landed
  }

  /** Where the trunk lies, on the one frame it has bled enough to matter. */
  bleed(dt: number): number[][] {
    if (this.down < 0) return []
    this.down += dt
    if (this.down < TRACKS.bleeds) return []
    this.down = -1
    return this.trunk.flatMap(bone => {
      if (!bone) return []
      bone.getWorldPosition(v)
      return [[v.x, v.z]]
    })
  }
}

const v = new THREE.Vector3(), w = new THREE.Vector3()

export function registerBodycamModule({ scene, settings, state, register }: BodycamAPI): void {
  const gore = goreAmount(settings.gore)
  const own = [new Sole(), new Sole()]
  const walkers = new WeakMap<THREE.Object3D, Feet>()
  let kit: ReturnType<typeof build> | undefined
  let hall: THREE.Object3D | undefined
  let pixels: Uint8Array | undefined
  let bodies = new Bodies()
  let stride = state.player.stride

  function feet(root: THREE.Object3D) {
    let found = walkers.get(root)
    if (!found) walkers.set(root, found = new Feet(root))
    return found
  }

  function press(soles: Sole[], landed: Placed[], floor: number, kind: number) {
    for (const at of landed) {
      const print = soles[at.foot].land(waterDepth(pixels!, SIDE, at.x, at.z), bodies.at(at.x, at.z))
      if (print) kit!.stamp(at, floor, print, kind)
    }
  }

  register({
    order: 32, // after the zombies, the partner and the camera have moved
    onInit() {
      kit = build()
      scene.add(kit.mesh)
      pixels = decayNoise(SIDE)
    },
    onUpdate(dt, { time, player, zombies }: BodycamState) {
      if (!kit) return
      kit.now.value = time
      const from = stride
      stride = player.stride
      if (!hall || hall.parent !== scene) {
        // Prints belong to the floor they were left on. The plain corridor
        // that stands in for it has no puddles.
        if (hall) {
          kit.clear()
          bodies = new Bodies()
        }
        hall = scene.getObjectByName('Asylum corridor')
        if (!hall) return
      }
      const floor = player.position.y
      if (!player.down) press(own, bootfalls(from, player), floor, BOOT)
      for (const { root, alive } of zombies) {
        if (!root.visible) continue
        const walker = feet(root)
        if (alive) press(walker.soles, walker.walk(dt), root.position.y, SHOE)
        else for (const [x, z] of walker.bleed(dt)) bodies.add(x, z, gore)
      }
      const partner = scene.children.find(child => child.name === 'Flashlight partner')
      if (partner?.visible) {
        const walker = feet(partner)
        press(walker.soles, walker.walk(dt), partner.position.y, BOOT)
      }
    },
    dispose() {
      kit?.dispose()
      kit = hall = pixels = undefined
    },
  })
}
