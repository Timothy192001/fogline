import * as THREE from 'three'
import { generator, type Vec } from '../asylum.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { goreAmount } from '../spatter.ts'
import { WET, backspray, handSmear, remains, type Mark } from '../wetLens.ts'
import { firstHit, type Capsule } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

const vertexShader = /* glsl */ `
  attribute vec4 mark; // x, y, size, seed
  attribute vec4 fate; // age, run, drag, 1 for a smear
  uniform float aspect;
  varying vec2 q; // in sizes, from the middle of the mark
  varying float fallen, vSeed, vAge, vSmear, vSize;
  void main() {
    float size = mark.z;
    vSize = size;
    vSeed = mark.w;
    vAge = fate.x;
    vSmear = fate.w;
    // It lets go slowly, then creeps to a stop.
    float t = clamp((fate.x - 0.25) / 5.0, 0.0, 1.0);
    fallen = size > 0.0 ? fate.y / size * (1.0 - pow(1.0 - t, 3.0)) : 0.0;
    q = position.xy * vec2(1.6);
    if (vSmear > 0.5) q = position.xy * vec2(1.0, 0.5);
    else if (position.y < 0.0) q.y -= fallen;
    float c = cos(fate.z), s = sin(fate.z);
    vec2 p = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
    gl_Position = vec4(mark.x + p.x / aspect, mark.y + p.y, 0.0, 1.0);
  }
`

// It is centimetres inside the closest focus, so nothing about it is sharp.
// It only filters what the lens already saw: in the dark it is black.
const fragmentShader = /* glsl */ `
  uniform sampler2D frame;
  uniform vec2 size;
  varying vec2 q;
  varying float fallen, vSeed, vAge, vSmear, vSize;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vSeed) * 4375.85); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  float drop() {
    float a = atan(q.y, q.x);
    float r = length(q) * (1.0 + 0.12 * sin(2.0 * a + vSeed) + 0.08 * sin(3.0 * a + 2.0 * vSeed));
    float left = 1.0 - 0.45 * smoothstep(0.0, 3.0, fallen);
    float body = left * (1.0 - smoothstep(0.3, 1.35, r));
    if (fallen < 0.05) return body;
    // The run narrows out of the drop, wanders, and gathers a little at its foot.
    float down = clamp(-q.y / fallen, 0.0, 1.0);
    float x = q.x + 0.22 * (sin(q.y * 0.9 + vSeed) - sin(vSeed)) * down;
    float width = mix(0.75, 0.3, smoothstep(0.0, 1.3, -q.y)) + 0.12 * smoothstep(0.75, 1.0, down);
    float ends = smoothstep(0.5, -0.4, q.y) * smoothstep(-fallen - 0.45, -fallen + 0.35, q.y);
    float run = (0.42 + 0.3 * smoothstep(0.6, 1.0, down)) * ends * (1.0 - smoothstep(0.1, 1.0, abs(x) / width));
    return max(body, run) + 0.3 * min(body, run);
  }

  float smear() {
    // Four fingers, thick where they land, each lifting off when it likes.
    float along = q.x * 0.5 + 0.5, bend = q.y + 0.13 * q.x * q.x - 0.05;
    float sum = 0.0;
    for (int i = 0; i < 4; i++) {
      float k = float(i), luck = hash(vec2(k, 3.0)), start = 0.16 * hash(vec2(k, 7.0));
      float centre = (k - 1.5) * 0.17 * (1.0 - 0.3 * along) + 0.05 * (luck - 0.5);
      float width = mix(0.12, 0.05, along) * (0.75 + 0.5 * luck);
      float d = abs(bend - centre) / width;
      float end = 0.55 + 0.4 * luck;
      float t = smoothstep(start, start + 0.16, along) * (1.0 - smoothstep(end - 0.4, end, along));
      sum += t * (0.3 + 0.7 * luck) * (1.0 - smoothstep(0.1, 1.25, d));
    }
    // Skipping over the glass, and drawn out along the drag.
    float skip = noise(vec2(q.x * 2.4, bend * 13.0)) * 0.6 + noise(vec2(q.x * 7.0, bend * 9.0)) * 0.4;
    return 0.95 * sum * smoothstep(0.12, 0.7, skip + 0.35 * (1.0 - along));
  }

  void main() {
    float left = vAge < ${WET.thins.toFixed(1)} ? 1.0
      : 1.0 - smoothstep(${WET.thins.toFixed(1)}, ${WET.gone.toFixed(1)}, vAge);
    float depth = (vSmear > 0.5 ? smear() : drop()) * left;
    if (depth < 0.01) discard;
    // A bead of liquid turns what is behind it over, and blurs it.
    vec2 bent = vSmear > 0.5 ? vec2(0.0) : -q * vSize * 0.5 * depth;
    vec2 unit = vec2(size.y / size.x, 1.0) * 0.5;
    vec2 uv = gl_FragCoord.xy / size + bent * unit;
    float blur = vSmear > 0.5 ? 0.014 : 0.012 + 0.3 * vSize;
    vec3 behind = texture2D(frame, uv).rgb;
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.0472 + vSeed;
      behind += texture2D(frame, uv + vec2(cos(a), sin(a)) * blur * unit).rgb;
    }
    // Its own thickness decides the colour: thin blood is red, deep blood is nearly black.
    vec3 through = mix(vec3(0.74, 0.30, 0.23), vec3(0.17, 0.016, 0.012), smoothstep(0.05, 0.75, depth));
    gl_FragColor = vec4(behind / 7.0 * through, smoothstep(0.0, 0.45, depth) * 0.96);
  }
`

/** Draws straight over the finished frame. Costs nothing on clean glass. */
class WetGlass {
  private readonly slots: { mark: Mark; born: number }[] = []
  private readonly size = new THREE.Vector2()
  private readonly source = { value: null as THREE.FramebufferTexture | null }
  private readonly aspect = { value: 1 }
  private readonly geometry = new THREE.InstancedBufferGeometry()
  private readonly mark = new THREE.InstancedBufferAttribute(new Float32Array(WET.most * 4), 4)
  private readonly fate = new THREE.InstancedBufferAttribute(new Float32Array(WET.most * 4), 4)
  private readonly material = new THREE.ShaderMaterial({
    name: 'WetLens', vertexShader, fragmentShader,
    uniforms: { frame: this.source, size: { value: this.size }, aspect: this.aspect },
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  })
  private readonly scene = new THREE.Scene()
  private readonly eye = new THREE.Camera()
  private warm = false

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2)
    this.geometry.setIndex(quad.index)
    this.geometry.setAttribute('position', quad.attributes.position)
    for (const attribute of [this.mark, this.fate]) attribute.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('mark', this.mark)
    this.geometry.setAttribute('fate', this.fate)
    const mesh = new THREE.Mesh(this.geometry, this.material)
    mesh.frustumCulled = false
    this.scene.add(mesh)
  }

  add(marks: Mark[], now: number) {
    for (const mark of marks) this.slots.push({ mark, born: now })
    this.slots.splice(0, Math.max(0, this.slots.length - WET.most))
  }

  wipe() { this.slots.length = 0 }

  draw(renderer: THREE.WebGLRenderer, now: number) {
    while (this.slots.length && !remains(now - this.slots[0].born)) this.slots.shift()
    const { slots, source } = this
    // Once with an empty quad, so the first wound does not wait for a shader.
    if (!slots.length && this.warm) return
    this.warm = true
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size)
    if (w < 1 || h < 1) return
    let texture = source.value
    if (!texture || texture.image.width !== w || texture.image.height !== h) {
      texture?.dispose()
      texture = source.value = new THREE.FramebufferTexture(w, h)
      texture.minFilter = texture.magFilter = THREE.LinearFilter
    }
    this.aspect.value = w / h
    slots.forEach(({ mark: { x, y, size, run, drag }, born }, i) => {
      // Unlike neighbours, and the same from one frame to the next.
      this.mark.setXYZW(i, x, y, size, 1 + 5 * Math.abs(x + 3 * y))
      this.fate.setXYZW(i, now - born, run, drag ?? 0, drag === null ? 0 : 1)
    })
    if (!slots.length) this.mark.setXYZW(0, 0, 0, 0, 0)
    this.mark.needsUpdate = this.fate.needsUpdate = true
    this.geometry.instanceCount = Math.max(1, slots.length)

    const target = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
    const autoClear = renderer.autoClear
    try {
      if (target) renderer.setRenderTarget(null)
      renderer.copyFramebufferToTexture(texture)
      renderer.autoClear = false
      renderer.render(this.scene, this.eye)
    } finally {
      renderer.autoClear = autoClear
      if (target) renderer.setRenderTarget(target, face, mip)
    }
  }

  dispose() {
    this.source.value?.dispose()
    this.source.value = null
    this.geometry.dispose()
    this.material.dispose()
  }
}

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()

function capsules({ root }: BodycamState['zombies'][number]): Capsule[] {
  root.updateWorldMatrix(true, true)
  return BODY.flatMap(([from, to, radius, part]) => {
    const a = root.getObjectByName(from), b = root.getObjectByName(to)
    if (!a || !b) return []
    a.getWorldPosition(v)
    b.getWorldPosition(w)
    if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
    return [{ a: v.toArray(), b: w.toArray(), radius, part }]
  })
}

/** Blood on the glass, from rounds that go in at arm's length and from the
 * hands of whatever gets that close. The Gore setting covers it. */
export function registerBodycamModule({ renderer, camera, settings, state, reducedMotion, register }: BodycamAPI): void {
  const gore = goreAmount(settings.gore)
  if (!gore) return
  const random = generator(6607)
  let glass: WetGlass | undefined

  const put = (marks: Mark[]) =>
    glass?.add(reducedMotion ? marks.map(mark => ({ ...mark, run: 0 })) : marks, state.time)

  function clawed(event: Event) {
    const { across } = (event as CustomEvent<{ across: number }>).detail
    if (!state.player.down) put(handSmear(across, camera.aspect, gore, random))
  }

  register({
    // Shots: before the zombies answer, while the target still stands.
    // Drawing: after the chest lens bends the picture, before it is recorded.
    order: 6,
    onInit() {
      glass = new WetGlass()
      window.addEventListener('bodycam:struck', clawed)
    },
    onShot() {
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray() as unknown as Vec
      const way = camera.getWorldDirection(v).toArray() as unknown as Vec
      let best: ReturnType<typeof firstHit> = null
      for (const zombie of state.zombies) {
        // Its feet can be an arm's length further off than its face.
        const { x, z } = zombie.root.position
        if (!zombie.alive || Math.hypot(x - from[0], z - from[2]) > WET.reach + 1) continue
        const hit = firstHit(from, way, capsules(zombie))
        if (hit && (!best || hit.distance < best.distance)) best = hit
      }
      if (best) put(backspray(best.part, best.distance, camera.aspect, gore, random))
    },
    onUpdate() {
      // Wiped by whoever dragged the wearer clear, while nothing can be seen.
      if (state.dark && state.player.down) glass?.wipe()
    },
    onAfterRender() { glass?.draw(renderer, state.time) },
    dispose() {
      window.removeEventListener('bodycam:struck', clawed)
      glass?.dispose()
      glass = undefined
    },
  })
}
