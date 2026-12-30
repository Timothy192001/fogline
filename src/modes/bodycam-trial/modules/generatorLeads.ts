import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { buildGeneratorLeads, followGenerator, socketCentres } from '../generatorLeads.ts'
import type { BodycamAPI } from '../registry.ts'
import { wardAttachment } from '../wardGenerator.ts'

// A fixed projection keeps the scratches continuous across the lid bevels
// and the scuffed sections of jacket fixed as the flashlight moves.
const finish = /* glsl */ `
  vec2 p = vLead.xy + vLead.z * vec2(0.61, 0.93);
  vec3 grime = texture2D(grit, p * 2.8).rgb;
  vec3 pits = texture2D(grit, p * 16.0).rgb;
  float roughnessFactor = vWear;
  if (vColor.r > 0.11) {
    float rust = smoothstep(0.57, 0.74, grime.r * 0.58 + pits.b * 0.42);
    diffuseColor.rgb *= 0.4 + 0.58 * grime.g + 0.36 * pits.g;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.028, 0.011), rust);
    roughnessFactor += 0.18 * rust;
  } else {
    float worn = smoothstep(0.36, 0.65, grime.b);
    diffuseColor.rgb *= 0.48 + worn * 0.72 + pits.r * 0.28;
    roughnessFactor = clamp(vWear + 0.14 - worn * 0.26, 0.29, 0.8);
  }
`

function mount(body: THREE.Object3D) {
  if (!(body instanceof THREE.Mesh)) return
  const { shop, position } = body.geometry.attributes
  if (!shop || !position) return
  const sockets = socketCentres(shop.array, position.array)
  if (!sockets) return

  const data = buildGeneratorLeads(sockets)
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(data.index)
  for (const key of ['position', 'normal', 'color'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(data[key], 3))
  }
  geometry.setAttribute('wear', new THREE.Float32BufferAttribute(data.roughness, 1))
  const grit = new THREE.DataTexture(decayNoise(128), 128, 128)
  grit.wrapS = grit.wrapT = THREE.RepeatWrapping
  grit.magFilter = THREE.LinearFilter
  grit.minFilter = THREE.LinearMipmapLinearFilter
  grit.generateMipmaps = grit.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({ vertexColors: true })
  material.onBeforeCompile = shader => {
    shader.uniforms.grit = { value: grit }
    const varying = 'varying float vWear; varying vec3 vLead;\n'
    shader.vertexShader = varying + 'attribute float wear;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = wear; vLead = position;')
    shader.fragmentShader = varying + 'uniform sampler2D grit;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <roughnessmap_fragment>', finish)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Ward generator power leads'
  mesh.castShadow = mesh.receiveShadow = true
  body.add(mesh)
  return () => {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    grit.dispose()
  }
}

// The generator can arrive before or after the hall's childadded event.
function watchHall(hall: THREE.Object3D) {
  const attach = followGenerator(mount)
  const sync = () => attach(hall.children)
  hall.addEventListener('childadded', sync)
  hall.addEventListener('childremoved', sync)
  sync()
  return () => {
    hall.removeEventListener('childadded', sync)
    hall.removeEventListener('childremoved', sync)
    attach([])
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const attach = wardAttachment(watchHall)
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
