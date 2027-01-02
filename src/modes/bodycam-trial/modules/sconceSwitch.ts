import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildSwitch, switchPlacement, type SwitchPlacement } from '../sconceSwitch.ts'

// Project through the moulding in local millimetres. Dirt gathers at the
// rocker recess and screw seats, while handling polishes the lower lip.
const wear = /* glsl */ `
  vec2 p = vSwitch.xy;
  vec2 uv = p + vec2(0.56, 0.38) * vSwitch.z;
  vec3 dirt = texture2D(patina, uv / 135.0).rgb;
  vec3 speck = texture2D(patina, uv / 16.0).rgb;
  float rough = 0.68 + 0.18 * dirt.r;
  diffuseColor.rgb *= 0.63 + 0.29 * dirt.r + 0.25 * speck.g;
  if (vColor.r > 0.3) {
    vec2 q = abs(p);
    float seat = length(q - vec2(0.0, 55.0)) - 5.5;
    float recess = max(q.x - 23.0, q.y - 37.0);
    float grime = 1.0 - smoothstep(0.0, 10.0, min(abs(recess), seat));
    float edge = smoothstep(-8.0, -2.0, max(q.x - 47.0, q.y - 76.0));
    float chip = smoothstep(0.79, 0.86, 0.60 * speck.r + 0.40 * dirt.b + 0.15 * edge);
    float touch = 1.0 - smoothstep(9.0, 25.0, length(p - vec2(3.0, -19.0)));
    diffuseColor.rgb *= 1.0 - vec3(0.54, 0.67, 0.75) * grime * dirt.g;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.096, 0.052, 0.022), chip);
    rough = 0.38 + 0.18 * dirt.r - 0.12 * edge - 0.15 * touch + 0.26 * chip;
  }
`

function mount(wall: THREE.Mesh, spot: SwitchPlacement) {
  const data = buildSwitch(spot)
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(data.index)
  for (const key of ['position', 'normal', 'color'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(data[key], 3))
  }

  const patina = new THREE.DataTexture(decayNoise(128), 128, 128)
  patina.wrapS = patina.wrapT = THREE.RepeatWrapping
  patina.magFilter = THREE.LinearFilter
  patina.minFilter = THREE.LinearMipmapLinearFilter
  patina.generateMipmaps = patina.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({ vertexColors: true })
  material.onBeforeCompile = shader => {
    shader.uniforms.patina = { value: patina }
    shader.vertexShader = 'varying vec3 vSwitch;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSwitch = position;')
    shader.fragmentShader = 'uniform sampler2D patina; varying vec3 vSwitch;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + wear)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
  }

  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Sconce switch'
  mesh.position.set(spot.x, spot.y, spot.z)
  mesh.rotation.y = -Math.PI / 2
  mesh.scale.setScalar(0.001)
  mesh.updateMatrix()
  mesh.matrixAutoUpdate = false
  mesh.castShadow = mesh.receiveShadow = true
  wall.add(mesh)
  return () => {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    patina.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let owner: THREE.Mesh | undefined
  let batch: THREE.BufferGeometry | undefined
  let release: (() => void) | undefined

  // The ward arrives asynchronously. Track the receiver itself so replacing
  // just the plaster batch also removes the old switch. Scan faces only once.
  function sync() {
    const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
    const wall = hall?.children.find((o): o is THREE.Mesh => o.visible && o.name === 'Asylum wall' && o instanceof THREE.Mesh)
    if (owner === wall && batch === wall?.geometry) return
    release?.()
    release = undefined
    owner = wall
    batch = wall?.geometry
    const position = batch?.getAttribute('position')
    if (!wall || !position || !batch?.index) return
    const spot = switchPlacement({ position: position.array, index: batch.index.array })
    if (spot) release = mount(wall, spot)
  }

  register({
    onInit: sync,
    onUpdate: sync,
    dispose() {
      release?.()
      release = owner = batch = undefined
    },
  })
}
