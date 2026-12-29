import * as THREE from 'three'
import { FINISHES } from '../../pistolSurface.ts'

// Colour (sRGB), roughness, metalness, stipple depth, luminous paint.
export type Finish = readonly [number, number, number, number?, number?]
export const blue: Finish = [0x424950, FINISHES.steel.rough, 0.76]
export const oxide: Finish = [0x23282c, 0.47, 0.57]
export const rub: Finish = [0x858783, 0.32, 0.84]
export const oil: Finish = [0x555956, 0.23, 0.81]
export const recess: Finish = [0x0b0d0f, 0.84, 0.05]
export const mould: Finish = [0x262729, FINISHES.polymer.rough, 0.02, 0.22]
export const panel: Finish = [0x1d1e20, 0.77, 0, 1]

// One periodic tile in part space. Red carries longitudinal tool marks,
// green the mould texture, blue irregular patches where oil has wiped off.
export function surfaceTile() {
  const n = 256
  const bytes = new Uint8Array(n * n * 4)
  let seed = 301
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  const lines = Float32Array.from({ length: n }, rand)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = 4 * (x + y * n)
      const u = 2 * Math.PI * x / n, v = 2 * Math.PI * y / n
      bytes[i] = 255 * (0.63 * lines[y] + 0.37 * rand())
      bytes[i + 1] = 255 * rand()
      bytes[i + 2] = 126 + 53 * Math.sin(4 * u + Math.cos(5 * v)) +
        37 * Math.cos(3 * v - 2 * u) + 24 * Math.cos(11 * v + 5 * u) + 12 * rand()
      bytes[i + 3] = 255
    }
  }
  const map = new THREE.DataTexture(bytes, n, n)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// A single Standard material for all moving groups. Pass the host's steel
// shader hook through to inherit its exact bounce, near-light mask and pulse.
export function makeFinish(host?: THREE.MeshStandardMaterial, flash?: { value: number }, tile?: THREE.DataTexture) {
  const map = tile ?? surfaceTile()
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, fog: false })
  material.customProgramCacheKey = () => 'service-steel-1-' + (host?.customProgramCacheKey() ?? 'room')
  material.onBeforeCompile = (shader, renderer) => {
    host?.onBeforeCompile(shader, renderer)
    shader.uniforms.toolMap = { value: map }
    shader.uniforms.actionFlash = flash ?? { value: 0 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 surface;
        varying vec4 vSurface;
        varying vec2 vTool;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurface = surface;
        vTool = uv;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D toolMap;
        uniform float actionFlash;
        varying vec4 vSurface;
        varying vec2 vTool;`)
      .replace('#include <roughnessmap_fragment>', `
        vec3 tool = texture2D(toolMap, vTool).rgb - 0.5;
        float grain = mix(tool.r, tool.g, vSurface.z);
        float oilMask = (1.0 - smoothstep(0.22, 0.42, vSurface.x)) * tool.b;
        float roughnessFactor = clamp(vSurface.x + 0.16 * grain + 0.25 * oilMask, 0.17, 0.98);
        diffuseColor.rgb *= 1.0 + grain * (0.26 + 0.32 * vSurface.z) + 0.27 * oilMask;
        totalEmissiveRadiance += diffuseColor.rgb * vSurface.w;`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
      .replace('#include <normal_fragment_maps>', `
        vec3 dx = normalize(dFdx(-vViewPosition)), dy = normalize(dFdy(-vViewPosition));
        float h = grain * (0.055 + 0.53 * vSurface.z);
        normal = normalize(normal - dx * dFdx(h) - dy * dFdy(h));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // Grazing reflection along the facets facing the illuminated hall.
        vec3 r = reflect(-normalize(vViewPosition), normal);
        float lobe = pow(max(0.0, dot(r, normalize(vec3(-0.45, 0.84, -0.34)))), 6.0);
        reflectedLight.indirectSpecular += material.specularColor * lobe * (1.0 - roughnessFactor);
        ${host ? '' : `
          float wrap = 0.5 + 0.5 * dot(normal, normalize(vec3(-0.5, 0.75, -0.42)));
          reflectedLight.indirectDiffuse += material.diffuseColor * (0.1 + wrap * wrap + actionFlash);
          reflectedLight.indirectSpecular += material.specularColor * (0.33 * wrap + actionFlash);
        `}`)
    if (!host) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
        .replace(/get(Point|Spot)LightInfo\( (\w+), geometryPosition, directLight \);/g,
          '$& directLight.color *= smoothstep(0.45, 0.9, length($2.position));')
    }
  }
  return {
    material,
    dispose() {
      material.dispose()
      if (!tile) map.dispose()
    },
  }
}
