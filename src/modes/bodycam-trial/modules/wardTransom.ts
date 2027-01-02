import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { transomLayout, transomSheet, type Transom } from '../wardTransom.ts'
import { followWard } from '../wardWarningLamp.ts'
import type { BodycamAPI } from '../registry.ts'

// The backing is slightly lighter than the black enamel under direct light.
// Dark contact bands in the reveal survive a low-resolution shadow map.
// Scraped edges expose smoother steel, lit entirely by the moving lights.
const finish = /* glsl */ `
  vec2 q = vIron.xy + vIron.z * vec2(0.71, 0.48);
  vec3 scale = texture2D(patina, q * 1.7).rgb;
  vec3 fleck = texture2D(patina, q * 12.0).rgb;
  float rough = 0.97;
  float metal = 0.0;
  if (vStock.y == 0.0) {
    float gap = abs(mod(vIron.x + 0.5 * pitch, pitch) - 0.5 * pitch);
    float lip = min(vIron.y - reveal.x, reveal.y - vIron.y);
    float occlusion = smoothstep(0.008, 0.063, gap) * smoothstep(-0.01, 0.08, lip);
    diffuseColor.rgb *= vec3(0.053, 0.058, 0.054) * (0.36 + 0.64 * occlusion)
                       * (0.44 + 0.88 * scale.r + 0.24 * fleck.g);
  } else {
    float margin = vStock.y - abs(vStock.x);
    float edge = 1.0 - smoothstep(0.003, 0.011, margin);
    float damage = 0.38 * scale.g + 0.62 * fleck.b + 0.26 * edge;
    float rust = smoothstep(0.64, 0.79, damage);
    float chip = smoothstep(0.76, 0.87, damage);
    vec3 enamel = vec3(0.008, 0.011, 0.010) * (0.58 + scale.b);
    vec3 oxide = mix(enamel, vec3(0.069, 0.033, 0.015), rust);
    diffuseColor.rgb *= mix(oxide, vec3(0.24, 0.23, 0.20), chip);
    rough = mix(0.72 + 0.16 * fleck.r, 0.36, chip);
    metal = mix(0.42, 0.86, chip);
  }
`

function material(layout: Transom, noise: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true })
  m.onBeforeCompile = shader => {
    shader.uniforms.patina = { value: noise }
    shader.uniforms.pitch = { value: layout.pitch }
    shader.uniforms.reveal = { value: new THREE.Vector2(layout.bottom + layout.rail, layout.top - layout.rail) }
    const varyings = 'varying vec3 vIron; varying vec2 vStock;\n'
    shader.vertexShader = varyings + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIron = position; vStock = uv;')
    shader.fragmentShader = varyings + 'uniform sampler2D patina; uniform float pitch; uniform vec2 reveal;\n'
      + meterBeam(shader.fragmentShader)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + finish)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
  }
  return m
}

function mount(hall: THREE.Object3D) {
  const wood = hall.getObjectByName('Asylum wood')
  const layout = transomLayout(wood instanceof THREE.Mesh ? wood.geometry.getAttribute('position')?.array : undefined)
  if (!layout) return () => {}

  const sheet = transomSheet(layout)
  const geometry = new THREE.BufferGeometry()
  for (const key of ['position', 'normal', 'color', 'uv'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(sheet[key], key === 'uv' ? 2 : 3))
  }
  geometry.setIndex(sheet.index)
  const side = 128
  const noise = new THREE.DataTexture(decayNoise(side), side, side)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = THREE.LinearFilter
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.generateMipmaps = noise.needsUpdate = true
  const mesh = new THREE.Mesh(geometry, material(layout, noise))
  mesh.name = 'Ward transom'
  mesh.castShadow = mesh.receiveShadow = true
  hall.add(mesh)
  return () => {
    mesh.removeFromParent()
    geometry.dispose()
    mesh.material.dispose()
    noise.dispose()
  }
}

export function registerBodycamModule({ register, scene }: BodycamAPI) {
  const attach = followWard(mount)
  const sync = () => attach(scene.children)
  register({
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  })
}
