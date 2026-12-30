import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { PLATE, WARD_LEAVES, followKickplate, kickplateSheet, type WardLeaf } from '../wardKickplates.ts'

// Distances across the face in metres. The same worn areas change both
// the paint colour and the spread of the flashlight reflection.
const enamel = /* glsl */ `
  vec2 p = vMapUv;
  vec2 inset = vec2(${PLATE.width / 2}, ${PLATE.height / 2}) - abs(p);
  float edge = min(inset.x, inset.y);
  vec3 cloud = texture2D(map, weather).rgb;
  vec3 pits = texture2D(map, weather * 7.3).rgb;
  float rub = (1.0 - smoothstep(0.002, 0.033, edge)) * (0.45 + 0.55 * cloud.g);
  float chip = smoothstep(0.66, 0.79, pits.b + 0.25 * cloud.g - edge * 48.0);
  float dirt = smoothstep(0.12, 0.35, -p.y + 0.08 * (cloud.r - 0.5));
  // Short boot scuffs break up the dust near the bottom rail.
  float streak = texture2D(map, weather * vec2(1.8, 16.0) + vec2(0.0, p.x * 1.7)).r;
  float scuff = dirt * smoothstep(0.66, 0.87, streak) * pits.r;
  vec3 paint = vec3(0.215, 0.41, 0.335) * (0.80 + 0.31 * cloud.b + 0.09 * pits.g);
  paint *= 1.0 - dirt * (0.13 + 0.24 * cloud.g) - scuff * 0.5;
  paint = mix(paint, vec3(0.52, 0.56, 0.45), rub);
  paint = mix(paint, vec3(0.092, 0.053, 0.026), chip);
  float rough = mix(0.74 + 0.13 * cloud.r, 0.32, rub) + 0.08 * chip;

  // Four countersunk slotted heads with a narrow oxidised seat. Filter
  // the rim and slot as they fall below one pixel on the long approach.
  vec2 screw = inset - 0.032;
  float r = length(screw);
  float aa = max(0.00015, 0.5 * fwidth(r));
  float seat = 1.0 - smoothstep(0.011 - aa, 0.011 + aa, r);
  float head = 1.0 - smoothstep(0.008 - aa, 0.008 + aa, r);
  float slot = abs(dot(screw, vec2(0.8, 0.6)));
  float cut = 1.0 - smoothstep(0.001 - aa, 0.001 + aa, slot);
  paint *= 1.0 - 0.45 * cloud.r * (1.0 - smoothstep(0.011, 0.026, r));
  paint = mix(paint, vec3(0.028, 0.016, 0.009), seat);
  paint = mix(paint, vec3(0.057, 0.052, 0.041) * (1.0 - cut * 0.9), head);
  diffuseColor.rgb *= paint;
  rough = mix(rough, 0.48, head);
`

function finish() {
  const side = 128
  const map = new THREE.DataTexture(decayNoise(side), side, side)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true

  const material = new THREE.MeshStandardMaterial({ map })
  material.customProgramCacheKey = () => 'ward-kickplate'
  material.onBeforeCompile = shader => {
    // Offset the wear on opposite faces without sampling in world space.
    shader.vertexShader = 'varying vec2 weather;\n' + shader.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nweather = uv + sign(position.z) * vec2(0.13, 0.22);')
    shader.fragmentShader = 'varying vec2 weather;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <map_fragment>', enamel)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
  }
  return material
}

function plate(leaf: WardLeaf, material: THREE.MeshStandardMaterial) {
  const sheet = kickplateSheet(leaf)
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(sheet.index)
  for (const key of ['position', 'normal', 'uv'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(sheet[key], key === 'uv' ? 2 : 3))
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Ward kickplate'
  mesh.receiveShadow = true
  mesh.userData.bodycamNoCollide = true
  mesh.raycast = () => {} // direct hall probes and door impulses still hit the timber
  return mesh
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let material: THREE.MeshStandardMaterial | undefined
  const follow = WARD_LEAVES.map(leaf => {
    let mesh: ReturnType<typeof plate> | undefined
    return followKickplate<THREE.Object3D>(leaf, (parent, baked) => {
      if (!parent) {
        mesh?.removeFromParent()
        mesh?.geometry.dispose()
        mesh = undefined
        return
      }
      mesh ??= plate(leaf, material ??= finish())
      mesh.userData.bodycamSwings = !baked
      if (baked) mesh.position.set(leaf.x, leaf.y, leaf.z)
      else mesh.position.set(0, 0, 0)
      mesh.rotation.y = baked ? leaf.yaw : 0
      parent.add(mesh)
    })
  })
  register({
    onBeforeRender() {
      for (const sync of follow) sync(scene.children)
    },
    dispose() {
      for (const sync of follow) sync([])
      material?.map?.dispose()
      material?.dispose()
      material = undefined
    },
  })
}
