import * as THREE from 'three'
import { HALL, generator } from '../asylum.ts'
import { Crown, LEAK, LEAKS, Leak, type Drip } from '../leaks.ts'
import type { BodycamAPI } from '../registry.ts'

/** Beads, drops in the air and the crowns they throw up. */
const MOST = LEAKS.length * (1 + 4 + LEAK.crown)
/** Beyond this the lamps and flash make no visible difference to a drop. */
const FAINT = 0.002

const vertexShader = /* glsl */ `
  attribute vec3 head, tail, glow;
  attribute float radius;
  uniform mat4 lightMatrix;
  uniform vec2 screen;
  varying vec4 lightCoord;
  varying vec3 lamps;
  varying vec2 at;
  varying float cover, range;
  void main() {
    // A quad round the segment, widened in the picture to at least a pixel or
    // the drop would sparkle in and out of existence. It dims to match.
    vec4 a = viewMatrix * vec4(tail, 1.0), b = viewMatrix * vec4(head, 1.0);
    vec4 mid = mix(a, b, position.y);
    vec4 ca = projectionMatrix * a, cb = projectionMatrix * b, c = projectionMatrix * mid;
    vec2 run = (cb.xy / cb.w - ca.xy / ca.w) * screen;
    float len = length(run);
    vec2 along = len > 0.001 ? run / len : vec2(0.0, 1.0), across = vec2(-along.y, along.x);
    float own = radius * projectionMatrix[1][1] * screen.y / max(c.w, 0.05);
    float wide = max(own, 0.8);
    cover = min(1.0, 0.35 + 0.65 * own / wide);
    c.xy += (across * position.x + along * (position.y * 2.0 - 1.0)) * wide / screen * c.w;
    gl_Position = min(a.z, b.z) < -0.12 && max(a.z, b.z) < -0.12 ? c : vec4(2.0, 2.0, 2.0, 1.0);
    vec3 world = mix(tail, head, position.y);
    lightCoord = lightMatrix * vec4(world, 1.0);
    range = lightCoord.w;
    lamps = glow;
    at = vec2(position.x, position.y);
  }
`
// The beam's own projection and shadow map, as the dust in it uses. Water
// throws most of the light on past it, so this is a glint and not a surface.
const fragmentShader = /* glsl */ `
  #include <packing>
  uniform sampler2D depthMap;
  uniform float beam;
  varying vec4 lightCoord;
  varying vec3 lamps;
  varying vec2 at;
  varying float cover, range;
  void main() {
    float lit = 0.0;
    if (lightCoord.w > 0.0) {
      vec3 p = lightCoord.xyz / lightCoord.w;
      float r = length(p.xy * 2.0 - 1.0);
      if (r < 1.0) lit = step(p.z, unpackRGBAToDepth(texture2D(depthMap, p.xy))) * (1.0 - smoothstep(0.35, 1.0, r));
    }
    vec3 light = vec3(0.88, 0.94, 1.0) * lit * min(beam / (4.0 + range * range), 9.0) + lamps;
    float shape = (1.0 - at.x * at.x) * smoothstep(0.0, 0.25, at.y) * smoothstep(1.0, 0.92, at.y);
    gl_FragColor = vec4(light * shape * cover * 0.05, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function registerBodycamModule({ scene, state, register }: BodycamAPI): void {
  const random = generator(0xd21b)
  const leaks = LEAKS.map(({ every }) => new Leak(every, random))
  const crown = new Crown(random)

  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  const column = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size).setUsage(THREE.DynamicDrawUsage)
  const head = column(3), tail = column(3), glow = column(3), radius = column(1)
  Object.entries({ head, tail, glow, radius }).forEach(([name, attribute]) => geometry.setAttribute(name, attribute))
  geometry.instanceCount = 0
  const uniforms = {
    lightMatrix: { value: new THREE.Matrix4() }, depthMap: { value: null as THREE.Texture | null },
    beam: { value: 0 }, screen: { value: new THREE.Vector2(1, 1) },
  }
  const water = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }))
  water.name = 'Ceiling leaks'
  water.frustumCulled = false // the shader places them
  water.userData.bodycamNoCollide = true // sight lines and bullets look past it
  water.raycast = () => {}

  let torch: THREE.SpotLight | undefined
  let live = false
  const lamp = new THREE.Vector3(), spot = new THREE.Vector3(), tint = new THREE.Color()

  // The shadow map is only made during the renderer's first shadow pass.
  water.onBeforeRender = () => { uniforms.depthMap.value = torch?.shadow.map?.texture ?? null }

  /** Top of whoever is standing under a leak, or 0. */
  function under(x: number, z: number): number {
    const below = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) < LEAK.under
    if (!state.player.down && below(state.player.position)) return LEAK.head
    return state.zombies.some(o => o.alive && o.root.visible && below(o.root.position)) ? LEAK.head : 0
  }

  function put(i: number, x: number, y: number, z: number, size: number, dx = 0, dy = 0, dz = 0) {
    head.setXYZ(i, x, y, z)
    tail.setXYZ(i, x - dx, y - dy, z - dz)
    radius.setX(i, size)
    // Wall lamps and the muzzle flash. The beam needs its shadow, so the
    // shader does that one.
    tint.setRGB(0, 0, 0)
    spot.set(x, y, z)
    for (const light of state.lights) {
      if (!(light as THREE.PointLight).isPointLight || !light.visible || light.intensity <= 0) continue
      const { distance } = light as THREE.PointLight
      const d = light.getWorldPosition(lamp).distanceTo(spot)
      if (distance > 0 && d >= distance) continue
      const level = light.intensity / (0.3 + d * d) * (distance > 0 ? (1 - (d / distance) ** 4) ** 2 : 1)
      if (level < FAINT) continue
      tint.r += light.color.r * level
      tint.g += light.color.g * level
      tint.b += light.color.b * level
    }
    glow.setXYZ(i, tint.r, tint.g, tint.b)
  }

  register({
    order: 45, // after the flashlight has been aimed and the flash set
    onUpdate(dt) {
      // They come through the asylum's ceiling, so they wait for it.
      if (!live) {
        if (!scene.children.some(o => o.name === 'Asylum corridor')) return
        live = true
        scene.add(water)
      }
      crown.advance(dt)
      leaks.forEach((leak, i) => {
        const { x, z, rate } = LEAKS[i]
        for (const y of leak.advance(dt, under(x, z))) {
          crown.burst(x, y, z)
          if (!y) window.dispatchEvent(new CustomEvent<Drip>('bodycam:drip', { detail: { x, z, rate } }))
        }
      })
    },
    onBeforeRender() {
      if (!live) return
      torch ??= scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
      if (torch) {
        uniforms.lightMatrix.value = torch.shadow.matrix // shared, and filled in by the shadow pass
        uniforms.beam.value = torch.visible ? torch.intensity : 0
      }
      let n = 0
      leaks.forEach((leak, i) => {
        const { x, z } = LEAKS[i], bead = LEAK.radius * leak.bead
        put(n++, x, HALL.height - 2 * bead, z, bead, 0, -bead, 0)
        for (const age of leak.drops) {
          if (n >= MOST) break
          const y = Leak.height(age)
          put(n++, x, y, z, LEAK.radius, 0, y - Leak.height(Math.max(0, age - LEAK.shutter)), 0)
        }
      })
      for (const { at, way, size, live: flying } of crown.drops) {
        if (!flying || n >= MOST) continue
        const s = LEAK.shutter
        put(n++, ...at, LEAK.radius * size, way[0] * s, way[1] * s, way[2] * s)
      }
      geometry.instanceCount = n
      for (const attribute of [head, tail, glow, radius]) attribute.needsUpdate = true
    },
    onResize(width, height, ratio) { uniforms.screen.value.set(width * ratio / 2, height * ratio / 2) },
    dispose() {
      water.removeFromParent()
      geometry.dispose()
      water.material.dispose()
    },
  })
}
