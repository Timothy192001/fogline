import { BufferAttribute, Mesh, Vector3 } from 'three'
import { paperScuff } from '../partnerPaperScuff.ts'
import type { PartnerStep } from '../partnerSteps.ts'
import type { BodycamAPI } from '../registry.ts'

function bind(mesh: Mesh) {
  const { position, normal } = mesh.geometry.attributes
  if (!(position instanceof BufferAttribute && normal instanceof BufferAttribute)
    || position.itemSize !== 3 || normal.itemSize !== 3
    || !(position.array instanceof Float32Array && normal.array instanceof Float32Array)) return
  const motion = paperScuff(position.array, normal.array)
  if (!motion) return
  function upload() {
    position.needsUpdate = true
    normal.needsUpdate = true
  }
  return { mesh, motion, upload }
}

export function registerBodycamModule({ scene, reducedMotion, register }: BodycamAPI) {
  if (reducedMotion) return
  const local = new Vector3()
  let batch: ReturnType<typeof bind>
  let step: PartnerStep | undefined

  function landing(event: Event) {
    const detail = (event as CustomEvent<PartnerStep>).detail
    if (detail?.at) step = detail
  }

  function release() {
    if (batch?.motion.active) {
      batch.motion.restore()
      batch.upload()
    }
    batch = undefined
  }

  register({
    order: 16, // consume this frame's partner landing (order 15)
    onInit() { window.addEventListener('bodycam:partner-step', landing) },
    onUpdate(dt) {
      if (!step && !batch?.motion.active) return
      const contact = step
      step = undefined
      // Both siblings load asynchronously. Never replay a step on a hall
      // that arrived later, or leave a page lifted if either goes away.
      const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
      const mesh = hall?.children.find(o => o.visible && o.name === 'Asylum paper')
      if (!(mesh instanceof Mesh) || !scene.children.some(o => o.visible && o.name === 'Flashlight partner')) {
        release()
        return
      }
      if (mesh !== batch?.mesh) {
        release()
        batch = bind(mesh)
      }
      if (!batch) return
      if (contact) batch.motion.land(mesh.worldToLocal(local.copy(contact.at)), contact.speed)
      if (batch.motion.advance(dt)) batch.upload()
    },
    dispose() {
      window.removeEventListener('bodycam:partner-step', landing)
      step = undefined
      release()
    },
  })
}
