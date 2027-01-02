// Bodycam Trial, pillar 3: something alive in the beam that is not a zombie.
// It keeps out of `state.zombies`, so the green tracker, the radio and the
// partner never pick it up.
import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { aimedAt, makeRat, startleRat, stepRat, type Watcher } from '../rat.ts'
import { PATTER } from '../ratFoley.ts'
import { poseRat, ratEyes, ratMesh } from '../ratModel.ts'
import type { BodycamAPI } from '../registry.ts'

export interface RatNoise { sound: 'claws' | 'squeal'; at: THREE.Vector3; effort: number }

/** Anything alive this close is the better thing to look at. */
const CROWDED = 3

function noise(detail: RatNoise) {
  window.dispatchEvent(new CustomEvent<RatNoise>('bodycam:rat', { detail }))
}

/** The light goes in at the eye and comes straight back out, red. From so near
 * the lens, two sparks show long before the animal does. */
function makeGlints() {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3))
  geometry.setAttribute('shine', new THREE.Float32BufferAttribute(new Float32Array(2), 1))
  const height = { value: 720 }
  const material = new THREE.ShaderMaterial({
    uniforms: { height }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float shine;
      uniform float height;
      varying float light;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        // 14 mm across with its flare. Below two pixels, dim it instead.
        float size = 0.5 * height * projectionMatrix[1][1] * 0.014 / max(gl_Position.w, 0.1);
        gl_PointSize = clamp(size, 2.0, 14.0);
        light = shine * min(1.0, 0.55 + 0.45 * size / 2.0);
        if (shine <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float light;
      void main() {
        vec2 p = 2.0 * gl_PointCoord - 1.0;
        float b = max(0.0, 1.0 - 0.7 * dot(p, p));
        gl_FragColor = vec4(vec3(2.6, 0.95, 0.42) * light * b, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const points = new THREE.Points(geometry, material)
  points.name = 'Rat eyes'
  points.frustumCulled = false
  return { points, geometry, material, height }
}

export function registerBodycamModule({ scene, camera, state, register }: BodycamAPI): void {
  const mind = makeRat(generator(20))
  const { index, color, position, normal } = ratMesh()
  const geometry = new THREE.BufferGeometry()
  for (const [name, data] of [['position', position], ['normal', normal]] as const) {
    geometry.setAttribute(name, new THREE.BufferAttribute(data, 3).setUsage(THREE.DynamicDrawUsage))
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Rat'
  mesh.castShadow = mesh.receiveShadow = true
  // Out of the hall it is drawn with nothing in it, rather than hidden, so its
  // shaders are ready before it first steps into the light.
  mesh.frustumCulled = false
  geometry.setDrawRange(0, 0)

  const glints = makeGlints()
  const view = new THREE.Vector3()
  let patter = 0

  function watcher(): Watcher {
    camera.getWorldDirection(view)
    const flat = Math.hypot(view.x, view.z) || 1
    const { x, z } = state.player.position
    return { x, z, fx: view.x / flat, fz: view.z / flat, pitch: Math.asin(THREE.MathUtils.clamp(view.y, -1, 1)) }
  }
  /** Bright only while the light is on it and the eye is turned to the lens. */
  function shine(from: Watcher) {
    const { position: place, shine: level } = glints.geometry.attributes
    const lit = mind.mode === 'away' ? 0 : THREE.MathUtils.smoothstep(aimedAt(mind, from), 0.78, 0.93)
    ratEyes(mind, state.player.position.y).forEach(({ at: [x, y, z], way }, i) => {
      const dx = from.x - x, dz = from.z - z
      const facing = (dx * way[0] + dz * way[1]) / (Math.hypot(dx, dz) || 1)
      place.setXYZ(i, x, y, z)
      level.setX(i, lit * THREE.MathUtils.smoothstep(facing, 0.15, 0.6))
    })
    place.needsUpdate = level.needsUpdate = true
  }
  const at = () => new THREE.Vector3(mind.x, state.player.position.y + 0.03, mind.z)

  register({
    order: 12, // after the chest camera and the zombies have moved
    onInit() { scene.add(mesh, glints.points) },
    onResize(_width, height, ratio) { glints.height.value = height * ratio },
    onUpdate(dt) {
      // The scaffold's side room and far doors are shut.
      if (!scene.children.some(o => o.visible && o.name === 'Asylum corridor')) return
      const quiet = !state.player.down && !state.dark && !state.zombies.some(z => z.alive &&
        z.root.position.distanceTo(state.player.position) < CROWDED)
      const from = watcher(), before = mind.mode
      if (stepRat(mind, from, quiet, dt)) noise({ sound: 'squeal', at: at(), effort: 1 })
      const out = mind.mode !== 'away'
      geometry.setDrawRange(0, out ? Infinity : 0)
      if (out || before !== 'away') shine(from)
      if (!out) return
      patter -= dt
      if (mind.speed > 0.4 && patter <= 0) {
        patter = PATTER
        noise({ sound: 'claws', at: at(), effort: Math.min(1, mind.speed / 3) })
      }
      poseRat(mind, state.player.position.y, position, normal)
      geometry.attributes.position.needsUpdate = geometry.attributes.normal.needsUpdate = true
    },
    onShot() { startleRat(mind, state.player.position) },
    dispose() {
      for (const o of [mesh, glints.points]) o.removeFromParent()
      for (const o of [geometry, material, glints.geometry, glints.material]) o.dispose()
    },
  })
}
