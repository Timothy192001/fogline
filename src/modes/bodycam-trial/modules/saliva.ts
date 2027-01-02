import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { lipHeight } from '../deadSkin.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import {
  RIBBON, SPIT, advanceStrand, dry, findLip, makeStrand, openLip, ribbon, type Lip, type Mouth, type Strand,
} from '../saliva.ts'

type Entry = BodycamState['zombies'][number]
interface Drooler {
  /** Null for a head without a jaw. */
  skin: THREE.SkinnedMesh | null
  head: number
  lips: { upper: Lip; lower: Lip }[]
  strands: Strand[]
  was: Mouth[]
  /** The face's own uniform, once its shader exists. */
  gape?: { value: number }
}

const OFFSETS = [...SPIT.strings, ...SPIT.drool], EACH = OFFSETS.length
/** The hall never holds more than three at once. */
const MOST = 3
const v = new THREE.Vector3(), eye = new THREE.Vector3(), pose = new THREE.Matrix4()

function meet({ root }: Entry, seed: number): Drooler {
  const random = generator(seed)
  const o: Drooler = {
    skin: null, head: -1, lips: [], was: [],
    strands: OFFSETS.map((_, i) => makeStrand(i < SPIT.strings.length ? 'string' : 'drool', random)),
  }
  root.traverse(child => {
    const mesh = child as THREE.SkinnedMesh
    const jaw = mesh.isSkinnedMesh ? mesh.geometry.getAttribute('jaw') : undefined
    if (!jaw) return
    // The jaw opens in the shader. Listen in for how far.
    const material = mesh.material as THREE.Material, before = material.onBeforeCompile
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer)
      o.gape = shader.uniforms.gape as { value: number } | undefined
    }
    if (o.skin || !mesh.visible) return
    const { position, uv } = mesh.geometry.attributes
    const points = new Float32Array(position.count * 3), coords = new Float32Array(position.count * 2)
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).toArray(points, i * 3)
      coords.set([uv.getX(i), uv.getY(i)], i * 2)
    }
    const height = lipHeight(points, coords), head = mesh.skeleton.bones.findIndex(b => b.name === 'Head')
    if (height === null || head < 0) return
    const lips = OFFSETS.map(x => ({
      upper: findLip(points, jaw.array, height, x, false), lower: findLip(points, jaw.array, height, x, true),
    }))
    if (lips.some(l => !l.upper || !l.lower)) return
    o.lips = lips as Drooler['lips']
    o.head = head
    o.skin = mesh
  })
  return o
}

function build() {
  const strands = MOST * EACH, vertices = strands * RIBBON
  const data = {
    position: new Float32Array(vertices * 3), normal: new Float32Array(vertices * 3), color: new Float32Array(vertices * 4),
  }
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4]] as const) {
    geometry.setAttribute(name, new THREE.BufferAttribute(data[name], size).setUsage(THREE.DynamicDrawUsage))
  }
  const index: number[] = []
  for (let s = 0; s < strands; s++) {
    for (let row = 0; row < RIBBON / 2 - 1; row++) {
      const a = s * RIBBON + row * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  geometry.setIndex(index)
  // In the scene from the start, so the first charge doesn't wait for a shader.
  geometry.setDrawRange(0, 0)
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, depthWrite: false, roughness: 0.14, side: THREE.DoubleSide,
  })
  material.customProgramCacheKey = () => 'bodycam-saliva'
  material.onBeforeCompile = shader => {
    // The ribbon always faces the lens, whichever way round it was wound.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      // Clear in the middle, and solid wherever it glints.
      .replace('#include <opaque_fragment>', /* glsl */ `
        float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        float glint = max3(reflectedLight.directSpecular + reflectedLight.indirectSpecular);
        diffuseColor.a *= clamp(0.42 + 0.4 * rim + 3.0 * glint, 0.0, 1.0);
        #include <opaque_fragment>
      `)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Zombie saliva'
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  return { mesh, geometry, material, data }
}

export function registerBodycamModule({ scene, camera, renderer, settings, register }: BodycamAPI): void {
  const droolers = new Map<Entry, Drooler>()
  const bloody = settings.gore !== 'off'
  let kit: ReturnType<typeof build> | undefined

  /** Both lips and the chin where the head has carried them this frame. */
  function mouths({ skin, head, lips, gape }: Drooler, floor: number, alive: boolean): Mouth[] {
    const { bones, boneInverses } = skin!.skeleton
    bones[head].updateWorldMatrix(true, false)
    pose.multiplyMatrices(bones[head].matrixWorld, boneInverses[head]).multiply(skin!.bindMatrix)
    const open = gape?.value ?? 0.3
    const world = (lip: Lip) => v.fromArray(openLip(lip, open)).applyMatrix4(pose).toArray()
    const { y, z } = lips[0].lower
    const chin = { at: world({ x: 0, y: y - 0.03, z: z - 0.044, jaw: 1 }), radius: 0.046 }
    return lips.map(({ upper, lower }) => ({ upper: world(upper), lower: world(lower), chin, floor, alive }))
  }

  register({
    order: 13, // once the zombies have moved and deadSkin has hinged their jaws
    onInit() {
      kit = build()
      scene.add(kit.mesh)
    },
    onUpdate(dt, { zombies, player }) {
      if (!kit) return
      camera.getWorldPosition(eye)
      const lens = eye.toArray()
      const pixel = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, renderer.domElement.height)
      let drawn = 0
      for (const entry of zombies) {
        let o = droolers.get(entry)
        if (!o) droolers.set(entry, o = meet(entry, 5077 + 61 * droolers.size))
        if (!o.skin) continue
        if (!entry.root.visible || eye.distanceTo(entry.root.position) > SPIT.gone + 0.5) {
          if (o.was.length) o.strands.forEach(s => dry(s, s.random()))
          o.was = []
          continue
        }
        const now = mouths(o, player.position.y, entry.alive)
        const from = o.was[0]?.upper, to = now[0].upper
        // More than a stride at once is one being put somewhere else.
        if (!from || Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) > 0.6) {
          o.strands.forEach(s => dry(s, s.random()))
          o.was = now
        }
        if (drawn + EACH > MOST * EACH) continue
        o.strands.forEach((s, i) => {
          advanceStrand(s, o.was[i], now[i], dt)
          ribbon(s, lens, pixel, bloody, kit!.data, (drawn + i) * RIBBON)
        })
        o.was = now
        drawn += EACH
      }
      kit.geometry.setDrawRange(0, drawn * (RIBBON / 2 - 1) * 6)
      if (drawn) for (const name of ['position', 'normal', 'color']) kit.geometry.attributes[name].needsUpdate = true
    },
    dispose() {
      droolers.clear()
      if (!kit) return
      kit.mesh.removeFromParent()
      kit.geometry.dispose()
      kit.material.dispose()
      kit = undefined
    },
  })
}
