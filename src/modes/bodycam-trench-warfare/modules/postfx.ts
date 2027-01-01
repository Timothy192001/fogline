import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BODYCAM_POSTFX, registerBodycamModule as trialPostFX } from '../../bodycam-trial/modules/postfx.ts'
import { DAYLIGHT } from '../daylight.ts'
import type { TrenchAPI } from '../registry.ts'

export function registerTrenchModule(api: TrenchAPI) {
  if (api.infected) return trialPostFX(api, DAYLIGHT)

  // The original trench uses a single composite and no shutter smear.
  const { renderer, scene, camera } = api
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
  const glow = hdr && api.settings.quality !== 'low'
  const target = new THREE.WebGLRenderTarget(1, 1, {
    ...(hdr ? { type: THREE.HalfFloatType } : { colorSpace: THREE.SRGBColorSpace }),
    generateMipmaps: glow,
    minFilter: glow ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
  })
  const size = new THREE.Vector2()
  const frame = { value: 0 }
  const material = new THREE.ShaderMaterial({
    name: 'Trench daylight',
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    defines: glow ? { LIGHT_SPILL: 1 } : {},
    uniforms: {
      picture: { value: target.texture }, size: { value: size }, frame,
      falloff: { value: BODYCAM_POSTFX.vignetteStrength * 0.46 },
      fringe: { value: BODYCAM_POSTFX.aberration * 0.32 },
      power: { value: BODYCAM_POSTFX.aberrationPower },
      grain: { value: BODYCAM_POSTFX.grain * 0.42 },
    },
    vertexShader: /* glsl */ `
      varying vec2 at;
      void main() {
        at = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 at;
      uniform sampler2D picture;
      uniform vec2 size;
      uniform float frame, falloff, fringe, power, grain;
      void main() {
        vec2 p = 2.0 * at - 1.0;
        float radius = length(p) * 0.70710678;
        vec2 ray = p * size;
        vec2 delta = ray / max(1.0, length(ray)) * size.y / size * fringe * pow(radius, power);
        vec3 color = vec3(texture2D(picture, at - delta).r, texture2D(picture, at).g, texture2D(picture, at + delta).b);
        #ifdef LIGHT_SPILL
          // Soft halation on the brightest sky, lanterns and muzzle flash.
          float level = max(1.0, log2(size.y * 0.032));
          vec3 halo = textureLod(picture, at, level).rgb;
          color += 0.065 * clamp(halo - 0.75, 0.0, 2.5);
        #endif
        color *= 1.0 - falloff * smoothstep(0.3, 1.0, radius);
        gl_FragColor = vec4(max(color, 0.0), 1.0);
        // The renderer applies exposure and the AgX shoulder once, here.
        #include <tonemapping_fragment>
        float y = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb = mix(vec3(y), gl_FragColor.rgb, 0.82) + vec3(0.004, 0.0042, 0.0045) * (1.0 - y);
        #include <colorspace_fragment>
        vec2 pixel = gl_FragCoord.xy + frame * vec2(1.73, 5.37);
        float noise = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
        gl_FragColor.rgb += (noise - 0.5) * grain * (1.0 - 0.6 * y);
      }`,
  })
  const quad = new FullScreenQuad(material)
  api.register({
    onRender() {
      renderer.getDrawingBufferSize(size)
      if (size.x < 1 || size.y < 1) return
      target.setSize(size.x, size.y)
      const previous = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        renderer.setRenderTarget(null)
        frame.value = (frame.value + 1) % 256
        quad.render(renderer)
      } finally {
        renderer.setRenderTarget(previous)
      }
    },
    dispose() {
      quad.dispose()
      material.dispose()
      target.dispose()
    },
  })
}
