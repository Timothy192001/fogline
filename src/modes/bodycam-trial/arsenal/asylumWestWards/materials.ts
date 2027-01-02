import * as T from 'three'
import { decayNoise, generator } from '../../asylum.ts'
import { fallbackScans } from '../../asylumFallback.ts'
import { asylumMaterials, meterBeam } from '../../asylumMaterials.ts'
import { labels, lamps } from './model.ts'

function lettering() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 500
  const c = canvas.getContext('2d')!
  const rand = generator(1932)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (const [i, name] of labels.entries()) {
    const y = i * 100
    c.fillStyle = '#262f2a'
    c.fillRect(0, y, 512, 100)
    c.strokeStyle = '#b79e70'
    c.lineWidth = 3
    c.strokeRect(8, y + 8, 496, 84)
    c.fillStyle = '#f5e7bf'
    c.font = 'bold 58px serif'
    c.fillText(name, 256, y + 54, 454)
    for (const x of [21, 491]) {
      c.beginPath()
      c.arc(x, y + 50, 5, 0, Math.PI * 2)
      c.fill()
    }
  }
  for (let i = 0; i < 6400; i++) {
    c.fillStyle = rand() > 0.5 ? '#25180565' : '#d9bf8a42'
    c.fillRect(rand() * 512, rand() * 500, rand() * 4, rand() * 3)
  }
  const atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  return atlas
}

// Local illumination stays on the ward surfaces even when the whole group
// is culled. No additional scene lights or shadow maps are needed.
const pools = lamps.map(([x, y, z]) =>
  `deltaW = vWest - vec3(${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)});
  nearW = min(nearW, dot(deltaW, deltaW));`).join('\n')
const glow = /* glsl */ `
  float nearW = 9.0;
  vec3 deltaW;
  ${pools}
  float washW = (1.0 - smoothstep(0.16, 6.4, nearW)) / (0.15 + nearW);
  totalEmissiveRadiance += westPulse * vec3(0.95, 0.51, 0.19) * diffuseColor.rgb * washW;
`
const wear = {
  iron: /* glsl */ `
    float rustW = texture2D(westNoise, vWest.xy * 0.91 + vWest.zy * 0.66).g;
    float bloomW = smoothstep(0.48, 0.58, rustW);
    diffuseColor.rgb *= mix(vec3(1.5, 1.59, 1.49), vec3(1.8, 0.64, 0.25), bloomW);
    roughnessFactor += 0.35 * bloomW;
    metalnessFactor *= 1.0 - bloomW;
  `,
  enamel: /* glsl */ `
    float scaleW = texture2D(westNoise, vWest.xz * 0.53 + vWest.yy * 0.24).r;
    float streakW = texture2D(westNoise, vWest.xz * 2.3 + vWest.yy * 0.23).g;
    float chipsW = smoothstep(0.60, 0.75, scaleW * 0.72 + streakW * 0.33);
    float scumW = (1.0 - smoothstep(0.19, 0.72, vWest.y)) * smoothstep(0.32, 0.63, streakW);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.48, 0.34), scumW);
    diffuseColor.rgb *= mix(vec3(0.95, 1.0, 0.94), vec3(0.2, 0.084, 0.031), chipsW);
    roughnessFactor += 0.54 * chipsW;
  `,
  fabric: /* glsl */ `
    vec2 uvW = vWest.xz + vec2(0.23, 0.71) * vWest.y;
    float grimeW = texture2D(westNoise, uvW * 0.86).b;
    float spotW = smoothstep(0.54, 0.75, grimeW + 0.17 * (1.0 - smoothstep(0.0, 0.6, vWest.y)));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.29, 0.21), spotW);
  `,
}

export function westMaterials({ low }: { low: boolean }) {
  const size = low ? 128 : 256
  function map(pixels: Uint8Array<ArrayBuffer>, repeat: number, color = false) {
    const texture = new T.DataTexture(pixels, size, size)
    texture.magFilter = T.LinearFilter
    texture.minFilter = T.LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.repeat.setScalar(repeat)
    if (color) texture.colorSpace = T.SRGBColorSpace
    texture.needsUpdate = true
    return texture
  }
  const scans = fallbackScans(size)
  const maps = {
    plaster: map(scans.plaster, 1 / 2.4, true), plasterNormal: map(scans.plasterNormal, 1 / 2.4),
    timber: map(scans.timber, 1 / 1.1, true), timberNormal: map(scans.timberNormal, 1 / 1.1),
  }
  const noise = map(decayNoise(size), 1)
  const surfaces = asylumMaterials(maps, noise)
  const atlas = lettering()
  const signs = new T.MeshStandardMaterial({ map: atlas, roughness: 0.42 })
  const shades = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const cloth = new T.MeshStandardMaterial({ color: 0x958f78, vertexColors: true, side: T.DoubleSide, roughness: 0.94 })
  const enamel = new T.MeshStandardMaterial({ color: 0x939482, vertexColors: true, roughness: 0.27 })
  const pulse = { value: 1 }
  function finish(material: T.MeshStandardMaterial, key: string, detail = '') {
    const compile = material.onBeforeCompile
    material.customProgramCacheKey = () => 'west-wards-' + key
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer)
      shader.uniforms.westPulse = pulse
      shader.uniforms.westNoise = { value: noise }
      shader.vertexShader = 'varying vec3 vWest;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvWest = position;')
      shader.fragmentShader = 'varying vec3 vWest; uniform float westPulse; uniform sampler2D westNoise;\n'
        + shader.fragmentShader.replace('#include <lights_physical_fragment>',
          detail + glow + '\n#include <lights_physical_fragment>')
    }
  }
  for (const [key, material] of Object.entries(surfaces)) {
    finish(material, key, key === 'iron' ? wear.iron : key === 'paper' ? wear.fabric : '')
  }
  for (const m of [signs, enamel, cloth]) m.onBeforeCompile = shader => {
    shader.fragmentShader = meterBeam(shader.fragmentShader)
  }
  finish(cloth, 'cloth', wear.fabric)
  finish(enamel, 'enamel', wear.enamel)
  finish(signs, 'signs')
  return {
    surfaces, shades, signs, cloth, enamel,
    level(value: number) {
      pulse.value = value
      shades.color.setScalar(value)
    },
    dispose() {
      for (const m of [...Object.values(surfaces), shades, signs, cloth, enamel]) m.dispose()
      for (const texture of [...Object.values(maps), atlas, noise]) texture.dispose()
    },
  }
}
