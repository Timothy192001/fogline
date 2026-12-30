import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import { TornSleeve } from '../tornSleeve.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'

type Actor = BodycamState['zombies'][number]

// Each column follows a group of warp threads. A short notch next to the
// longest tuft keeps the hem broken even when viewed almost edge on.
const hem = [0.55, 0.72, 0.68, 0.81, 0.74, 1, 0.94, 0.89, 0.57, 0.76, 0.66]
const rows = [0, 0.12, 0.26, 0.43, 0.61, 0.77, 0.91, 1]
const width = [1, 1.02, 0.94, 0.96, 0.83, 0.88, 0.73, 0.75]

// Invariant cut and creases in metres in the forearm frame.
const cut = rows.flatMap((row, r) => hem.map((length, i) => {
  const u = 2 * i / (hem.length - 1) - 1
  const t = row * length
  const fold = Math.sin(t * Math.PI)
  const ripple = Math.sin(u * 5 + 2 * t)
  const spread = 0.025 * u * width[r] + fold * 0.004
  const curl = fold * (0.011 + 0.005 * ripple) - (1 - t) * u * u * 0.008
  // A diagonal rip exposes the underside even looking along the seam.
  const twist = u * (0.014 + 0.008 * fold)
  return { t, spread, curl, twist }
}))

function weave() {
  const w = 64, h = 128
  const data = new Uint8Array(w * h * 4)
  let seed = 231
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const thread = (x + (y >> 1)) % 3 === 0 ? 22 : -8
      const fleck = (seed >>> 24) * 0.22
      const soil = 12 * Math.sin(x * 0.34 + y * 0.08) + 16 * Math.sin(x * 0.15 - y * 0.23)
      const i = (y * w + x) * 4
      data.fill(Math.min(255, 166 + thread + fleck + soil), i, i + 3)
      data[i + 3] = 255
    }
  }
  const map = new THREE.DataTexture(data, w, h)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

function strip() {
  const count = cut.length
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  geometry.setAttribute('position', position.setUsage(THREE.DynamicDrawUsage))
  const indices: number[] = [], colors: number[] = [], uv: number[] = []
  for (const [r, t] of rows.entries()) {
    for (const [i, length] of hem.entries()) {
      const j = r * hem.length + i
      if (r && i) indices.push(j - hem.length - 1, j - 1, j, j, j - hem.length, j - hem.length - 1)
      uv.push(i / (hem.length - 1), t * length)
      // Shadow in the folded root, worn yarn along the cut.
      const fade = r === 0 ? 0.32 : t === 1 ? 1.5 : 0.73 + 0.27 * t
      colors.push(0.118 * fade, 0.094 * fade, 0.066 * fade)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.96, map: weave(), vertexColors: true, side: THREE.DoubleSide,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  material.customProgramCacheKey = () => 'bodycam-metered'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Torn left sleeve'
  mesh.receiveShadow = true
  return mesh
}

class Sleeve {
  private readonly cloth = new TornSleeve()
  private readonly mesh = strip()
  private readonly from = new THREE.Vector3()
  private readonly to = new THREE.Vector3()
  private readonly outside = new THREE.Vector3()
  private readonly across = new THREE.Vector3()
  private readonly vertex = new THREE.Vector3()
  private readonly local = new THREE.Matrix4()

  constructor(root: THREE.Object3D, private readonly elbow: THREE.Bone, private readonly wrist: THREE.Bone) {
    root.add(this.mesh)
  }

  update({ root, alive }: Actor, reduced: boolean, dt: number) {
    const { cloth, mesh, from, to, outside, across, local, vertex } = this
    if (!root.visible) {
      mesh.visible = false
      cloth.reset()
      return
    }
    // One world matrix refresh follows IK, recoil and the ragdoll alike.
    this.wrist.getWorldPosition(to)
    from.setFromMatrixPosition(this.elbow.matrixWorld)
    // In this bind pose +Y runs to the wrist and the outside of the
    // sleeve lies between local -X and -Z. Carry its roll through the fall.
    outside.set(-1, 0, -1).transformDirection(this.elbow.matrixWorld)
    mesh.visible = cloth.pose(from, to, outside, alive, reduced, dt)
    if (!mesh.visible) return
    local.copy(root.matrixWorld).invert()
    const along = from.copy(cloth.along)
    outside.copy(cloth.out)
    across.crossVectors(along, outside)
    const lag = to.subVectors(cloth.tip, cloth.rest)

    // The folded lip stands proud of the arm. More of the lag reaches each
    // successive row, down to the single longest thread at the actual tip.
    const position = mesh.geometry.getAttribute('position')
    const { seam, rest } = cloth
    for (let i = 0; i < cut.length; i++) {
      const { t, spread, curl, twist } = cut[i]
      vertex.lerpVectors(seam, rest, t)
        .addScaledVector(across, spread)
        .addScaledVector(outside, curl)
        .addScaledVector(along, twist)
        .addScaledVector(lag, t * t)
        .applyMatrix4(local)
      position.setXYZ(i, vertex.x, vertex.y, vertex.z)
    }
    position.needsUpdate = true
    mesh.geometry.computeVertexNormals()
    mesh.geometry.computeBoundingSphere()
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
  }
}

function fit(root: THREE.Object3D) {
  // The first swipe is left handed. Don't switch sides on alternate swipes.
  const elbow = root.getObjectByName('lowerarm_l') as THREE.Bone | undefined
  const wrist = root.getObjectByName('hand_l') as THREE.Bone | undefined
  if (!elbow?.isBone || !wrist?.isBone || wrist.parent !== elbow) return null
  return new Sleeve(root, elbow, wrist)
}

export function registerBodycamModule(api: BodycamAPI) {
  const sleeves = new Map<Actor, Sleeve | null>()
  api.register({
    order: 13, // after zombie animation and skin changes
    onUpdate(dt, { zombies }) {
      for (const [actor, sleeve] of sleeves) {
        if (!zombies.includes(actor)) {
          sleeve?.dispose()
          sleeves.delete(actor)
        }
      }
      for (const actor of zombies) {
        if (actor.root.name !== 'rb_zombie_2') continue
        if (!sleeves.has(actor)) sleeves.set(actor, fit(actor.root))
        sleeves.get(actor)?.update(actor, api.reducedMotion, dt)
      }
    },
    dispose() {
      for (const sleeve of sleeves.values()) sleeve?.dispose()
      sleeves.clear()
    },
  })
}
