import * as THREE from 'three'
import { Body } from '../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../engine/character.ts'
import { meterBeam } from './asylumMaterials.ts'
import { mouthful, seededEdge, type Feed } from './feeding.ts'
import { MEAT } from './feedingRig.ts'
import { PARTNER_MODEL, dutyTint } from './partnerUniform.ts'

/** Soaked cloth and skin around the wound. World space: the body stays put. */
function soak(material: THREE.MeshStandardMaterial, wound: THREE.Vector3) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.wound = { value: wound }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoak;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSoak = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoak;\nuniform vec3 wound;')
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        float edge = 0.05 * sin(vSoak.x * 41.0 + 2.0 * sin(vSoak.z * 29.0)) + 0.03 * sin(vSoak.z * 67.0 + vSoak.y * 53.0);
        float wet = 1.0 - smoothstep(0.2, 0.33, distance(vSoak, wound) + edge);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.0035, 0.0025), 0.93 * wet);
        roughnessFactor = mix(roughnessFactor, 0.2, wet);
      `)
  }
  material.customProgramCacheKey = () => key + '|bodycam-soaked'
}

function pool() {
  const edge = seededEdge(48), position = [0, 0, 0], color = [1, 1, 1, 1], index: number[] = []
  for (const [ring, alpha] of [[0.9, 1], [1, 0]]) {
    edge.forEach((r, i) => {
      const a = 2 * Math.PI * i / edge.length
      position.push(Math.cos(a) * r * ring * 0.62, 0, Math.sin(a) * r * ring * 0.42)
      color.push(1, 1, 1, alpha)
    })
  }
  const n = edge.length
  for (let i = 0; i < n; i++) {
    const a = 1 + i, b = 1 + (i + 1) % n
    index.push(0, b, a, a, b, a + n, b, b + n, a + n)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  geometry.setIndex(index)
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(0.036, 0.0025, 0.002), roughness: 0.13, vertexColors: true,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Blood under the first victim'
  mesh.receiveShadow = true
  return mesh
}

/** The wound from the model's origin once it is on its back, head at -Z. */
const BELLY = -0.74
/** The clip leaves the spine at floor level. Raise the back onto it. */
const BACK = 0.045

export interface Victim {
  /** Shaped like the trial's zombies, so they can trip over it. */
  entry: { root: THREE.Object3D; alive: false }
  /** Lies the body across a zombie on its knees at x, z. */
  lay(scene: THREE.Object3D, x: number, z: number, heading: number, floor: number): void
  /** Drags the body about by the wound. */
  tug(state: Feed): void
  dispose(): void
}

/** One of the wearer's own, on their back across the hall. Shares the
 * partner's model, so there is nothing more to download. */
export async function loadVictim(low: boolean): Promise<Victim> {
  const character: Character = await loadCharacter(PARTNER_MODEL, { lod: low })
  if (low) {
    await character.detail.loaded
    setDetail(character, 'low')
  }
  const { root, detail } = character
  const meshes = [...detail.high, ...detail.low, ...detail.far]
  const wound = new THREE.Vector3(), base = new THREE.Vector3(), way = new THREE.Vector3()
  for (const mesh of meshes) {
    const material = mesh.material as THREE.MeshStandardMaterial
    const tint = dutyTint(mesh.name, material.name)
    if (tint) material.color.setRGB(...tint)
    else material.color.setRGB(0.5, 0.56, 0.6) // the blood has left the face
    soak(material, wound)
  }
  root.name = 'First victim'
  const blood = pool()
  const body = new Body(character)
  body.playOnce('Death01', 0)
  body.update(10)

  return {
    entry: { root, alive: false },
    lay(scene, x, z, heading, floor) {
      way.set(Math.sin(heading), 0, Math.cos(heading))
      const turn = heading + Math.PI / 2 + 0.16 // legs out to its left, not quite square
      const wx = x + way.x * MEAT.ahead, wz = z + way.z * MEAT.ahead
      root.rotation.y = turn
      base.set(wx - Math.sin(turn) * BELLY, floor + BACK, wz - Math.cos(turn) * BELLY)
      wound.set(wx, floor + MEAT.height, wz)
      root.position.copy(base)
      blood.position.set(wx, floor + 0.004, wz)
      blood.rotation.y = turn + 0.5
      scene.add(root, blood)
      root.updateMatrixWorld(true)
    },
    tug(state) {
      const { pull } = mouthful(state)
      root.position.copy(base).addScaledVector(way, -0.035 * pull)
      root.updateMatrixWorld(true)
    },
    dispose() {
      body.mixer.stopAllAction()
      root.removeFromParent()
      blood.removeFromParent()
      blood.geometry.dispose()
      blood.material.dispose()
      const skeletons = new Set(meshes.map(mesh => mesh.skeleton))
      for (const mesh of meshes) (mesh.material as THREE.Material).dispose()
      for (const skeleton of skeletons) skeleton.dispose()
    },
  }
}
