import type * as THREE from 'three'
import { createIncident } from '../arsenal/realGunLight/incident.ts'
import { createSurfaces } from '../arsenal/realGunLight/materials.ts'
import { createRigidParts } from '../arsenal/realGunLight/rigidParts.ts'
import type { BodycamAPI } from '../registry.ts'
import { PISTOL_ROOT, SINGLE_PISTOL_ORDER, VIEWMODEL_GRIP, VIEWMODEL_ROOT, showsGrip } from './singlePistol.ts'

function visibleRig(camera: THREE.Camera) {
  let fallback: THREE.Object3D | undefined
  for (const child of camera.children) {
    if (!child.visible) continue
    if (child.name === VIEWMODEL_ROOT && showsGrip(child)) return child
    if (child.name === PISTOL_ROOT) fallback = child
  }
  if (fallback) return fallback
  // Equipped alternatives hide both pistol roots. Identify the replacement
  // by its attachment points, without depending on a list of gun names.
  for (const child of camera.children) {
    if (!child.visible || child.name === VIEWMODEL_ROOT) continue
    if (child.userData.foglineGun ||
        (child.getObjectByName('muzzle') && child.getObjectByName('ejectPort'))) return child
  }
}

export function registerBodycamModule({ register, reducedMotion, settings }: BodycamAPI) {
  const incident = createIncident(reducedMotion)
  const low = settings.quality === 'low'
  const surfaces = createSurfaces(incident.uniforms, low)
  const parts = low ? createRigidParts() : undefined
  let dt = 0

  function restore() {
    parts?.restore()
    surfaces.restore()
  }

  register({
    // The optional handling and fire passes at 910 can move the slide
    // and replace the visible draw batches. Sample their final pose.
    order: SINGLE_PISTOL_ORDER + 20,
    onUpdate(seconds) { dt += seconds },
    onBeforeRender({ camera, lights }) {
      restore() // recover if a previous draw was interrupted
      incident.sample(camera, lights, dt)
      dt = 0
      const rig = visibleRig(camera)
      if (!rig) return
      surfaces.apply(rig)
      if (parts && rig.name === VIEWMODEL_ROOT) {
        const grip = rig.getObjectByName(VIEWMODEL_GRIP)
        if (grip?.visible) parts.apply(rig, grip)
      }
    },
    onAfterRender: restore,
    dispose() {
      parts?.dispose()
      surfaces.dispose()
    },
  })
}
