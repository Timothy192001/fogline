// Drifting smoke: thin banks of it rolling over no man's land and the parapet
// on the wind, the faintest haze hanging in the bays, earth thrown up where
// rounds punch the sandbags, the brown columns of shell bursts out in the
// open and the flares' trails. Each puff is lit by the overcast daylight like
// the trench round it, plus the lights near it scattering forward toward the
// lens, so a muzzle flash or a hurricane lamp still picks it out. It is kept
// thin: grey wisps against the bright cloud, never a pall over the day.
import * as THREE from 'three'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { BATTLE_EVENT, type BattleEvent } from '../battle.ts'
import { BUDGET, puff, tier, wind } from '../atmosphere.ts'
import { FIELD_LIGHT_GLSL, createFieldLights, fieldLightUniforms } from '../fieldLights.ts'
import { WALKWAY } from '../layout.ts'
import { PITCH, localX } from '../assault.ts'

/** Ask for a puff: window.dispatchEvent(new CustomEvent(SMOKE_EVENT, { detail: Puff })). */
export const SMOKE_EVENT = 'bodycam-trench:smoke'
export interface PuffSpec {
  x: number; y: number; z: number
  size: number; life: number; alpha: number
  /** 0 grey smoke, 1 brown earth. */
  earth?: number
  vx?: number; vy?: number; vz?: number
  /** Share of the scene fog it takes: shell columns far off stay readable. */
  fog?: number
}

interface Puff extends Required<PuffSpec> { age: number; spin: number; turn: number; kind: 'bank' | 'haze' | 'event' }

const VERTEX = /* glsl */ `
  attribute vec4 iPos;
  attribute vec4 iLook;
  varying vec2 vUv;
  varying vec3 vLight;
  varying float vAlpha;
  varying float vEarth;
  varying float vFog;
  uniform float uFogDensity;
  ${FIELD_LIGHT_GLSL}
  void main() {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float c = cos(iLook.y), s = sin(iLook.y);
    vec2 corner = mat2(c, s, -s, c) * position.xy;
    vec3 world = iPos.xyz + (right * corner.x + up * corner.y) * iPos.w;
    vec3 view = world - cameraPosition;
    float range = length(view);
    // Light where this part of the puff is: gradients across big puffs.
    vLight = fieldLight(world, view / max(range, 1e-3), 4.0);
    vUv = position.xy + 0.5;
    // Thin out right at the lens rather than fill the frame.
    float near = smoothstep(0.4, 1.6, length(iPos.xyz - cameraPosition) - 0.35 * iPos.w);
    vAlpha = iLook.x * near;
    vEarth = iLook.z;
    float f = uFogDensity * range;
    vFog = 1.0 - exp(-f * f * iLook.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`
const FRAGMENT = /* glsl */ `
  uniform sampler2D uPuff;
  uniform vec3 uFogColor;
  varying vec2 vUv;
  varying vec3 vLight;
  varying float vAlpha;
  varying float vEarth;
  varying float vFog;
  void main() {
    float d = texture2D(uPuff, vUv).r;
    float a = d * vAlpha;
    if (a < 0.003) discard;
    // Grey powder smoke and brown thrown earth, as they look under cloud.
    vec3 albedo = mix(vec3(0.46, 0.47, 0.48), vec3(0.3, 0.25, 0.19), vEarth);
    vec3 c = min(albedo * vLight, vec3(24.0));
    c = mix(c, uFogColor, vFog);
    gl_FragColor = vec4(c, a * (1.0 - 0.6 * vFog));
    #include <colorspace_fragment>
  }
`

/** A soft lumpy puff: radial falloff carved by a few octaves of value noise. */
function puffTexture(side: number): THREE.DataTexture {
  const data = new Uint8Array(side * side * 4)
  const hash = (x: number, y: number) => {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return h - Math.floor(h)
  }
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const u = x / side - 0.5, v = y / side - 0.5
      let n = 0, amp = 0.5, f = 3
      for (let o = 0; o < 5; o++) { n += amp * noise(u * f + 5, v * f + 9); amp *= 0.5; f *= 2.1 }
      const r = Math.hypot(u, v) * 2
      const body = Math.max(0, 1 - r * (0.75 + 0.6 * n))
      // Zero well inside the card's edge, so no puff ever shows a straight side.
      const edge = 1 - Math.min(1, Math.max(0, (r - 0.55) / 0.4))
      const k = Math.min(1, body ** 2 * (0.3 + 0.85 * n) * edge * edge * (3 - 2 * edge))
      const i = (y * side + x) * 4
      data[i] = data[i + 1] = data[i + 2] = Math.round(255 * k)
      data[i + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, side, side)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

function createSmoke(ctx: TrenchContext) {
  const { scene, settings } = ctx
  const quality = tier(settings.quality, matchMedia('(pointer: coarse)').matches)
  const lite = quality === 'low'
  const max = BUDGET[quality].puffs
  const banks = Math.round(max * 0.4), haze = Math.round(max * 0.2)
  const puffs: Puff[] = []
  const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
  const eye = new THREE.Vector3()

  const make = (p: PuffSpec, kind: Puff['kind'], age = 0): Puff => ({
    earth: 0, vx: 0, vy: 0, vz: 0, fog: 1, ...p, age, spin: Math.random() * 6.28, turn: (Math.random() - 0.5) * 0.12, kind,
  })
  function bank(age: number, upwind: boolean, at: THREE.Vector3): Puff {
    const w = wind(ctx.state.time)
    const a = Math.random() * Math.PI * 2, r = rnd(7, 38)
    let x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r
    if (upwind) {
      // Come in from upwind, so the banks keep rolling over.
      const k = Math.hypot(w.x, w.z) || 1
      x = at.x - (w.x / k) * rnd(22, 40) + (Math.random() - 0.5) * 30
      z = at.z - (w.z / k) * rnd(22, 40) + (Math.random() - 0.5) * 30
    }
    return make({ x, y: rnd(2.4, 6), z, size: rnd(4, 9), life: rnd(40, 75), alpha: rnd(0.05, 0.12), earth: 0.15, fog: 0.55 }, 'bank', age)
  }
  /** In whichever line the wearer is nearest (the front repeats each PITCH). */
  function hazePuff(age: number): Puff {
    const r = WALKWAY[Math.floor(Math.random() * WALKWAY.length) % WALKWAY.length]
    const origin = eye.x - localX(eye.x)
    return make({
      x: origin + rnd(r.x0 + 0.2, r.x1 - 0.2), y: rnd(0.6, 2.1), z: rnd(r.z0, r.z1), size: rnd(1.6, 3.2), life: rnd(25, 45),
      alpha: rnd(0.018, 0.04), vx: 0, vy: 0.02, vz: (Math.random() - 0.5) * 0.15, fog: 1,
    }, 'haze', age)
  }
  ctx.camera.getWorldPosition(eye)
  for (let i = 0; i < banks; i++) puffs.push(bank(Math.random() * 40, false, eye))
  for (let i = 0; i < haze; i++) puffs.push(hazePuff(Math.random() * 25))

  const add = (p: PuffSpec) => {
    const events = puffs.filter(q => q.kind === 'event')
    if (events.length >= max - banks - haze) {
      // Replace the one nearest its end.
      let worst = events[0]
      for (const q of events) if (q.age / q.life > worst.age / worst.life) worst = q
      puffs.splice(puffs.indexOf(worst), 1)
    }
    puffs.push(make(p, 'event'))
  }

  // ---- the battle: dust off the parapet, columns from the shells
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const onBattle = (e: Event) => {
    const b = (e as CustomEvent<BattleEvent>).detail
    if (b.kind === 'burst') {
      for (const r of b.rounds) {
        if (!r.strike) continue
        const t = setTimeout(() => {
          timers.delete(t)
          // The earth kicked up over the sandbags is what shows from inside the trench.
          const y = Math.max(r.y, 2.5) + 0.1
          add({ x: r.x, y, z: r.z, size: 0.4, life: rnd(2.2, 3.4), alpha: 0.6, earth: 1, vx: 0.6, vy: 0.9, vz: 0 })
          add({ x: r.x + 0.1, y: y + 0.1, z: r.z + 0.1, size: 0.22, life: 1.5, alpha: 0.75, earth: 1, vx: 1, vy: 1.8, vz: 0 })
        }, r.delay * 1000)
        timers.add(t)
      }
    } else if (b.kind === 'blast') {
      const n = lite ? 4 : 8
      for (let i = 0; i < n; i++) {
        add({
          x: b.x + (Math.random() - 0.5) * 3, y: 2 + Math.random() * 3, z: b.z + (Math.random() - 0.5) * 3,
          size: rnd(3, 7) * b.strength, life: rnd(9, 16), alpha: rnd(0.3, 0.48), earth: 0.75,
          vx: (Math.random() - 0.5) * 2, vy: rnd(1.5, 5), vz: (Math.random() - 0.5) * 2, fog: 0.22,
        })
      }
    }
  }
  const onPuff = (e: Event) => add((e as CustomEvent<PuffSpec>).detail)
  addEventListener(BATTLE_EVENT, onBattle)
  addEventListener(SMOKE_EVENT, onPuff)

  // ---- the draw: one instanced card per puff, farthest first
  const geometry = new THREE.InstancedBufferGeometry()
  const plane = new THREE.PlaneGeometry(1, 1, 3, 3)
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  const look = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
  pos.setUsage(THREE.DynamicDrawUsage)
  look.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('iPos', pos)
  geometry.setAttribute('iLook', look)
  geometry.instanceCount = 0
  const texture = puffTexture(lite ? 64 : 128)
  const lightUniforms = fieldLightUniforms()
  const fog = scene.fog as THREE.FogExp2 | null
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: {
      ...lightUniforms, uPuff: { value: texture },
      uFogColor: { value: new THREE.Color(fog?.color ?? 0x0c0c0d) }, uFogDensity: { value: fog?.density ?? 0.05 },
    },
    transparent: true, depthWrite: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.name = 'Drifting smoke'
  scene.add(mesh)
  const lights = createFieldLights(scene)
  const order: { p: Puff; d: number }[] = []
  let section = ctx.state.assault.section
  // Build every shader the weather and the shells will need now, at the start,
  // not the first time a flare or a shell burst appears mid-fight (a long stall
  // on a phone, and enough to lose the GPU context on a slow one).
  try { ctx.renderer.compile(scene, ctx.camera) } catch (error) { console.warn('Bodycam Trench Warfare: precompile failed', error) }

  return {
    update(dt: number, s: TrenchState) {
      mesh.visible = !s.dark
      ctx.camera.getWorldPosition(eye)
      lights.update(dt, ctx.camera, [lightUniforms], s.dark)
      const f = scene.fog as THREE.FogExp2 | null
      if (f) {
        material.uniforms.uFogColor.value.copy(f.color)
        material.uniforms.uFogDensity.value = f.density
      }
      // A captured line becomes the wearer's own: the whole front moves back
      // one pitch under them (assault.ts), so the smoke moves with it.
      if (s.assault.section !== section) {
        const shift = (s.assault.section - section) * PITCH
        section = s.assault.section
        for (const p of puffs) p.x += shift
      }
      const w = wind(s.time)
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]
        p.age += dt
        // Banks ride the wind; down in the trench the air barely moves.
        const carry = p.kind === 'haze' ? 0.04 : p.y > 2.2 ? 0.8 : 0.25
        p.x += (p.vx + w.x * carry) * dt
        p.y += p.vy * dt
        p.z += (p.vz + w.z * carry) * dt
        if (p.kind === 'event') {
          p.vx *= Math.exp(-dt * 0.8)
          p.vy *= Math.exp(-dt * 0.5)
          p.vz *= Math.exp(-dt * 0.8)
        }
        p.spin += p.turn * dt
        const far = Math.hypot(p.x - eye.x, p.z - eye.z)
        if (p.age >= p.life || (p.kind === 'bank' && far > 55)) {
          if (p.kind === 'bank') puffs[i] = bank(0, true, eye)
          else if (p.kind === 'haze') puffs[i] = hazePuff(0)
          else puffs.splice(i, 1)
        }
      }
      order.length = 0
      for (const p of puffs) order.push({ p, d: (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2 })
      order.sort((a, b) => b.d - a.d)
      const P = pos.array as Float32Array, L = look.array as Float32Array
      let n = 0
      for (const { p } of order) {
        const life = puff(p.age, p.life)
        if (life.alpha <= 0.002 || n >= max) continue
        P.set([p.x, p.y, p.z, p.size * life.grow], n * 4)
        L.set([p.alpha * life.alpha, p.spin, p.earth, p.fog], n * 4)
        n++
      }
      geometry.instanceCount = n
      pos.needsUpdate = look.needsUpdate = true
    },
    dispose() {
      removeEventListener(BATTLE_EVENT, onBattle)
      removeEventListener(SMOKE_EVENT, onPuff)
      for (const t of timers) clearTimeout(t)
      scene.remove(mesh)
      geometry.dispose()
      plane.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let smoke: ReturnType<typeof createSmoke> | undefined
  api.register({
    order: 46,
    onInit(ctx) { smoke = createSmoke(ctx) },
    onUpdate(dt, state) { smoke?.update(dt, state) },
    dispose() {
      smoke?.dispose()
      smoke = undefined
    },
  })
}
