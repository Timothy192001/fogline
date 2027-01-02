import * as THREE from 'three'
import { BRACKET, bracketMask } from '../sconceShadows.ts'
import type { BodycamAPI } from '../registry.ts'

// Attenuate only the incident point light, before the plaster BRDF. Three
// already multiplies it by this frame's flicker. Beam, bounce and muzzle
// lighting then add at full strength, including their cookies and occlusion.
// No dependency on light array order (shadow casters sort to the front).
const projection = /* glsl */ `
  #if NUM_POINT_LIGHTS > 0
    varying mat3 vHallAxes;
    uniform sampler2D bracketMask;
    void bracketLight(const in PointLight lamp, const in vec3 p, out IncidentLight light) {
      getPointLightInfo(lamp, p, light);
      if (abs(lamp.distance - ${BRACKET.range}) > 0.001) return;

      // Undo the rigid model-view rotation. Opposite walls have opposite
      // signed offsets. Reject the back of the plaster and the other wall.
      vec3 ray = (lamp.position - p) * vHallAxes;
      if (abs(abs(ray.x) - ${BRACKET.reach}) > 0.002) return;
      vec2 uv = vec2(0.5 + ray.z / ${BRACKET.width.toFixed(1)}, ray.y / ${BRACKET.height - BRACKET.bottom});
      light.color *= 1.0 - texture2D(bracketMask, uv).r;
    }
  #endif
`

function dress(wall: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>) {
  const mask = new THREE.DataTexture(bracketMask(), BRACKET.size, BRACKET.size, THREE.RedFormat)
  mask.magFilter = mask.minFilter = THREE.LinearFilter
  mask.needsUpdate = true

  // Keep the room's material and compile hooks intact for a hall handover.
  // The clone borrows its scans and chains the peeling paint and spot meter.
  const source = wall.material
  const material = source.clone()
  material.customProgramCacheKey = () => source.customProgramCacheKey() + '|bracket'
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer)
    shader.uniforms.bracketMask = { value: mask }
    shader.vertexShader = 'varying mat3 vHallAxes;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHallAxes = mat3(modelViewMatrix);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + projection)
      .replace('#include <lights_fragment_begin>', `
        #define getPointLightInfo bracketLight
        #include <lights_fragment_begin>
        #undef getPointLightInfo
      `)
  }
  wall.material = material
  return {
    wall, material,
    sync() {
      // The asylum streams higher resolution scans into the original.
      material.map = source.map
      material.normalMap = source.normalMap
    },
    dispose() {
      if (wall.material === material) wall.material = source
      material.dispose()
      mask.dispose()
    },
  }
}

function isWall(node: THREE.Object3D): node is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  return node.name === 'Asylum wall' && node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  let active: ReturnType<typeof dress> | undefined
  register({
    order: 61,
    onBeforeRender() {
      const hall = scene.children.find(node => node.visible && node.name === 'Asylum corridor')
      const wall = hall?.children.find(isWall)
      if (active && (active.wall !== wall || active.wall.material !== active.material)) {
        active.dispose()
        active = undefined
      }
      if (wall) {
        active ??= dress(wall)
        active.sync()
      }
    },
    dispose() {
      active?.dispose()
      active = undefined
    },
  })
}
