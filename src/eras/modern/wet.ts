// Step 4 of "look like the video": damp ground. Patches of wet on the asphalt, the roads and the forest floor
// (world-space noise, so they lie still as you move): there the surface is darker and smoother, so fires, lamps
// and the lit foreground glint in it. No reflections are drawn (no extra passes): it is only the light's own
// highlight sharpening on the wet. Tim: WET.
import * as THREE from 'three'

export const WET = {
  /** asphalt and roads: how much of it is wet (0..1), how smooth the wet is (roughness), how much darker */
  town: { cover: 0.45, rough: 0.22, dark: 0.7 },
  /** forest floor: damp leaves, a duller sheen */
  wood: { cover: 0.35, rough: 0.5, dark: 0.8 },
  /** noise cells (1/m): puddles a few metres across */
  scale: 0.16,
}

/** Make `m` damp in patches. `kind` picks the look from WET. */
export function makeWet(m: THREE.MeshStandardMaterial, kind: 'town' | 'wood'): void {
  const W = WET[kind], prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWetXZ;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWetXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vWetXZ;
      float wetH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wetN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wetH(i), wetH(i + vec2(1, 0)), f.x), mix(wetH(i + vec2(0, 1)), wetH(i + vec2(1, 1)), f.x), f.y); }
      float wetAt(vec2 p) {
        float n = wetN(p * ${WET.scale.toFixed(3)}) * 0.6 + wetN(p * ${(WET.scale * 2.7).toFixed(3)} + 7.0) * 0.3 + wetN(p * ${(WET.scale * 9.0).toFixed(3)} - 3.0) * 0.1;
        return smoothstep(${(1 - W.cover - 0.06).toFixed(3)}, ${(1 - W.cover + 0.06).toFixed(3)}, n);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float wet = wetAt(vWetXZ);
      roughnessFactor = mix(roughnessFactor, ${W.rough.toFixed(3)}, wet);
      diffuseColor.rgb *= mix(1.0, ${W.dark.toFixed(3)}, wet);`)
  }
  m.customProgramCacheKey = () => `wet-${kind}`
}
