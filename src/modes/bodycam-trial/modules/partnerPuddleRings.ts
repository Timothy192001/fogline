import type { DataTexture, Mesh } from 'three'
import type { BodycamAPI } from '../registry.ts'
import type { PartnerStep } from '../partnerSteps.ts'
import { DECAY_SIDE, PartnerPuddleRings, type Receiver } from '../partnerPuddleRings.ts'
import { mirrorScale } from '../puddles.ts'

// asylumMaterials attaches decay during onBeforeCompile. Read its CPU
// pixels through the compiled material, without recompiling or GPU readback.
interface FloorProgram {
  uniforms?: { decay?: { value: DataTexture } }
}

export function registerBodycamModule(api: BodycamAPI) {
  if (!mirrorScale(api.settings.quality)) return
  const rings = new PartnerPuddleRings()

  function receiver(): Receiver | undefined {
    const hall = api.scene.children.find(o => o.visible && o.name === 'Asylum corridor')
    const floor = hall?.getObjectByName('Asylum floor') as Mesh | undefined
    if (!hall || !floor?.visible || Array.isArray(floor.material) || !floor.material?.visible) return
    const program = api.renderer.properties.get(floor.material) as FloorProgram
    const image = program.uniforms?.decay?.value?.image
    if (image?.width !== DECAY_SIDE || image.height !== DECAY_SIDE || !(image.data instanceof Uint8Array)) return
    return { hall: hall.id, floor: floor.id, pixels: image.data, mirror: floor.material.userData.mirror }
  }

  function onStep(event: Event) {
    const detail = (event as CustomEvent<PartnerStep>).detail
    if (!detail?.at) return
    const target = receiver()
    if (target) rings.land(target, api.state.time, detail.at, detail.speed)
  }

  api.register({
    order: 96, // puddles (95) ages and places other feet, then renders the mirror
    onInit() { window.addEventListener('bodycam:partner-step', onStep) },
    onBeforeRender() {
      // Only now is this frame's mirrorLevel known. Recheck the actual hall
      // and floor in case the receiver was replaced since the ankle landed.
      if (rings.queued) rings.flush(receiver())
    },
    dispose() {
      window.removeEventListener('bodycam:partner-step', onStep)
      rings.flush()
    },
  })
}
