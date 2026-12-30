import * as THREE from 'three'
import { SPARKS, SparkField, followGenerator, glow, ventFromBounds, type Vent } from '../generatorSparks.ts'
import { BODYCAM_POSTFX } from '../postfx.ts'
import type { BodycamAPI } from '../registry.ts'

// Every spark is one screen-aligned capsule from where it was a shutter ago
// to where it is now. One indexed draw for the whole pool, depth tested
// against the casing, the boards and anyone standing in front, never written
// to depth and never lighting anything. Additive linear light.
const vertexShader = /* glsl */ `
  attribute vec3 velocity;
  attribute vec2 corner;
  attribute float heat;
  uniform vec2 viewport;
  uniform float shutter, radius, minRadius, maxRadius;
  varying vec4 vStreak;
  varying float vHeat;
  void main() {
    vHeat = heat;
    vec4 head = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 tail = projectionMatrix * modelViewMatrix * vec4(position - velocity * shutter, 1.0);
    if (heat <= 0.0 || head.w < 0.05 || tail.w < 0.05) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vStreak = vec4(0.0, 0.0, 1.0, 1.0);
      return;
    }
    vec2 halfSize = 0.5 * viewport;
    vec2 axis = head.xy / head.w * halfSize - tail.xy / tail.w * halfSize;
    float len = length(axis);
    vec2 dir = len > 1e-3 ? axis / len : vec2(1.0, 0.0);
    // A few millimetres of white-hot metal, never thinner than a pixel.
    float r = clamp(radius * projectionMatrix[1][1] * halfSize.y / head.w, minRadius, maxRadius);
    bool front = corner.x > 0.5;
    vec4 clip = front ? head : tail;
    vec2 offset = r * (dir * (front ? 1.0 : -1.0) + vec2(-dir.y, dir.x) * corner.y);
    clip.xy += offset / halfSize * clip.w;
    gl_Position = clip;
    // Pixels along the streak from the tail and across it, its length and radius.
    vStreak = vec4(front ? len + r : -r, r * corner.y, len, r);
    // Spread the same energy over a longer smear, like a real exposure.
    vHeat *= (2.0 * r) / (2.0 * r + len);
  }
`

const fragmentShader = /* glsl */ `
  uniform float gain;
  varying vec4 vStreak;
  varying float vHeat;
  void main() {
    float x = vStreak.x, len = vStreak.z, r = vStreak.w;
    // Distance to the core segment in radii. The tail is a shutter older and cooler.
    vec2 d = vec2(max(0.0, max(-x, x - len)), vStreak.y) / r;
    float core = exp(-2.6 * dot(d, d));
    if (core < 0.02) discard;
    float h = vHeat * mix(0.5, 1.0, clamp(x / max(len, 1e-3), 0.0, 1.0));
    vec3 ember = vec3(0.85, 0.14, 0.02);
    vec3 orange = vec3(1.0, 0.46, 0.12);
    vec3 white = vec3(1.0, 0.86, 0.6);
    vec3 color = mix(ember, orange, smoothstep(0.05, 0.45, h));
    color = mix(color, white, smoothstep(0.55, 1.0, h));
    gl_FragColor = vec4(color * gain * h * core, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface Pool {
  field: SparkField
  write(dark: boolean): void
}

function sparkMesh(field: SparkField) {
  const { cap } = field.config
  const head = new Float32Array(cap * 12)
  const velocity = new Float32Array(cap * 12)
  const heat = new Float32Array(cap * 4)
  const corner = new Float32Array(cap * 8)
  const index: number[] = []
  for (let i = 0; i < cap; i++) {
    corner.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8)
    const v = i * 4
    index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
  }
  const geometry = new THREE.BufferGeometry()
  const dynamic = (array: Float32Array, size: number) =>
    new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage)
  const position = dynamic(head, 3), motion = dynamic(velocity, 3), glowing = dynamic(heat, 1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('velocity', motion)
  geometry.setAttribute('heat', glowing)
  geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 2))
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  geometry.boundingSphere = reachSphere(field.vent)

  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    uniforms: {
      viewport: { value: new THREE.Vector2(1, 1) },
      shutter: { value: BODYCAM_POSTFX.smear.shutter },
      radius: { value: 0.0035 },
      minRadius: { value: 1.15 },
      maxRadius: { value: 3.2 },
      gain: { value: 7.5 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Generator sparks'
  mesh.castShadow = mesh.receiveShadow = false
  mesh.visible = false
  // Not a surface: keep it out of every sight, impact and foley ray.
  mesh.raycast = () => {}
  const view = new THREE.Vector4()
  mesh.onBeforeRender = renderer => {
    renderer.getCurrentViewport(view)
    material.uniforms.viewport.value.set(Math.max(1, view.z), Math.max(1, view.w))
  }

  function write(dark: boolean) {
    let n = 0
    for (const s of field.sparks) {
      const light = glow(s)
      if (light <= 0) continue
      for (let c = 0; c < 4; c++) {
        const v = n * 4 + c
        head.set(s.position, v * 3)
        velocity.set(s.velocity, v * 3)
        heat[v] = light
      }
      n++
    }
    geometry.setDrawRange(0, n * 6)
    // Between bursts the pilot lamp is the only lit point on the machine.
    mesh.visible = n > 0 && !dark
    if (!n) return
    position.needsUpdate = motion.needsUpdate = glowing.needsUpdate = true
  }

  return { mesh, write }
}

/** Generous enough for every flight, skip and skid, so culling never clips a spark. */
function reachSphere(vent: Vent) {
  const { origin, normal } = vent
  const out = SPARKS.reach / 2
  const centre = new THREE.Vector3(origin[0] + normal[0] * out, (origin[1] + vent.floor) / 2 + 0.1, origin[2] + normal[2] * out)
  return new THREE.Sphere(centre, SPARKS.reach / 2 + vent.halfWidth + 0.4)
}

export function registerBodycamModule({ scene, reducedMotion, register }: BodycamAPI) {
  // Nothing to suppress halfway: under reduced motion the machine never spits.
  if (reducedMotion) return
  let pool: Pool | undefined
  const follow = followGenerator<THREE.Object3D>(generator => {
    if (!(generator instanceof THREE.Mesh)) return undefined
    const position = generator.geometry.getAttribute('position')
    if (!position?.count) return undefined
    const box = new THREE.Box3().setFromBufferAttribute(position)
    // The casing is baked in hall space, so its own origin is the hall origin
    // and the wearer's approach: pick the end guard on that side.
    const vent = ventFromBounds({ min: box.min.toArray(), max: box.max.toArray() })
    if (!vent) return undefined
    const field = new SparkField(vent, { seed: Math.floor(Math.random() * 2 ** 32) })
    const { mesh, write } = sparkMesh(field)
    generator.add(mesh)
    pool = { field, write }
    return () => {
      field.clear()
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
      if (pool?.field === field) pool = undefined
    }
  })
  register({
    order: 5,
    onUpdate(dt) {
      follow(scene.children)
      pool?.field.update(dt)
    },
    onBeforeRender(state) {
      follow(scene.children)
      pool?.write(state.dark)
    },
    dispose() { follow([]) },
  })
}
