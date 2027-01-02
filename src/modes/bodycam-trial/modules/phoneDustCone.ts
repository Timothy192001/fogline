import type { BodycamAPI } from '../registry.ts'
import type { Points, ShaderMaterial } from 'three'

// One texel in radius at 512², half a texel at 256². Bias toward drawing
// the point when vertex arithmetic and the fragment divide might disagree.
export const DUST_RADIUS = 1.004

// A point has one lightCoord for the whole sprite. Compare in homogeneous
// coordinates to avoid both the divide near the lamp and a square root.
// Only brightness belongs to the body lamp. Let the existing final test
// decide whether to clip, including any contribution from the hand torch.
const cone = /* glsl */ `vec2 dustOffset = 2.0 * lightCoord.xy - lightCoord.ww;
        float dustRadius = ${DUST_RADIUS} * lightCoord.w;
        if (dot(dustOffset, dustOffset) > dustRadius * dustRadius) brightness = 0.0;
        `

// Require the whole scattering and output path. A changed radius, a new
// source of light or a different use of brightness invalidates the shortcut.
function dustFragment(partner: boolean) {
  const light = partner ? `
    vec3 light = warm;
    if (brightness > 0.0) light += vec3(0.88, 0.94, 1.0) * brightness * visibility();
    gl_FragColor = vec4(light * b * b, 1.0);` : `
    gl_FragColor = vec4(vec3(0.88, 0.94, 1.0) * brightness * visibility() * b * b, 1.0);`
  return `
    #include <packing>
    uniform sampler2D depthMap;
    varying vec4 lightCoord;
    float visibility() {
      vec3 p = lightCoord.xyz / lightCoord.w;
      float depth = unpackRGBAToDepth(texture2D(depthMap, p.xy));
      float r = length(p.xy * 2.0 - 1.0);
      return step(p.z, depth) * (1.0 - smoothstep(0.10, 1.0, r));
    }
    ${partner ? 'varying vec3 warm;' : ''}
    varying float brightness;
    void main() {
      vec2 p = 2.0 * gl_PointCoord - 1.0;
      float b = max(0.0, 1.0 - dot(p, p));
      ${light}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`.trim().replace(/\s+/g, ' ')
}

export function patchDustVertex(vertex: string, fragment: string): string | null {
  const partner = vertex.includes('varying vec3 warm;')
  const clip = `if (brightness <= 0.0${partner ? ' && warm.r <= 0.0' : ''}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`
  const at = vertex.indexOf(clip)
  if (at < 0 || vertex.slice(at + clip.length).trim() !== '}' ||
      !vertex.includes('attribute float phase;') || !vertex.includes('varying vec4 lightCoord;') ||
      !vertex.includes('varying float brightness;') || !vertex.includes('lightCoord = lightMatrix * world;') ||
      !vertex.includes('gl_PointSize = clamp(') || vertex.includes('dustOffset') ||
      (partner && !vertex.includes('warm = torchTint * glint * handTorch(world);')) ||
      fragment.trim().replace(/\s+/g, ' ') !== dustFragment(partner)) return null
  return vertex.slice(0, at) + cone + vertex.slice(at)
}

type DustMaterial = Pick<ShaderMaterial, 'vertexShader' | 'fragmentShader' | 'needsUpdate'>

export function installDustCone(material: DustMaterial) {
  const original = material.vertexShader
  const patched = patchDustVertex(original, material.fragmentShader)
  if (!patched) return
  material.vertexShader = patched
  material.needsUpdate = true
  return () => {
    if (material.vertexShader !== patched) return
    material.vertexShader = original
    material.needsUpdate = true
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  if (typeof matchMedia !== 'function') return
  const pointer = matchMedia('(pointer: coarse)')
  let restore: (() => void) | undefined
  function sync() {
    if (!pointer.matches) {
      restore?.()
      restore = undefined
      return
    }
    const dust = scene.getObjectByName('Suspended dust') as Points | undefined
    if (!dust?.isPoints || restore) return
    const material = dust.material as ShaderMaterial
    if (material?.isShaderMaterial) restore = installDustCone(material)
  }

  register({
    order: 42, // lighting creates the points synchronously at 40
    onInit() {
      sync()
      pointer.addEventListener?.('change', sync)
    },
    dispose() {
      pointer.removeEventListener?.('change', sync)
      restore?.()
      restore = undefined
    },
  })
}
