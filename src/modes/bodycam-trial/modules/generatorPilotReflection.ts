import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import {
  PILOT_REFLECTION, crescentAim, crescentGlsl, crescentMesh, followPilot, lensColour, lensFrame,
  reflectionTint, rimRadius, type LensFrame, type PilotReading, type Swatch,
} from '../generatorPilotReflection.ts'

// The green pilot on the generator's control panel throws a thin green
// crescent onto the steel bezel around it. Nothing here owns the pilot or
// the generator (modules/wardGenerator.ts builds them, the level flow and any
// power module drive the pilot's material); this module only reads them.
//
// - Anchored: the crescent is a child of the pilot mesh, built from the lens
//   batch's own vertices, so the engine's shiver carries it along.
// - Same frame: the pilot is read again right before the crescent is drawn,
//   after every module has run. A hidden or unlit pilot takes the crescent
//   with it in that very draw; a hidden pilot mesh hides its children anyway.
// - No light: one tiny additive, unlit, depth-tested ring. It never writes
//   depth, never casts shadows and never touches the red warning lamp.

const HALL = 'Asylum corridor'
const GENERATOR = 'Ward generator'
const PILOT = 'Generator pilot'
const NAME = 'Generator pilot reflection'

const vertexShader = /* glsl */ `
  attribute vec3 ring;
  varying vec3 vRing;
  #include <common>
  #include <fog_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vRing = ring;
    #include <begin_vertex>
    #include <project_vertex>
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 tint;
  uniform vec4 aim;
  varying vec3 vRing;
  #include <common>
  #include <fog_pars_fragment>
  #include <logdepthbuf_pars_fragment>
  ${crescentGlsl}
  void main() {
    #include <logdepthbuf_fragment>
    float weight = crescentWeight(vRing, aim);
    if (weight <= 0.0) discard;
    gl_FragColor = vec4(tint * weight, 1.0);
    // Additive light fades to nothing in fog rather than to the fog colour.
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      gl_FragColor.rgb *= 1.0 - fogFactor;
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface Reflection {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
}

function firstMaterial(mesh: THREE.Mesh) {
  return Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
}

/** The pilot as drawn this instant. Undefined when it has nothing to read. */
function readPilot(pilot: THREE.Mesh): PilotReading | undefined {
  const m = firstMaterial(pilot) as (THREE.Material & { color?: unknown }) | undefined
  if (!m || !(m.color instanceof THREE.Color)) return undefined
  return {
    color: m.color,
    opacity: m.opacity,
    transparent: m.transparent,
    shown: pilot.visible && m.visible && m.colorWrite,
  }
}

/** The glass's own hue. Without vertex colours the material carries it. */
function glassOf(pilot: THREE.Mesh, geometry: THREE.BufferGeometry): Swatch {
  const m = firstMaterial(pilot)
  const color = geometry.getAttribute('color')
  if (!m?.vertexColors || !(color instanceof THREE.BufferAttribute) || color.itemSize !== 3 || color.normalized) {
    return { r: 1, g: 1, b: 1 }
  }
  return lensColour(color.array)
}

/** Generator body vertices in the pilot's coordinates, for finding the bezel. */
function bodyAround(pilot: THREE.Mesh): ArrayLike<number> | undefined {
  const body = pilot.parent
  if (!(body instanceof THREE.Mesh) || !(body.geometry instanceof THREE.BufferGeometry)) return
  const p = body.geometry.getAttribute('position')
  if (!(p instanceof THREE.BufferAttribute) || p.itemSize !== 3 || p.normalized) return
  pilot.updateMatrix()
  if (pilot.matrix.equals(new THREE.Matrix4())) return p.array
  const toPilot = pilot.matrix.clone().invert()
  const out = new Float32Array(p.count * 3), v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(toPilot).toArray(out, i * 3)
  return out
}

function lensOf(geometry: THREE.BufferGeometry): LensFrame | undefined {
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
  if (!(p instanceof THREE.BufferAttribute) || !(n instanceof THREE.BufferAttribute) ||
      p.itemSize !== 3 || n.itemSize !== 3 || p.normalized || n.normalized || p.count !== n.count) return
  return lensFrame(p.array.subarray(0, p.count * 3), n.array.subarray(0, n.count * 3))
}

function mount(pilot: THREE.Mesh, source: THREE.BufferGeometry): Reflection | undefined {
  const frame = lensOf(source)
  if (!frame) return
  const shape = crescentMesh(frame, rimRadius(frame, bodyAround(pilot)))
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3))
  geometry.setAttribute('ring', new THREE.Float32BufferAttribute(shape.ring, 3))
  geometry.setIndex(shape.index)
  geometry.computeBoundingSphere()

  const glass = glassOf(pilot, source)
  const tint = new THREE.Color(0, 0, 0)
  const aim = new THREE.Vector4(1, 0, 0, 0)
  const material = new THREE.ShaderMaterial({
    name: NAME,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tint: { value: null }, aim: { value: null } }]),
    vertexShader, fragmentShader,
    transparent: true, blending: THREE.AdditiveBlending,
    depthTest: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    side: THREE.FrontSide, fog: true, toneMapped: false,
  })
  // merge() clones values; hand the live objects back so writes reach the GPU.
  material.uniforms.tint.value = tint
  material.uniforms.aim.value = aim

  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = NAME
  mesh.castShadow = mesh.receiveShadow = false
  mesh.raycast = () => {}

  // Read everything at the last possible moment, once per draw and per view
  // (the puddle mirror draws the hall from its own eye before the main pass).
  const eye = new THREE.Vector3(), toLens = new THREE.Matrix4()
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const reading = mesh.parent === pilot && pilot.geometry === source ? readPilot(pilot) : undefined
    const { r, g, b } = reflectionTint(glass, reading)
    tint.setRGB(r, g, b)
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toLens.copy(mesh.matrixWorld).invert())
    const view = crescentAim(frame, [eye.x, eye.y, eye.z])
    aim.set(view.x, view.y, view.oblique, view.facing)
    // Upload even if three thinks this material is still bound from the last pass.
    material.uniformsNeedUpdate = true
  }
  pilot.add(mesh)
  return { mesh }
}

function release({ mesh }: Reflection) {
  mesh.removeFromParent()
  mesh.geometry.dispose()
  mesh.material.dispose()
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const follow = followPilot<THREE.Mesh, THREE.BufferGeometry, Reflection>(mount, release)
  register({
    order: PILOT_REFLECTION.order,
    onBeforeRender() {
      // Direct children only: this runs every frame.
      const hall = scene.children.find(child => child.name === HALL)
      const generator = hall?.children.find(child => child.name === GENERATOR)
      const pilot = generator?.children.find(child => child.name === PILOT)
      if (!(pilot instanceof THREE.Mesh) || !(pilot.geometry instanceof THREE.BufferGeometry)) {
        follow.sync(undefined, undefined)
        return
      }
      follow.sync(pilot, pilot.geometry)
    },
    dispose() {
      follow.dispose()
    },
  })
}
