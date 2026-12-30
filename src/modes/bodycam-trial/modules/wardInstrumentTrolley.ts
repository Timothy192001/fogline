import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import type { Surface } from '../stoneFigurePlacement.ts'
import { buildWardInstrumentTrolley, trolleyAttachment } from '../wardInstrumentTrolley.ts'

// Scan once on hall arrival. Include individual props and their transforms
// in the same coordinates as the ward's material batches.
function inspect(hall: THREE.Object3D) {
  const surfaces: Surface[] = []
  hall.updateWorldMatrix(true, true)
  const inverse = hall.matrixWorld.clone().invert()
  const identity = new THREE.Matrix4()
  hall.traverseVisible(child => {
    if (!(child instanceof THREE.Mesh)) return
    const geometry: THREE.BufferGeometry = child.geometry
    const position = geometry.getAttribute('position')
    if (!position) return
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld)
    const local = matrix.equals(identity) ? position : position.clone().applyMatrix4(matrix)
    surfaces.push({ position: local.array, index: geometry.index?.array })
  })
  return surfaces
}

// Two scales of oxidation and fine lengthwise scuffs. The worn roll has
// a tighter highlight than the pitted wells, even in the same draw call.
function nickel(grit: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.36 })
  material.onBeforeCompile = shader => {
    shader.uniforms.grit = { value: grit }
    shader.vertexShader = 'varying vec3 vSteel;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSteel = position;')
    shader.fragmentShader = 'uniform sampler2D grit; varying vec3 vSteel;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec2 uvSteel = vSteel.xz + vec2(0.43, 0.87) * vSteel.y;
        vec3 patina = texture2D(grit, uvSteel * 2.8).rgb;
        float brush = texture2D(grit, uvSteel * vec2(52.0, 3.0)).b;
        float pits = texture2D(grit, uvSteel * 15.0).g;
        float oxide = smoothstep(0.64, 0.82, mix(patina.r, pits, 0.33));
        diffuseColor.rgb *= (0.47 + 0.58 * patina.g + 0.29 * brush + 0.16 * pits);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.51, 0.28, 0.14), oxide);
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        float roughnessFactor = 0.84 - 0.43 * smoothstep(0.02, 0.31, vColor.r)
          + 0.12 * (brush - 0.5) + 0.14 * oxide;
      `)
  }
  return material
}

function mount(hall: THREE.Object3D) {
  const data = buildWardInstrumentTrolley()
  const geometry = new THREE.BufferGeometry()
  for (const key of ['position', 'normal', 'color'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(data[key], 3))
  }
  geometry.setIndex(data.index)
  const size = 128
  const grit = new THREE.DataTexture(decayNoise(size), size, size)
  grit.wrapS = grit.wrapT = THREE.RepeatWrapping
  grit.magFilter = THREE.LinearFilter
  grit.minFilter = THREE.LinearMipmapLinearFilter
  grit.generateMipmaps = grit.needsUpdate = true
  const trolley = new THREE.Mesh(geometry, nickel(grit))
  trolley.name = 'Ward instrument trolley'
  trolley.castShadow = trolley.receiveShadow = true
  trolley.matrixAutoUpdate = false
  hall.add(trolley)
  return () => {
    trolley.removeFromParent()
    geometry.dispose()
    trolley.material.dispose()
    grit.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const attach = trolleyAttachment(inspect, mount)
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
