import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import {
  AIM_UNIFORM, SpillHooks, TORCH_UNIFORM, patchFragment, spillWanted, torchUniforms, unshadowedTier,
} from '../alcoveTorchSpill.ts'

// Auto and Low give the partner's torch no shadow map (modules/partner.ts),
// so its direct light reached the ward alcove's bed and back wall through
// solid plaster. Mask that one light on the ward's own surfaces, where a
// torch in the hall can only reach through the ajar doorway. The chest beam,
// both hazes, the lamps and the shadow-mapped tiers are left as they were.

// Batches with surfaces inside the ward. The ceiling sits above the beam and
// the wood is only the door itself, which the hall can see directly.
const SURFACES = ['Asylum wall', 'Asylum iron', 'Asylum floor'] as const
const HALL = 'Asylum corridor'
const BEAM = 'Partner flashlight'

type Shader = THREE.WebGLProgramParametersWithUniforms

export function registerBodycamModule({ scene, state, settings, register }: BodycamAPI): void {
  if (!unshadowedTier(settings.quality)) return

  const torch = new THREE.Vector4(), aim = new THREE.Vector4()
  const uniforms = { [TORCH_UNIFORM]: { value: torch }, [AIM_UNIFORM]: { value: aim } }
  let warned = false
  const hooks = new SpillHooks<Shader, THREE.WebGLRenderer, THREE.Material>(
    fragment => patchFragment(fragment, THREE.ShaderChunk.lights_fragment_begin),
    uniforms,
    () => {
      if (warned) return
      warned = true
      console.warn('Bodycam Trial: alcove torch mask skipped, three changed its spot light loop')
    },
  )
  const position = new THREE.Vector3(), target = new THREE.Vector3()
  let hall: THREE.Object3D | undefined

  function attached(object: THREE.Object3D) {
    for (let o = object.parent; o; o = o.parent) if (o === scene) return true
    return false
  }

  function partnerBeam() {
    for (const light of state.lights) {
      if (light instanceof THREE.SpotLight && light.name === BEAM && attached(light)) return light
    }
  }

  function attach(next: THREE.Object3D) {
    hall = next
    for (const child of next.children) {
      if (!(child instanceof THREE.Mesh) || !(SURFACES as readonly string[]).includes(child.name)) continue
      // A lit, single material. Anything else is not the asylum's batch.
      const material = child.material
      if (material instanceof THREE.MeshStandardMaterial) hooks.install(material)
    }
  }

  function release() {
    hooks.restoreAll()
    hall = undefined
    torch.set(0, 0, 0, 0)
  }

  register({
    // After the partner (15) has placed the torch for this frame, ahead of
    // the puddle mirror and any other pass that draws the ward.
    order: 20,
    onBeforeRender() {
      const next = scene.children.find(o => o.name === HALL)
      const beam = partnerBeam()
      if (!spillWanted({ hall: !!next, torch: !!beam, shadowed: !!beam?.castShadow })) {
        if (hall) release()
        return
      }
      if (next !== hall) {
        release()
        attach(next!)
      }
      // three takes the spot's uniforms from these same world matrices.
      beam!.getWorldPosition(position)
      beam!.target.getWorldPosition(target)
      const values = torchUniforms(position.toArray(), target.toArray(), beam!.distance)
      if (!values) torch.w = 0
      else {
        torch.fromArray(values.torch)
        aim.fromArray(values.aim)
      }
    },
    dispose: release,
  })
}
