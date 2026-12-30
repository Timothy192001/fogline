import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { chance } from '../discharge.ts'
import type { BodycamAPI } from '../registry.ts'
import { SIGNAL, intact, makeSignal } from '../signalLoss.ts'

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

// Draws the lost macroblocks alone, over the finished picture. Display values
// in and out, with no exposure or transfer function.
const fragmentShader = /* glsl */ `
  const int ROWS = ${SIGNAL.rows};
  varying vec2 vUv;
  uniform sampler2D frame;
  uniform vec4 rows[ROWS]; // from, to, shift x, shift y
  uniform float heals[ROWS];
  uniform float age, aspect;
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  void main() {
    vec2 block = floor(vec2(vUv.x * aspect, 1.0 - vUv.y) * float(ROWS));
    int row = clamp(int(block.y), 0, ROWS - 1);
    vec4 slice = rows[row];
    float along = (block.x + 0.5) / (aspect * float(ROWS));
    if (age >= heals[row] || along < slice.x || along > slice.y) discard;
    // Neighbours are not all sent astray by the same amount.
    float own = hash(block + 17.0);
    vec2 shift = slice.zw * (0.65 + 0.7 * own) * (1.0 + ${SIGNAL.creep.toFixed(2)} * age);
    vec3 stale = texture2D(frame, vUv - shift / vec2(aspect, 1.0)).rgb;
    float grey = dot(stale, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(mix(vec3(grey), stale, ${SIGNAL.colour.toFixed(2)}), 1.0);
  }
`

/** Costs one copy of the picture per blow and one small draw while it is
 * broken. Nothing at all the rest of the time. */
export function registerBodycamModule({ renderer, reducedMotion, register }: BodycamAPI): void {
  if (reducedMotion) return
  const signal = makeSignal(chance(0x51c7))
  const size = new THREE.Vector2()
  const frame = { value: null as THREE.FramebufferTexture | null }
  const rows = { value: intact().map(() => new THREE.Vector4()) }
  const heals = { value: intact().map(() => 0) }
  const age = { value: 0 }, aspect = { value: 1 }
  const material = new THREE.ShaderMaterial({
    name: 'SignalLoss', vertexShader, fragmentShader, uniforms: { frame, rows, heals, age, aspect },
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  })
  const quad = new FullScreenQuad(material)
  let keep = false, warm = false

  function knock(kind: 'claw' | 'ground') {
    if (!signal.knock(kind)) return
    signal.rows.forEach((row, i) => {
      rows.value[i].set(row.from, row.to, row.x, row.y)
      heals.value[i] = row.heals
    })
    keep = true
  }
  const claw = () => knock('claw'), ground = () => knock('ground')

  function copy() {
    const { x: w, y: h } = renderer.getDrawingBufferSize(size)
    let texture = frame.value
    if (!texture || texture.image.width !== w || texture.image.height !== h) {
      texture?.dispose()
      texture = new THREE.FramebufferTexture(w, h)
      texture.minFilter = texture.magFilter = THREE.LinearFilter
      frame.value = texture
    }
    aspect.value = w / Math.max(1, h)
    renderer.copyFramebufferToTexture(texture)
  }

  register({
    order: 110, // over the finished recording, under the captions
    onInit() {
      window.addEventListener('bodycam:struck', claw)
      window.addEventListener('bodycam:grounded', ground)
    },
    onUpdate(dt) { if (!keep) signal.advance(dt) },
    onAfterRender() {
      // Compile on the first frame, where every row is whole and nothing shows.
      if (warm && !keep && !signal.broken) return
      const target = renderer.getRenderTarget()
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
      const { autoClear } = renderer
      try {
        renderer.setRenderTarget(null)
        if (keep || !warm) copy()
        keep = false
        warm = true
        age.value = signal.broken ? signal.age : 0
        renderer.autoClear = false
        quad.render(renderer)
      } finally {
        renderer.autoClear = autoClear
        renderer.setRenderTarget(target, face, mip)
      }
    },
    dispose() {
      window.removeEventListener('bodycam:struck', claw)
      window.removeEventListener('bodycam:grounded', ground)
      frame.value?.dispose()
      material.dispose()
      quad.dispose()
    },
  })
}
