// Realism Stage 1: a soft moonlit rim on the dead, so a dark figure separates from a dark background at night.
// It is a cheap edge term (no extra light, no extra pass): the more a surface turns away from the camera, the more
// cool moon colour it picks up, mostly on upward-facing parts (shoulders, head) like a real back light.
// Used by Fogline's zombies and Blighthold's dead. Strength 0 leaves the material untouched.
import * as THREE from 'three'

export const RIM = {
  /** Linear light added at a full grazing edge (before tone mapping). */
  strength: 0.12,
  /** Higher = a thinner rim. */
  power: 3.2,
  /** Moon colour (cool). */
  color: 0x9fb3d9,
}

const shared = {
  uRimColor: { value: new THREE.Color(RIM.color) },
  uRimStrength: { value: RIM.strength },
}

/** Change the rim of every patched material at once (tiers, brightness). */
export function setRim(strength: number, color?: THREE.ColorRepresentation): void {
  shared.uRimStrength.value = strength
  if (color !== undefined) shared.uRimColor.value.set(color)
}

/** Give every lit material under `root` the rim. Safe to call twice; chains any earlier shader patches. */
export function applyRim(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material
    if (!m) return
    for (const mat of Array.isArray(m) ? m : [m]) if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) patch(mat)
  })
}

function patch(mat: THREE.Material): void {
  if (mat.userData.rim) return
  mat.userData.rim = true
  const prev = mat.onBeforeCompile
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r)
    s.uniforms.uRimColor = shared.uRimColor
    s.uniforms.uRimStrength = shared.uRimStrength
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor; uniform float uRimStrength;')
      .replace('#include <opaque_fragment>', `{
          vec3 rimV = normalize(vViewPosition);
          float rimE = pow(1.0 - clamp(abs(dot(normal, rimV)), 0.0, 1.0), ${RIM.power.toFixed(2)});
          float rimUp = 0.45 + 0.55 * clamp(inverseTransformDirection(normal, viewMatrix).y + 0.4, 0.0, 1.0);
          outgoingLight += uRimColor * (uRimStrength * rimE * rimUp);
        }
        #include <opaque_fragment>`)
  }
  const key = mat.customProgramCacheKey.bind(mat)
  mat.customProgramCacheKey = () => key() + '|rim'
  mat.needsUpdate = true
}
