import * as THREE from 'three'
import { DARK_FACE, FaceSwap, TORCH_FACE, pickLens, torchFace, type Face, type LensCandidate } from '../partnerTorchFace.ts'

// Structural subset of the trial registry, so this file builds without it.
interface FaceHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  register(hooks: {
    order: number
    onUpdate(dt: number): void
    onBeforeRender(): void
    dispose(): void
  }): void
}

/** The spotlight modules/partner.ts hangs in the partner's hand. */
const BEAM = 'Partner flashlight'

/** Dark pressed glass over a polished reflector. Lit like any other surface,
 * so the wearer's own light glints off it, with the bulb and reflector added
 * as emission across the disc. Matches faceRadiance() in ../partnerTorchFace.ts. */
function makeFace() {
  const uniforms = {
    faceCore: { value: 0 },
    faceFill: { value: 0 },
    faceSpread: { value: TORCH_FACE.spotNarrow as number },
    faceEmber: { value: 0 },
    faceTint: { value: new THREE.Color(1, 1, 1) },
  }
  const material = new THREE.MeshStandardMaterial({
    name: 'Partner torch face',
    color: new THREE.Color().setRGB(0.018, 0.02, 0.022),
    roughness: 0.14,
    metalness: 0,
    envMapIntensity: 0,
    // Only ever from the front. Behind the glass is the casing.
    side: THREE.FrontSide,
  })
  material.defines = { USE_UV: '' }
  material.customProgramCacheKey = () => 'bodycam-partner-torch-face'
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        uniform float faceCore, faceFill, faceSpread, faceEmber;
        uniform vec3 faceTint;
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        {
          float r = min(length(vUv - 0.5) * 2.0, 1.0);
          float bezel = 1.0 - smoothstep(0.84, 0.97, r);
          float bulb = exp(-r * r / ${(TORCH_FACE.bulb ** 2).toFixed(4)});
          float spot = exp(-r * r / (faceSpread * faceSpread));
          // The clipped heart of the bulb is white whatever the beam's tint.
          vec3 hot = mix(faceTint, vec3(1.0), 0.65);
          totalEmissiveRadiance = bezel * (hot * faceCore * bulb + faceTint * faceFill * spot
            + faceTint * faceEmber * (0.4 + 0.6 * (1.0 - r)));
          // The retaining ring is blackened steel, not glass.
          diffuseColor.rgb *= mix(0.55, 1.0, bezel);
        }
      `)
  }
  return { material, uniforms }
}

type Lens = THREE.Mesh<THREE.BufferGeometry, THREE.Material>

interface Bound {
  torch: THREE.Object3D
  beam: THREE.SpotLight
  lens: Lens
  face: ReturnType<typeof makeFace>
  /** The beam's intensity when the torch was found. */
  rated: number
  onDispose: () => void
}

function attached(object: THREE.Object3D, scene: THREE.Scene) {
  let node: THREE.Object3D | null = object
  while (node) {
    if (node === scene) return true
    node = node.parent
  }
  return false
}

function shown(object: THREE.Object3D) {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) return false
  return true
}

const box = new THREE.Box3(), size = new THREE.Vector3(), centre = new THREE.Vector3()
const axis = new THREE.Vector3(), normal = new THREE.Vector3(), origin = new THREE.Vector3()
const local = new THREE.Matrix4(), inverse = new THREE.Matrix4(), scale = new THREE.Vector3()

/** How a sibling of the beam measures up as its lens, in the torch's frame. */
function measure(part: THREE.Object3D, beam: THREE.SpotLight, torch: THREE.Object3D): LensCandidate | undefined {
  if (!(part instanceof THREE.Mesh) || part instanceof THREE.InstancedMesh || part instanceof THREE.SkinnedMesh) return
  if (Array.isArray(part.material) || part.material instanceof THREE.ShaderMaterial) return
  const geometry = part.geometry as THREE.BufferGeometry
  if (!geometry.attributes.position || !geometry.attributes.uv) return
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  box.copy(geometry.boundingBox!)
  // Into torch space, so a scaled or turned part is measured as it is drawn.
  local.copy(inverse.copy(torch.matrixWorld).invert()).multiply(part.matrixWorld)
  scale.setFromMatrixScale(local)
  box.getSize(size).multiply(scale)
  const sides = [size.x, size.y, size.z].sort((a, b) => a - b)
  box.getCenter(centre).applyMatrix4(local)
  // A flat disc's normal is its thinnest local axis. CircleGeometry faces +Z.
  const thinnest = size.z <= size.x && size.z <= size.y ? 2 : size.y <= size.x ? 1 : 0
  normal.setFromMatrixColumn(local, thinnest).normalize()
  beam.getWorldPosition(origin).applyMatrix4(inverse)
  axis.copy(beam.target.getWorldPosition(axis)).applyMatrix4(inverse).sub(origin).normalize()
  return {
    radius: sides[2] / 2,
    roundness: sides[2] / Math.max(sides[1], 1e-6),
    depth: sides[0],
    offset: centre.distanceTo(origin),
    alignment: normal.dot(axis),
    plain: true,
  }
}

/** The partner's lens, if they have joined and carry their torch. */
function locate(scene: THREE.Scene) {
  const beam = scene.getObjectByName(BEAM)
  if (!(beam instanceof THREE.SpotLight) || !beam.parent || !attached(beam, scene)) return
  const torch = beam.parent
  torch.updateWorldMatrix(true, true)
  const parts = torch.children.filter(child => child !== beam && child !== beam.target)
  const measured = parts.map(part => measure(part, beam, torch))
  const pick = pickLens(measured.map(m => m ?? { radius: 0, roundness: 0, depth: 0, offset: Infinity, alignment: -1, plain: false }))
  return pick < 0 ? undefined : { beam, torch, lens: parts[pick] as Lens }
}

const eye = new THREE.Vector3(), at = new THREE.Vector3(), aim = new THREE.Vector3(), toEye = new THREE.Vector3()

export function registerBodycamModule(api: FaceHost): void {
  const { scene, camera, renderer } = api
  const swap = new FaceSwap<THREE.Material>()
  let bound: Bound | undefined
  let pending: { lens: Lens; face: ReturnType<typeof makeFace> } | undefined
  let wait = 0, gone = false

  function unbind() {
    if (!bound) return
    bound.face.material.removeEventListener('dispose', bound.onDispose)
    swap.release()
    bound = undefined
  }

  /** Bind once the face has compiled, so the partner's arrival never hitches. */
  function adopt(found: NonNullable<ReturnType<typeof locate>>) {
    const { lens, beam, torch } = found
    if (pending?.lens === lens) return
    pending?.face.material.dispose()
    const face = makeFace()
    pending = { lens, face }
    const proxy = new THREE.Mesh(lens.geometry, face.material)
    const ready = () => {
      if (gone || pending?.face !== face) return
      pending = undefined
      // The torch may have gone, or the owner swapped its lens, meanwhile.
      if (lens.parent !== torch || beam.parent !== torch || !attached(torch, scene)) {
        face.material.dispose()
        return
      }
      unbind()
      const onDispose = () => {
        // The partner tore down first and disposed what it took for its lens.
        if (swap.ownerDisposed(face.material)) bound = undefined
      }
      face.material.addEventListener('dispose', onDispose)
      swap.bind(lens, face.material)
      bound = { torch, beam, lens, face, rated: beam.intensity, onDispose }
    }
    // A failed warm-up only costs the hitch it was meant to avoid.
    let warm: Promise<unknown>
    try { warm = renderer.compileAsync(proxy, camera, scene) } catch { warm = Promise.resolve() }
    warm.then(ready, ready)
  }

  function stillHeld(b: Bound) {
    return swap.held() && b.lens.parent === b.torch && b.beam.parent === b.torch && attached(b.torch, scene)
  }

  function shine(b: Bound): Face {
    const { beam, lens } = b
    if (!(b.rated > 0) && beam.intensity > 0) b.rated = beam.intensity
    lens.updateWorldMatrix(true, false)
    beam.updateWorldMatrix(true, false)
    beam.target.updateWorldMatrix(true, false)
    camera.getWorldPosition(eye)
    lens.getWorldPosition(at)
    toEye.subVectors(eye, at)
    if (toEye.lengthSq() < 1e-8) return DARK_FACE
    toEye.normalize()
    beam.getWorldPosition(aim)
    axis.copy(beam.target.getWorldPosition(axis)).sub(aim)
    if (axis.lengthSq() < 1e-10) return DARK_FACE
    axis.normalize()
    normal.setFromMatrixColumn(lens.matrixWorld, 2).normalize()
    return torchFace({
      intensity: beam.intensity,
      rated: b.rated,
      on: shown(beam) && shown(lens),
      off: Math.acos(Math.min(1, Math.max(-1, axis.dot(toEye)))),
      facing: normal.dot(toEye),
      cone: beam.angle,
      penumbra: beam.penumbra,
    })
  }

  api.register({
    order: 52, // after the partner has aimed and the glare has read its light
    onUpdate(dt) {
      if (bound && !stillHeld(bound)) {
        // Partner gone, rejoined or re-dressed. Hand the lens back and look again.
        unbind()
        wait = 0
      }
      if (bound) return
      wait -= dt
      if (wait > 0) return
      wait = TORCH_FACE.scanInterval
      const found = locate(scene)
      if (found) adopt(found)
    },
    onBeforeRender() {
      if (!bound) return
      if (!stillHeld(bound)) {
        unbind()
        return
      }
      const face = shine(bound)
      const u = bound.face.uniforms
      u.faceCore.value = face.core
      u.faceFill.value = face.fill
      u.faceSpread.value = face.spread
      u.faceEmber.value = face.ember
      u.faceTint.value.copy(bound.beam.color)
    },
    dispose() {
      gone = true
      unbind()
      pending?.face.material.dispose()
      pending = undefined
    },
  })
}
