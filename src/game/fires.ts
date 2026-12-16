// Burning shell holes and wreckage out in no-man's-land: the night's violent warm light (style guide 0.3.2).
// Flames, embers and smoke are instanced camera-facing quads moved on the CPU (about 200 quads, 2 draw
// calls). The big fires each have one real flickering light that throws orange onto the mud and turns the
// zombies walking past into silhouettes. Two more lights follow the trench lanterns nearest the camera.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { ConcreteTier } from '../engine/perf.ts'
import { outsideHeight } from './map.ts'
import { RUIN } from './rules/ruin.ts'

interface Fire { p: THREE.Vector3; size: number; lit: boolean; light?: THREE.PointLight; phase: number }
interface Puff { fire: number; t: number; life: number; x: number; z: number; spin: number; smoke: boolean }

export function flameTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 64; c.height = 128
  const x = c.getContext('2d')!
  // teardrop: soft round bottom, narrowing tongue on top
  const g = x.createRadialGradient(32, 88, 2, 32, 80, 40)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.beginPath()
  x.moveTo(32, 2)
  x.bezierCurveTo(46, 40, 64, 70, 58, 100)
  x.bezierCurveTo(52, 126, 12, 126, 6, 100)
  x.bezierCurveTo(0, 70, 18, 40, 32, 2)
  x.fill()
  const t = new THREE.CanvasTexture(c)
  return t
}

export function smokeTexture(): THREE.Texture { // exported: Holdfast town fires (Realism stage 15, B2)
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  let s = 5
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let i = 0; i < 14; i++) {
    const px = 32 + (r() - 0.5) * 24, py = 32 + (r() - 0.5) * 24, rad = 10 + r() * 14
    const g = x.createRadialGradient(px, py, 0, px, py, rad)
    g.addColorStop(0, 'rgba(255,255,255,0.3)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, 64, 64)
  }
  return new THREE.CanvasTexture(c)
}

/** Shared clock for the flame shader (graphics pass): advanced by Fires.update, read by every flame quad
 *  (fires, the flamethrower, the petrol trap). */
export const FIRE_TIME = { value: 0 }

/** Camera-facing quads; per-instance colour (rgb) and alpha. Fog applies (fires deep out fade into it). */
function quadMaterial(map: THREE.Texture, additive: boolean, crisp: boolean | 'book' = false): THREE.ShaderMaterial {
  const book = crisp === 'book'
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { map: { value: map }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, uTime: FIRE_TIME },
    vertexShader: /* glsl */ `
      attribute vec4 aCol; // rgb, alpha
      attribute float aSpin;
      varying vec2 vUv;
      varying vec4 vCol;
      varying float vDist;
      varying float vSeed;
      void main() {
        vSeed = aSpin * 7.13 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.61;
        vec3 centre = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float w = length(instanceMatrix[0].xyz), h = length(instanceMatrix[1].xyz);
        vec4 mv = modelViewMatrix * vec4(centre, 1.0);
        vec2 p = position.xy;
        p = vec2(p.x * cos(aSpin) - p.y * sin(aSpin), p.x * sin(aSpin) + p.y * cos(aSpin));
        mv.xy += vec2(p.x * w, p.y * h);
        vDist = -mv.z;
        vUv = uv;
        vCol = aCol;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec3 fogColor;
      uniform float fogDensity, uTime;
      varying vec2 vUv;
      varying vec4 vCol;
      varying float vDist;
      varying float vSeed;
      float fh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float fn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(fh(i), fh(i + vec2(1, 0)), u.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), u.x), u.y); }
      void main() {
        ${additive ? `
        // graphics pass: turbulent fire inside the sprite - rising noise bends the teardrop into licking tongues,
        // a white-hot core fading to orange and a dark red edge
        ${book ? `
        // Holdfast step 2: a flame flipbook (tools/forge/fire/flipbook.py: a simulated flame, ${'8x4'} frames of heat).
        // Each card plays it from its own start, mirrored or not, the frames blended so it runs smooth at any rate
        float fr = uTime * 22.0 + vSeed * 13.7, k = fract(fr);
        float i0 = mod(floor(fr), 32.0), i1 = mod(i0 + 1.0, 32.0);
        vec2 cuv = vec2(fract(vSeed * 3.1) > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y);
        cuv = clamp(cuv, vec2(0.01), vec2(0.99));
        vec2 c0 = vec2(mod(i0, 8.0), floor(i0 / 8.0)), c1 = vec2(mod(i1, 8.0), floor(i1 / 8.0));
        float heat = mix(texture2D(map, vec2((c0.x + cuv.x) / 8.0, 1.0 - (c0.y + 1.0 - cuv.y) / 4.0)).r,
                         texture2D(map, vec2((c1.x + cuv.x) / 8.0, 1.0 - (c1.y + 1.0 - cuv.y) / 4.0)).r, k);
        heat *= vCol.r; // vCol.r: how hot this card burns (fading in and out)
        // blackbody: dark red at the cool edge, orange, yellow, a white-hot core
        vec3 ramp = mix(vec3(0.35, 0.03, 0.005), vec3(1.0, 0.3, 0.03), smoothstep(0.08, 0.4, heat));
        ramp = mix(ramp, vec3(1.0, 0.66, 0.18), smoothstep(0.4, 0.7, heat));
        ramp = mix(ramp, vec3(1.0, 0.93, 0.7), smoothstep(0.72, 0.95, heat));
        float a = smoothstep(0.06, 0.24, heat) * vCol.a;` : crisp ? `
        // Holdfast night look: finer, faster turbulence and hard edges, so a fire reads as torn, licking tongues
        // with dark gaps between them, not a soft glow
        vec2 q = vec2(vUv.x * 6.0 + vSeed, vUv.y * 4.2 - uTime * 4.6 - vSeed);
        float n = fn(q) * 0.42 + fn(q * 2.3 + 5.0) * 0.29 + fn(q * 5.1 - 3.0) * 0.18 + fn(q * 11.3 + 1.7) * 0.11;
        vec2 uv = vUv + vec2((n - 0.5) * 0.75 * vUv.y, (n - 0.5) * 0.2);
        float shape = texture2D(map, uv).a;
        float heat = shape * 1.55 - (1.0 - n) * (0.28 + vUv.y * 1.2);
        vec3 ramp = mix(vec3(0.42, 0.04, 0.01), vec3(1.0, 0.36, 0.05), smoothstep(0.06, 0.38, heat));
        ramp = mix(ramp, vec3(1.0, 0.82, 0.5), smoothstep(0.6, 1.0, heat));
        float a = smoothstep(0.07, 0.15, heat) * vCol.a;` : `
        vec2 q = vec2(vUv.x * 4.0 + vSeed, vUv.y * 3.0 - uTime * 3.2 - vSeed);
        float n = fn(q) * 0.5 + fn(q * 2.1 + 5.0) * 0.3 + fn(q * 4.7 - 3.0) * 0.2;
        vec2 uv = vUv + vec2((n - 0.5) * 0.55 * vUv.y, (n - 0.5) * 0.16);
        float shape = texture2D(map, uv).a;
        // tear the top into tongues: the higher up, the more the noise eats it
        float heat = shape * 1.35 - (1.0 - n) * (0.15 + vUv.y * 0.95);
        vec3 ramp = mix(vec3(0.5, 0.07, 0.02), vec3(1.0, 0.42, 0.07), smoothstep(0.05, 0.4, heat));
        ramp = mix(ramp, vec3(1.0, 0.9, 0.62), smoothstep(0.55, 0.95, heat));
        float a = smoothstep(0.0, 0.18, heat) * vCol.a;`}` : `
        float a = texture2D(map, vUv).a * vCol.a;`}
        if (a < 0.004) discard;
        float f = 1.0 - exp(-fogDensity * fogDensity * vDist * vDist);
        ${book ? 'gl_FragColor = vec4(ramp * 1.6 * (1.0 - f * 0.85), a);' : additive ? 'gl_FragColor = vec4(vCol.rgb * ramp * 1.7 * (1.0 - f * 0.85), a);' : 'gl_FragColor = vec4(mix(vCol.rgb, fogColor, f), a);'}
      }`,
  })
}

export class Quads {
  readonly mesh: THREE.InstancedMesh
  readonly col: THREE.InstancedBufferAttribute
  readonly spin: THREE.InstancedBufferAttribute
  readonly mat: THREE.ShaderMaterial
  /** `crisp`: Holdfast's sharper, torn flames (the WW1 fires keep the soft ones); 'book': a flame flipbook atlas as `map`. */
  constructor(n: number, map: THREE.Texture, additive: boolean, crisp: boolean | 'book' = false) {
    this.mat = quadMaterial(map, additive, crisp)
    const g = new THREE.PlaneGeometry(1, 1)
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    this.spin = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
    g.setAttribute('aCol', this.col)
    g.setAttribute('aSpin', this.spin)
    this.mesh = new THREE.InstancedMesh(g, this.mat, n)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = additive ? 3 : 2
  }
}

const FLAMES_PER = 16
const SMOKE_PER = 7

export class Fires {
  private fires: Fire[] = []
  private puffs: Puff[] = []
  private flames: Quads
  private smoke: Quads
  private lampLights: THREE.PointLight[] = []
  private time = 0
  private m4 = new THREE.Matrix4()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private litOn = true

  constructor(private scene: THREE.Scene, private lanterns: THREE.Vector3[]) {
    // big fires (with light) roughly in front of the middle and both flanks; small ones only glow
    const spots: [number, number, number, boolean][] = [
      [-34, -24, 1.3, true], [6, -31, 1.5, true], [38, -21, 1.2, true],
      [-14, -46, 0.9, false], [22, -55, 1.0, false], [RUIN.slots.fire[0], RUIN.slots.fire[1], 0.85, false], [52, -44, 0.8, false],
    ]
    spots.forEach(([x, z, size, lit], i) => {
      const p = new THREE.Vector3(x, outsideHeight(x, z) - 0.15, z)
      const f: Fire = { p, size, lit, phase: i * 1.7 }
      if (lit) {
        f.light = new THREE.PointLight(0xff8a3a, 0, 24 * size, 2)
        f.light.position.set(x, p.y + 1.4 * size, z)
        scene.add(f.light)
      }
      this.fires.push(f)
    })
    this.flames = new Quads(this.fires.length * FLAMES_PER, flameTexture(), true)
    this.smoke = new Quads(this.fires.length * SMOKE_PER, smokeTexture(), false)
    let s = 11
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    this.fires.forEach((f, fi) => {
      for (let k = 0; k < FLAMES_PER; k++) this.puffs.push({ fire: fi, t: r(), life: 0.7 + r() * 0.5, x: (r() - 0.5) * 2.2 * f.size, z: (r() - 0.5) * 1.6 * f.size, spin: (r() - 0.5) * 0.5, smoke: false })
      for (let k = 0; k < SMOKE_PER; k++) this.puffs.push({ fire: fi, t: r(), life: 5 + r() * 3, x: (r() - 0.5) * 1.2 * f.size, z: (r() - 0.5) * 1.0 * f.size, spin: r() * 6, smoke: true })
    })
    scene.add(this.smoke.mesh, this.flames.mesh)
    // charred timbers in each fire
    // (one mesh per fire, its four logs merged: one draw each instead of four)
    const logs: THREE.BufferGeometry[] = []
    this.fires.forEach((f) => {
      const four: THREE.BufferGeometry[] = []
      for (let k = 0; k < 4; k++) {
        const g = new THREE.CylinderGeometry(0.08, 0.1, 1.4 * f.size, 6)
        g.rotateZ(Math.PI / 2 - 0.25)
        g.rotateY(k * 1.3 + f.phase)
        g.translate(f.p.x, f.p.y + 0.18, f.p.z)
        four.push(g)
      }
      const one = mergeGeometries(four, false)
      if (one) { logs.push(one); for (const g of four) g.dispose() } else logs.push(...four)
    })
    const charred = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.9, emissive: 0x401204, emissiveIntensity: 0.6 })
    for (const g of logs) scene.add(Object.assign(new THREE.Mesh(g, charred), { name: 'fire-logs' }))
    // lantern lights: two, moved to the lanterns nearest the camera
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffa050, 0, 9, 1.8)
      this.lampLights.push(l)
      scene.add(l)
    }
  }

  /** An electric lamp that has come on (Step 28): one more light the nearest-lantern lights can go to. */
  addLamp(p: THREE.Vector3): void { this.lanterns.push(p) }

  /** Where the fires are (read-only; soundscape.ts gives the big ones a crackle). */
  get spots(): readonly { p: THREE.Vector3; size: number; lit: boolean }[] { return this.fires }

  /** Low quality: big-fire lights off (glows stay). Changing it rebuilds shaders once. */
  setTier(t: ConcreteTier): void {
    const on = t !== 'low'
    if (on === this.litOn) return
    this.litOn = on
    for (const f of this.fires) if (f.light) f.light.visible = on
  }

  update(dt: number, cam: THREE.Camera): void {
    this.time += dt
    FIRE_TIME.value = this.time
    const fog = this.scene.fog as THREE.FogExp2
    for (const q of [this.flames, this.smoke]) {
      q.mat.uniforms.fogColor.value.copy(fog.color)
      q.mat.uniforms.fogDensity.value = fog.density * 0.7
    }
    // flicker: two fast sines plus a slow breath, different per fire
    for (const f of this.fires) {
      if (!f.light) continue
      const t = this.time + f.phase
      const fl = 0.78 + Math.sin(t * 11.3) * 0.08 + Math.sin(t * 6.7) * 0.09 + Math.sin(t * 1.9) * 0.08
      f.light.intensity = 120 * f.size * f.size * fl
      f.light.position.y = f.p.y + 1.4 * f.size + Math.sin(t * 4.1) * 0.15
    }
    let fi = 0, si = 0
    for (const p of this.puffs) {
      const f = this.fires[p.fire]
      p.t += dt / p.life
      if (p.t >= 1) p.t -= 1
      const t = p.t
      if (!p.smoke) {
        // flame tongue: rises 1.6 m, narrows, goes yellow -> orange -> dark red
        const y = f.p.y + 0.4 * f.size + t * 2.6 * f.size
        const w = (1.3 - t * 0.8) * f.size, h = (1.7 + t * 0.6) * f.size
        this.v.set(f.p.x + p.x * (1 - t * 0.6) + Math.sin(this.time * 3 + p.spin * 9) * 0.08 * t, y, f.p.z + p.z * (1 - t * 0.6))
        this.m4.compose(this.v, this.q, this.s.set(w, h, 1))
        this.flames.mesh.setMatrixAt(fi, this.m4)
        const a = Math.sin(Math.PI * Math.min(1, t * 1.15)) * 1.0
        this.flames.col.setXYZW(fi, 1.0, 0.62 - t * 0.4, 0.22 - t * 0.2, a)
        this.flames.spin.setX(fi, p.spin * t)
        fi++
      } else {
        // smoke: dark, rises 9 m and spreads, leaning with the wind
        const y = f.p.y + 1.2 * f.size + t * 9
        const w = (1.2 + t * 4.5) * f.size
        this.v.set(f.p.x + p.x + t * t * 3.5, y, f.p.z + p.z)
        this.m4.compose(this.v, this.q, this.s.set(w, w, 1))
        this.smoke.mesh.setMatrixAt(si, this.m4)
        const glow = Math.max(0, 1 - t * 3) // lit orange from below near the flames
        this.smoke.col.setXYZW(si, 0.09 + glow * 0.35, 0.075 + glow * 0.14, 0.065 + glow * 0.03, Math.sin(Math.PI * t) * 0.5)
        this.smoke.spin.setX(si, p.spin + t * 0.6)
        si++
      }
    }
    for (const q of [this.flames, this.smoke]) {
      q.mesh.instanceMatrix.needsUpdate = true
      q.col.needsUpdate = true
      q.spin.needsUpdate = true
    }
    // the two lanterns nearest the camera get real light, faded by distance so swapping doesn't pop
    const cp = cam.position
    let a = -1, b = -1, da = 1e9, db = 1e9
    this.lanterns.forEach((l, i) => {
      const d = l.distanceToSquared(cp)
      if (d < da) { b = a; db = da; a = i; da = d } else if (d < db) { b = i; db = d }
    })
    const flick = 0.9 + Math.sin(this.time * 13) * 0.05 + Math.sin(this.time * 7.3) * 0.05
    ;[a, b].forEach((li, k) => {
      const L = this.lampLights[k]
      if (li < 0) { L.intensity = 0; return }
      const d = Math.sqrt(k === 0 ? da : db)
      L.position.copy(this.lanterns[li])
      L.intensity = 4.5 * flick * (1 - THREE.MathUtils.smoothstep(d, 5, 11))
    })
  }
}
