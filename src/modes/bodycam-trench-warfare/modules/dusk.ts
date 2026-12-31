// Dusk over the line: the last of the daylight a cold, dirty band low in the
// west behind the wearer's own trench, the overcast above it barely lit, and
// a faint cold sky-light on the tops of the sandbags and the wet mud. Drawn as
// a thin glow just inside the trench module's night sky, so it adds to it and
// never replaces it. The rain-dark air takes on the same cold grey.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'

/** The sun went down this way: +X is west, behind our line (the enemy is east, -X). */
const WEST = new THREE.Vector3(1, 0, 0.25).normalize()
const FOG = new THREE.Color(0x0d0f12)

function createDusk(ctx: TrenchContext) {
  const { scene, state } = ctx
  const strength = { value: 1 }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(84, 32, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: { uWest: { value: WEST }, uStrength: strength },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uWest;
      uniform float uStrength;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        float west = max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), uWest), 0.0);
        // A low band of leftover light under the cloud, warmest right on the horizon.
        float band = exp(-max(h, 0.0) * 9.0) * smoothstep(-0.04, 0.02, h);
        vec3 c = vec3(0.034, 0.028, 0.024) * band * pow(west, 2.2);
        c += vec3(0.012, 0.016, 0.022) * band * (0.4 + 0.6 * west);
        // The overcast is never quite black at dusk.
        c += vec3(0.004, 0.0055, 0.0075) * smoothstep(-0.05, 0.4, h);
        gl_FragColor = vec4(c * uStrength, 1.0);
        #include <colorspace_fragment>
      }`,
  }))
  dome.name = 'Dusk glow'
  dome.renderOrder = -9
  dome.frustumCulled = false
  scene.add(dome)

  // Cold sky-light from above, warm-dirt bounce from below: very faint.
  const sky = new THREE.HemisphereLight(0x5d6b80, 0x1a140d, 0.16)
  sky.name = 'Dusk sky'
  scene.add(sky)
  state.lights.push(sky)

  const fog = scene.fog as THREE.FogExp2 | null
  const fogWas = fog?.color.clone()
  if (fog) fog.color.copy(FOG)

  return {
    update(s: TrenchState) {
      dome.visible = !s.dark
      // Dusk deepens to night over the first few minutes.
      const k = Math.max(0.45, 1 - s.time / 600)
      strength.value = k
      sky.intensity = s.dark ? 0 : 0.16 * k
    },
    dispose() {
      scene.remove(dome, sky)
      const i = state.lights.indexOf(sky)
      if (i >= 0) state.lights.splice(i, 1)
      sky.dispose()
      dome.geometry.dispose()
      ;(dome.material as THREE.Material).dispose()
      if (fog && fogWas && scene.fog === fog) fog.color.copy(fogWas)
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let dusk: ReturnType<typeof createDusk> | undefined
  api.register({
    // After the trench (-200) has put up its sky and its fog.
    order: -190,
    onInit(ctx) { dusk = createDusk(ctx) },
    onUpdate(_dt, state) { dusk?.update(state) },
    dispose() {
      dusk?.dispose()
      dusk = undefined
    },
  })
}
