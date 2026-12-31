import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildWardSidelights, fitsWardSidelights } from '../wardSidelightGrilles.ts'
import { followWard } from '../wardWarningLamp.ts'

// Green-grey paint remains in the flats. Break the highlights along the
// arrises with pits and traces of oxide. No baked light in the recess.
const finish = /* glsl */ `
  vec2 surfaceUV = vGrille.xy + vGrille.z * vec2(0.46, 0.76);
  vec3 stains = texture2D(grime, surfaceUV * vec2(3.6, 1.5)).rgb;
  vec3 pits = texture2D(grime, surfaceUV * 9.0).rgb;
  float edge = smoothstep(0.38, 0.85, abs(vSection.x));
  float scuff = smoothstep(0.51, 0.84, 0.56 * stains.g + 0.44 * pits.b + 0.26 * edge);
  float rust = smoothstep(0.57, 0.77, stains.r * 0.73 + pits.g * 0.27);
  vec3 paint = vec3(0.109, 0.127, 0.117) * (0.52 + stains.b);
  vec3 worn = mix(paint, vec3(0.38, 0.36, 0.31), scuff);
  vec3 iron = mix(worn, vec3(0.091, 0.043, 0.021), rust);
  vec3 soot = vec3(0.009, 0.011, 0.010) * (0.45 + stains.g);
  diffuseColor.rgb *= mix(soot, iron, vSection.y);
  float polish = scuff * (1.0 - rust);
`

function mount(hall: THREE.Object3D) {
  const wood = hall.getObjectByName('Asylum wood'), wall = hall.getObjectByName('Asylum wall')
  if (!(wood instanceof THREE.Mesh && wall instanceof THREE.Mesh) ||
      !fitsWardSidelights(wood.geometry.getAttribute('position')?.array ?? [],
        wall.geometry.getAttribute('position')?.array ?? [])) return () => {}

  const sheet = buildWardSidelights()
  const geometry = new THREE.BufferGeometry()
  for (const key of ['position', 'normal', 'color', 'uv'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(sheet[key], key === 'uv' ? 2 : 3))
  }
  geometry.setIndex(sheet.index)

  const size = 128
  const grime = new THREE.DataTexture(decayNoise(size), size, size)
  grime.wrapS = grime.wrapT = THREE.RepeatWrapping
  grime.magFilter = THREE.LinearFilter
  grime.minFilter = THREE.LinearMipmapLinearFilter
  grime.generateMipmaps = grime.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({ vertexColors: true })
  material.onBeforeCompile = shader => {
    shader.uniforms.grime = { value: grime }
    const vars = 'varying vec3 vGrille; varying vec2 vSection;\n'
    shader.vertexShader = vars + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrille = position; vSection = uv;')
    shader.fragmentShader = vars + 'uniform sampler2D grime;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + finish)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(1.0, 0.69 - 0.33 * polish, vSection.y);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(0.85, 0.25 + 0.49 * polish, vSection.y);')
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Ward sidelight grilles'
  mesh.matrixAutoUpdate = false
  mesh.castShadow = mesh.receiveShadow = true
  hall.add(mesh)
  return () => {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    grime.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followWard(mount)
  register({
    onBeforeRender() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
