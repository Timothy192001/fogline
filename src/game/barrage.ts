// The war at night, seen from the trench (Sound chat file): shells landing out in the fog light it up for a
// moment (a white-hot core, a big orange bloom in the fog, the sky above it lit, a dull red glow that dies
// away), and far down the line the guns keep flickering along the horizon, in bursts of drumfire with quiet
// spells between. The sound comes after the flash, as it would (soundscape.ts delays it by distance / 343 m/s).
// One instanced mesh of camera-facing glows (one draw call); a fixed pool, nothing made while playing.
import * as THREE from 'three'
import { flashK } from '../engine/accessui.ts'
import { FLASH } from '../engine/access.ts'
import { Puffs } from './effects.ts'

/** Tuning. */
export const BARRAGE = {
  pool: 28,
  /** The far front: how far off (m), and the arc of bearings (radians from +x, through -z ahead). */
  far: [260, 430] as [number, number],
  arc: [0.12, Math.PI - 0.12] as [number, number],
  /** Drumfire bursts: how long a burst lasts and the quiet between (s), and the gap between flashes in one. */
  burst: [6, 22] as [number, number],
  quiet: [10, 40] as [number, number],
  gap: [0.12, 1.4] as [number, number],
  /** Overall brightness of the far flicker (0 = off). */
  farLevel: 1,
  /** How bright a close shell's bloom is. */
  shellLevel: 1,
  /** Shells nearer than this (m) also throw up a fountain of earth and leave a smoke column. */
  geyser: 120,
}

interface Glow { on: boolean; x: number; y: number; z: number; w: number; h: number; r: number; g: number; b: number; peak: number; t: number; rise: number; tau: number; life: number; flick: number }

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.14)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export class Barrage {
  readonly mesh: THREE.InstancedMesh
  private glows: Glow[] = []
  private col: THREE.InstancedBufferAttribute
  private m = new THREE.Matrix4()
  private inBurst = false
  private phase = 8
  private next = 0
  /** Earth and smoke thrown up by the nearer shells (its own small pool, lit like the gun smoke). */
  private dirt: Puffs
  private up = new THREE.Vector3(0, 1, 0)
  private p = new THREE.Vector3()
  /** Called for some far flashes, with the bearing (radians) and distance, so a faint rumble can follow. */
  onFar: ((a: number, d: number) => void) | null = null

  constructor(private scene: THREE.Scene) {
    const n = BARRAGE.pool
    const g = new THREE.PlaneGeometry(1, 1)
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    g.setAttribute('aCol', this.col)
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { map: { value: glowTexture() } },
      vertexShader: /* glsl */ `
        attribute vec4 aCol;
        varying vec2 vUv;
        varying vec4 vCol;
        void main() {
          vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          mv.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
          vUv = uv;
          vCol = aCol;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        varying vec2 vUv;
        varying vec4 vCol;
        void main() {
          float a = texture2D(map, vUv).a * vCol.a;
          if (a < 0.002) discard;
          gl_FragColor = vec4(vCol.rgb * a, 1.0);
        }`,
    })
    mat.blending = THREE.CustomBlending
    mat.blendSrc = THREE.OneFactor
    mat.blendDst = THREE.OneFactor
    this.mesh = new THREE.InstancedMesh(g, mat, n)
    this.mesh.name = 'barrage'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.count = 0
    for (let i = 0; i < n; i++) this.glows.push({ on: false, x: 0, y: 0, z: 0, w: 1, h: 1, r: 1, g: 1, b: 1, peak: 0, t: 0, rise: 0, tau: 1, life: 0, flick: 0 })
    scene.add(this.mesh)
    this.dirt = new Puffs(scene, 90)
  }

  private add(x: number, y: number, z: number, w: number, h: number, rgb: [number, number, number], peak: number, rise: number, tau: number, life: number, flick = 0.25, delay = 0): void {
    const calm = flashK('shell') // Step 92: Reduce flashing: dimmer, slower to light, no flicker
    if (calm < 1) { peak *= calm; rise = Math.max(rise, FLASH.shellRise); flick = 0 }
    let gl = this.glows.find((q) => !q.on)
    if (!gl) gl = this.glows.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b)) // steal the most faded
    Object.assign(gl, { on: true, x, y, z, w, h, r: rgb[0], g: rgb[1], b: rgb[2], peak, t: -delay, rise, tau, life, flick })
  }

  /** A shell bursting at `at` (on the ground), `k` 0..1 how big / close it feels. */
  shell(at: THREE.Vector3, k: number): void {
    const L = BARRAGE.shellLevel
    if (L <= 0) return
    const s = 0.7 + k * 0.6
    this.add(at.x, at.y + 1.5, at.z, 7 * s, 5 * s, [1, 0.9, 0.7], 3.2 * L, 0.01, 0.06, 0.35, 0) // the white-hot core
    this.add(at.x, at.y + 5, at.z, 70 * s, 34 * s, [1, 0.55, 0.22], 0.9 * L, 0.02, 0.22, 1.2, 0.35) // the bloom in the fog
    this.add(at.x, at.y + 38, at.z, 120 * s, 60 * s, [0.9, 0.5, 0.25], 0.22 * L, 0.04, 0.35, 1.4, 0.2) // the cloud lit from below
    this.add(at.x, at.y + 2, at.z, 22 * s, 9 * s, [0.8, 0.22, 0.06], 0.35 * L, 0.15, 1.4, 4.5, 0.4) // burning, dying away
  }

  /** The earth a shell throws up: a dark fountain that falls back, then a smoke column drifting off. */
  geyser(at: THREE.Vector3, k: number): void {
    const s = 0.8 + k * 0.5
    this.p.copy(at).setY(at.y + 0.5)
    this.dirt.burst(this.p, this.up, { count: 10, speed: 16 * s, spread: 0.32, size: [1.2 * s, 4.5 * s], life: 2.6, alpha: 0.85, color: 0x120e0a, drag: 0.6, grav: -11 })
    this.dirt.burst(this.p, this.up, { count: 6, speed: 7 * s, spread: 0.9, size: [1.5, 5 * s], life: 2, alpha: 0.7, color: 0x1a140e, drag: 1.2, grav: -6 })
    this.p.y += 2
    this.dirt.burst(this.p, this.up, { count: 7, speed: 2.5, spread: 0.6, size: [3 * s, 11 * s], life: 11, alpha: 0.4, color: 0x1c1a18, drag: 0.4, grav: 0.35 })
  }

  /** A grenade going off (Step 40): the shell's look, much smaller: a flash, a lit puff of fog, a spray of mud, smoke. */
  grenade(at: THREE.Vector3): void {
    this.add(at.x, at.y + 0.6, at.z, 2.6, 2.2, [1, 0.9, 0.7], 3, 0.005, 0.05, 0.25, 0)
    this.add(at.x, at.y + 1.5, at.z, 14, 9, [1, 0.55, 0.22], 0.8, 0.01, 0.15, 0.8, 0.3)
    this.p.copy(at).setY(at.y + 0.2)
    this.dirt.burst(this.p, this.up, { count: 8, speed: 7, spread: 0.5, size: [0.4, 1.6], life: 1.6, alpha: 0.85, color: 0x18120c, drag: 0.8, grav: -10 })
    this.dirt.burst(this.p, this.up, { count: 6, speed: 1.5, spread: 0.9, size: [1, 4], life: 6, alpha: 0.35, color: 0x2a2724, drag: 0.6, grav: 0.3 })
  }

  update(dt: number, cam: THREE.Camera): void {
    this.dirt.update(dt, this.scene.fog as THREE.FogExp2 | null)
    // the far front: drumfire bursts and quiet spells
    if (BARRAGE.farLevel > 0) {
      this.phase -= dt
      if (this.phase <= 0) {
        this.inBurst = !this.inBurst
        const [a, b] = this.inBurst ? BARRAGE.burst : BARRAGE.quiet
        this.phase = a + Math.random() * (b - a)
      }
      this.next -= dt * (this.inBurst ? 1 : 0.12)
      if (this.next <= 0) {
        this.next = BARRAGE.gap[0] + Math.random() * (BARRAGE.gap[1] - BARRAGE.gap[0])
        const a = BARRAGE.arc[0] + Math.random() * (BARRAGE.arc[1] - BARRAGE.arc[0])
        const d = BARRAGE.far[0] + Math.random() * (BARRAGE.far[1] - BARRAGE.far[0])
        const p = cam.position
        const x = p.x + Math.cos(a) * d, z = p.z - Math.sin(a) * d
        const big = Math.random()
        const L = BARRAGE.farLevel * (0.25 + big * 0.45)
        const warm: [number, number, number] = Math.random() < 0.3 ? [1, 0.75, 0.5] : [1, 0.5, 0.2]
        this.add(x, 6 + big * 6, z, 110 + big * 120, 30 + big * 30, warm, L, 0.02, 0.12 + big * 0.25, 0.9, 0.5)
        if (big > 0.6) this.add(x, 40, z, 160, 70, [0.8, 0.45, 0.25], L * 0.3, 0.05, 0.3, 1.2, 0.3)
        if (big > 0.75) this.onFar?.(a, d)
      }
    }

    // draw the live glows
    let top = -1
    const c = this.col.array as Float32Array
    for (let i = 0; i < this.glows.length; i++) {
      const g = this.glows[i]
      if (!g.on) continue
      g.t += dt
      if (g.t >= g.life) { g.on = false; c[i * 4 + 3] = 0; continue }
      let v = 0
      if (g.t > 0) {
        v = g.t < g.rise ? g.t / g.rise : Math.exp(-(g.t - g.rise) / g.tau)
        v *= g.peak * (1 - g.flick + g.flick * Math.random())
        v *= 1 - THREE.MathUtils.smoothstep(g.t, g.life * 0.8, g.life)
      }
      this.m.makeScale(g.w, g.h, 1).setPosition(g.x, g.y, g.z)
      this.mesh.setMatrixAt(i, this.m)
      c[i * 4] = g.r; c[i * 4 + 1] = g.g; c[i * 4 + 2] = g.b; c[i * 4 + 3] = v
      top = i
    }
    this.mesh.count = top + 1
    this.mesh.instanceMatrix.needsUpdate = true
    this.col.needsUpdate = true
  }

  /** How bright the night is lit right now by close shells (0..1+), e.g. to lift the fog colour. */
  get level(): number {
    let s = 0
    for (const g of this.glows) if (g.on && g.t > 0 && g.h > 30 && g.y < 20) s += g.peak * Math.exp(-g.t / g.tau)
    return s
  }
}
