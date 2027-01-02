import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { INDICATOR, powerIndicator, type PilotReading } from '../wardPowerIndicator.ts'

// Lets the red lamp beyond the ward doors run off the generator. The lamp
// (modules/wardWarningLamp.ts) and the generator (modules/wardGenerator.ts)
// stay unaware of each other; either may be missing, and the ward may be
// replaced at any time. Only the unlit glass and its additive reflection on
// the header are scaled. The lit iron cage keeps its own material, so the
// flashlight still finds it when the lamp is dark.

const HALL = 'Asylum corridor'
const LAMP = 'Ward warning lamp'
const GENERATOR = 'Ward generator'
const PILOT = 'Generator pilot'

function material(mesh: THREE.Mesh) {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
}

/** The glow parts are the lamp's unlit meshes: the ruby glass and the
 * reflection strip. Both are MeshBasicMaterial, whose colour multiplies the
 * baked vertex colours. */
function glowing(lamp: THREE.Object3D) {
  const found: THREE.MeshBasicMaterial[] = []
  lamp.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return
    const m = material(child)
    if (m instanceof THREE.MeshBasicMaterial && !found.includes(m)) found.push(m)
  })
  return found
}

/** The generator hangs straight off the hall, and the pilot off the
 * generator. Look at direct children only; this runs every frame. */
function pilotOf(hall: THREE.Object3D): PilotReading | undefined {
  const generator = hall.children.find(child => child.name === GENERATOR)
  const pilot = generator?.children.find(child => child.name === PILOT)
  if (!(pilot instanceof THREE.Mesh)) return undefined
  // Read the material in place. It carries color, opacity and transparent.
  const m = material(pilot) as THREE.Material & { color?: unknown } | undefined
  if (!m || !(m.color instanceof THREE.Color)) return undefined
  return m as THREE.Material & { color: THREE.Color }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const indicator = powerIndicator<THREE.Object3D>(glowing)
  register({
    order: INDICATOR.order,
    onBeforeRender() {
      const hall = scene.children.find(child => child.name === HALL)
      const lamp = hall?.children.find(child => child.name === LAMP)
      indicator.sync(lamp, hall && lamp ? pilotOf(hall) : undefined)
    },
    dispose() {
      indicator.detach()
    },
  })
}
