import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { JELLO, advanceBuzz, knock, makeBuzz, visible } from '../jello.ts'
import { SHUTTER } from '../rollingShutter.ts'
import type { BodycamAPI } from '../registry.ts'

/** Ripples the finished picture for a moment after a shot or a blow. Copies and
 * redraws the canvas only while there is something to see. */
export function registerBodycamModule({ renderer, settings, reducedMotion, state, register }: BodycamAPI): void {
  if (reducedMotion || settings.quality === 'low') return

  const buzz = makeBuzz()
  const size = new THREE.Vector2()
  const frame = { value: null as THREE.FramebufferTexture | null }
  const across = { value: new THREE.Vector2() }, along = { value: new THREE.Vector2() }
  const turns = { value: new THREE.Vector2() }, aspect = { value: 1 }
  const material = new THREE.ShaderMaterial({
    name: 'Jello',
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: { frame, across, along, turns, aspect },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    // Display values in and out, like the chest lens before it.
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D frame;
      uniform vec2 across, along, turns;
      uniform float aspect;
      float thrown(vec2 swing, float a) {
        return swing.x * (cos(a) - 1.0) + swing.y * sin(a);
      }
      void main() {
        vec2 a = turns * (0.5 - vUv.y);
        vec2 p = vec2(thrown(across, a.x) / aspect, thrown(along, a.y));
        gl_FragColor = texture2D(frame, vUv - p);
      }
    `,
  })
  const quad = new FullScreenQuad(material)
  // Added after the swing has moved on, so the first picture shows a knock at
  // full strength however long the frame took.
  let waiting: { amount: number; phase: number }[] = []
  let warm = false, blows = 0

  // Golden angle: no two in a row ripple alike.
  const hit = (amount: number, count: number) => waiting.push({ amount, phase: 2.39996 * count })
  const struck = () => hit(JELLO.blow, ++blows)
  const grounded = () => hit(JELLO.ground, ++blows)

  function draw() {
    const { x: w, y: h } = renderer.getDrawingBufferSize(size)
    if (w < 1 || h < 1) return
    let texture = frame.value
    if (!texture || texture.image.width !== w || texture.image.height !== h) {
      texture?.dispose()
      texture = new THREE.FramebufferTexture(w, h)
      texture.minFilter = texture.magFilter = THREE.LinearFilter
      frame.value = texture
    }
    across.value.set(buzz.across.now, buzz.across.next)
    along.value.set(buzz.along.now, buzz.along.next)
    turns.value.set(JELLO.across, JELLO.along).multiplyScalar(2 * Math.PI * SHUTTER.readout)
    aspect.value = w / h
    const target = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
    const { autoClear } = renderer
    try {
      if (target) renderer.setRenderTarget(null)
      renderer.copyFramebufferToTexture(texture)
      renderer.autoClear = false
      quad.render(renderer)
    } finally {
      renderer.autoClear = autoClear
      if (target) renderer.setRenderTarget(target, face, mip)
    }
  }

  register({
    order: -99, // on the chest lens's picture, before the recording compresses it
    onInit() {
      window.addEventListener('bodycam:struck', struck)
      window.addEventListener('bodycam:grounded', grounded)
    },
    onShot: ({ weapon }) => { hit(JELLO.shot, weapon.shots) },
    onUpdate(dt) {
      if (dt <= 0) return
      advanceBuzz(buzz, dt)
      for (const { amount, phase } of waiting) knock(buzz, amount, phase)
      waiting = []
    },
    onAfterRender() {
      // Once at the start, so the first shot does not wait for a shader.
      if (warm && (state.dark || !visible(buzz))) return
      warm = true
      draw()
    },
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      window.removeEventListener('bodycam:grounded', grounded)
      frame.value?.dispose()
      frame.value = null
      material.dispose()
      quad.dispose()
    },
  })
}
