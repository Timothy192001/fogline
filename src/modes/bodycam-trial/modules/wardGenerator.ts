import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildWardGenerator, wardAttachment } from '../wardGenerator.ts'

// Sample in shop space so the chips stay put across bevels. Concentrate
// damage on the rolled edges, the tank seam and around the filler neck.
const wear = /* glsl */ `
  vec3 p = vShop;
  vec2 q = p.xz + p.y * vec2(0.31, 1.0);
  vec3 dirt = texture2D(grit, q / 560.0).rgb;
  vec3 pits = texture2D(grit, q / 86.0).rgb;
  float scuff = 0.57 * dirt.g + 0.43 * pits.b;
  float rough = 0.52 + 0.36 * dirt.r;
  diffuseColor.rgb *= 0.48 + 0.48 * dirt.r + 0.32 * pits.g;
  if (vColor.r > 0.20) {
    vec3 edge = abs(p - vec3(0.0, 446.0, 0.0)) - vec3(284.0, 39.0, 142.0);
    float ridge = max(min(edge.x, edge.y), min(max(edge.x, edge.y), edge.z));
    float seam = abs(p.y - 396.0);
    float cap = length(p.xz + vec2(84.0, 0.0));
    float rim = max(smoothstep(-6.0, 13.0, ridge), 1.0 - smoothstep(4.0, 15.0, seam));
    rim = max(rim, 1.0 - smoothstep(3.0, 18.0, abs(cap - 74.0)));
    float damage = scuff + rim * 0.19;
    float chip = smoothstep(0.762, 0.81, damage);
    float rust = smoothstep(0.67, 0.77, damage);
    float oil = 1.0 - smoothstep(50.0, 126.0, cap + 38.0 * (dirt.b - 0.5));
    diffuseColor.rgb *= (1.0 - 0.46 * oil) * (1.0 - 0.32 * rim);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.124, 0.052, 0.019), rust);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.026, 0.019), chip);
    rough = 0.48 + 0.27 * pits.r + 0.18 * rust - 0.13 * oil;
  } else {
    diffuseColor.rgb *= mix(0.48, 1.0, smoothstep(30.0, 296.0, p.y));
    float scrape = smoothstep(0.67, 0.77, scuff);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.064, 0.026), scrape * 0.68);
  }
`

function metal(hall: THREE.Object3D, grit: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.21 })
  // Inherit the ward's close-range spot response without changing or owning
  // the ward material. Plain test halls may have no iron batch.
  const iron = hall.getObjectByName('Asylum iron')
  const base = iron instanceof THREE.Mesh && iron.material instanceof THREE.MeshStandardMaterial
    ? iron.material.onBeforeCompile : undefined
  material.customProgramCacheKey = () => 'ward-generator-' + Boolean(base)
  material.onBeforeCompile = (shader, renderer) => {
    base?.call(material, shader, renderer)
    shader.uniforms.grit = { value: grit }
    shader.vertexShader = 'attribute vec3 shop; varying vec3 vShop;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShop = shop;')
    shader.fragmentShader = 'uniform sampler2D grit; varying vec3 vShop;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + wear)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
  }
  return material
}

function geometry(data: ReturnType<typeof buildWardGenerator>['body']) {
  const g = new THREE.BufferGeometry()
  g.setIndex(data.index)
  for (const key of ['position', 'normal', 'color'] as const) {
    g.setAttribute(key, new THREE.Float32BufferAttribute(data[key], 3))
  }
  g.setAttribute('shop', new THREE.Float32BufferAttribute(data.local, 3))
  return g
}

function mount(hall: THREE.Object3D) {
  const { body, lens } = buildWardGenerator()
  const size = 128
  const grit = new THREE.DataTexture(decayNoise(size), size, size)
  grit.wrapS = grit.wrapT = THREE.RepeatWrapping
  grit.magFilter = THREE.LinearFilter
  grit.minFilter = THREE.LinearMipmapLinearFilter
  grit.generateMipmaps = grit.needsUpdate = true

  const generator = new THREE.Mesh(geometry(body), metal(hall, grit))
  generator.name = 'Ward generator'
  generator.castShadow = generator.receiveShadow = true
  const pin = new THREE.Mesh(geometry(lens), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
  pin.name = 'Generator pilot'
  generator.add(pin)
  hall.add(generator)
  return () => {
    generator.removeFromParent()
    for (const mesh of [generator, pin]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    grit.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const attach = wardAttachment(mount)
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
