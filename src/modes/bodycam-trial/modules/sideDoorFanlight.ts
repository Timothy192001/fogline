import * as THREE from 'three'
import { decayNoise, type Sheet } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { buildFanlight, fanlightBay, fanlightSeat, hasLintel } from '../sideDoorFanlight.ts'
import { wardAttachment } from '../wardGenerator.ts'

function geometry(sheet: Sheet) {
  const g = new THREE.BufferGeometry()
  for (const key of ['position', 'normal', 'uv', 'color'] as const) {
    g.setAttribute(key, new THREE.Float32BufferAttribute(sheet[key], key === 'uv' ? 2 : 3))
  }
  g.setIndex(sheet.index)
  return g
}

// Signed UVs are measured from the centre of the sill in glass radii.
// Vary the deposits between panes and let dirt accumulate against the putty.
const deposits = /* glsl */ `
  vec2 p = vMapUv;
  float rim = min(p.y, 1.0 - length(p));
  float joint = min(abs(abs(p.x) - 1.0/3.0), abs(p.y - 0.46)) - 0.032;
  float edge = min(rim, joint);
  vec2 q = p + vColor.r * vec2(2.7, 0.8);
  vec3 stain = texture2D(map, q * 1.14).rgb;
  vec3 fleck = texture2D(map, q * 5.3).rgb;
  float runs = texture2D(map, q * vec2(7.0, 0.47)).b;
  float haze = smoothstep(0.28, 0.74, 0.65 * stain.r + 0.22 * runs + 0.13 * fleck.g);
  float crust = 1.0 - smoothstep(0.0, 0.12, edge);
  float dirt = smoothstep(0.58, 0.68, 0.54 * stain.b + 0.46 * fleck.r + 0.22 * crust);
  float clean = (1.0 - 0.87 * dirt) * (1.0 - 0.67 * crust);
  diffuseColor.rgb *= mix(vec3(0.019, 0.022, 0.014), vec3(0.108, 0.101, 0.052), haze) * clean;
`

// A broad, broken reflection of the upper hall. It moves with the eye and
// dies away on the long approach. The beam and its shadows light the film
// separately. Keep full depth writes against the solid plaster behind it.
const reflection = /* glsl */ `
  vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  vec2 offset = ray.zy - vec2(0.04, 0.53) + 0.09 * (stain.rg - 0.5);
  float glint = 1.0 - smoothstep(0.06, 0.43, length(offset * vec2(0.85, 1.3)));
  totalEmissiveRadiance += vec3(0.074, 0.069, 0.026) * glint * clean
    * (0.5 + 0.5 * haze) * vColor.r;
`

function glazing() {
  const side = 128
  const map = new THREE.DataTexture(decayNoise(side), side, side)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true })
  material.onBeforeCompile = shader => {
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <map_fragment>', deposits)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.32 + 0.23 * haze + 0.32 * dirt;')
      .replace('#include <emissivemap_fragment>', reflection)
  }
  return material
}

function mount(hall: THREE.Object3D) {
  const door = fanlightBay()
  const timber = hall.getObjectByName('Asylum wood')
  if (!door || !(timber instanceof THREE.Mesh) || !(timber.material instanceof THREE.MeshStandardMaterial)) return () => {}
  const seat = fanlightSeat(door)
  const positions = timber.geometry.getAttribute('position')
  if (!positions || !hasLintel(seat, positions.array)) return () => {}

  const { wood, glass } = buildFanlight(seat.radius)
  // Borrow the live material so subsequent timber scan upgrades also
  // reach the moulding. Only the ward owns that material and its maps.
  const frame = new THREE.Mesh(geometry(wood), timber.material)
  const panes = new THREE.Mesh(geometry(glass), glazing())
  frame.name = 'Ward fanlight surround'
  panes.name = 'Ward fanlight glass'
  frame.castShadow = true
  for (const mesh of [frame, panes]) {
    mesh.rotation.y = Math.PI / 2
    mesh.position.set(seat.x, seat.y, seat.z)
    mesh.receiveShadow = true
    hall.add(mesh)
  }
  return () => {
    hall.remove(frame, panes)
    frame.geometry.dispose()
    panes.geometry.dispose()
    panes.material.map?.dispose()
    panes.material.dispose()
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
