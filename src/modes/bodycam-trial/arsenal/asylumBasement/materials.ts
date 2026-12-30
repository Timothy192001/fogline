import * as T from 'three'
import { decayNoise, generator } from '../../asylum.ts'
import { fallbackScans } from '../../asylumFallback.ts'
import { asylumMaterials, meterBeam } from '../../asylumMaterials.ts'
import { lamps, leak } from './structure.ts'
import { origin } from './layout.ts'
import type { Finish } from './batch.ts'

function plates() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const rand = generator(34)
  ctx.fillStyle = '#20251f'
  ctx.fillRect(0, 0, 512, 512)
  ctx.strokeStyle = '#afaa89'
  ctx.fillStyle = '#e3debd'
  ctx.textAlign = 'center'
  ctx.font = 'bold 37px sans-serif'
  const names = ['01    LAUNDRY', '02    BOILER ROOM', '03    MORGUE', '04    ELECTRICAL',
    'B1    SERVICE', 'STAFF ONLY', 'HIGH VOLTAGE']
  names.forEach((name, i) => {
    ctx.strokeRect(6, i * 64 + 5, 500, 54)
    ctx.fillText(name, 256, i * 64 + 46)
  })
  for (let i = 0; i < 7000; i++) {
    ctx.fillStyle = i % 3 ? '#1a0e0868' : '#8a724749'
    ctx.fillRect(rand() * 512, rand() * 512, rand() * 5, rand() * 2)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// Bake the small fixtures into surface shading. Their fixed positions are
// also reflected across the wet plane, without a second phone scene draw.
const fixtures = lamps.map(([x, y, z]) => `vec3(${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`)
const light = /* glsl */ `
  varying vec3 basementPoint;
  varying vec3 basementNormal;
  // The shader has no shadow maps for practical lamps. Clip their pools
  // and mirror images to the partitions, especially along the morgue wall.
  int basementRoom(vec2 p) {
    if (p.y > 13.1 && p.x < 7.2) return 1;
    if (p.x < 6.) return p.y < 5.2 ? 2 : 3;
    if (p.x > 9.) return p.y < 8.5 ? 4 : 5;
    return 0;
  }
  vec3 pool(vec3 source, vec3 color) {
    if (basementRoom(source.xz) != basementRoom(basementPoint.xz)) return vec3(0.);
    vec3 d = source - basementPoint;
    float d2 = dot(d,d);
    float facing = max(0.,dot(basementNormal,d) * inversesqrt(.02 + d2));
    return color * facing * max(0.,1. - .128 * d2) / (.19 + d2);
  }
  vec3 practicals() {
    const vec3 amber = vec3(.63,.32,.116);
    const vec3 cool = vec3(.123,.224,.24);
    return ${fixtures.map((f, i) => `pool(${f}, ${i === 3 || i === 4 ? 'cool' : 'amber'})`).join(' + ')} ;
  }
`

const mirror = /* glsl */ `
  uniform float drip;
  vec3 glint(vec3 source, vec3 color, vec2 tilt) {
    if (basementRoom(source.xz) != basementRoom(basementPoint.xz)) return vec3(0.);
    vec3 eye = cameraPosition - vec3(${origin.x}, ${origin.y}, ${origin.z});
    vec2 reflected = mix(eye.xz, source.xz, eye.y / max(.1, eye.y + source.y));
    vec2 delta = basementPoint.xz - reflected + tilt;
    float spread = dot(delta, delta);
    return color / (1. + 46. * spread);
  }
`
const reflections = /* glsl */ `
  if (water > .01) {
    vec2 tilt = .09 * (texture2D(decay, p * vec2(.7, 3.8)).rg - .5) + rippleSlope;
    vec3 glow = ${fixtures.slice(0, 6).map((f, i) =>
      `glint(${f}, ${i === 3 || i === 4 ? 'vec3(.11,.18,.2)' : 'vec3(.38,.18,.051)'}, tilt)`).join(' + ')};
    totalEmissiveRadiance += glow * water;
  }
`
const wetPatch = /* glsl */ `
  vec2 fromLeak = p - vec2(${leak.x}, ${leak.z});
  float radial = length(fromLeak);
  water = max(water, 1.0 - smoothstep(.56, .78, radial + .38 * (fine - .5)));
  float wave = radial - drip * .58;
  vec2 rippleSlope = fromLeak / max(radial,.01) * (.15 * sin(wave * 103.) * exp(-wave*wave*124.) * (1. - drip));
`

// Small bevels, discoloured grout and lime streaks across several courses.
const ceramic = /* glsl */ `
  vec2 grid = vMapUv * vec2(4., 8.);
  grid.x += .5 * mod(floor(grid.y), 2.);
  vec2 rim = min(fract(grid), 1. - fract(grid)) * vec2(.25,.125);
  float edge = min(rim.x, rim.y);
  float joint = smoothstep(.001, .004 + fwidth(edge), edge);
  vec3 stains = texture2D(scaleNoise, vMapUv * vec2(.88,.216)).rgb;
  float grain = texture2D(map, vMapUv).r;
  float hue = texture2D(scaleNoise, floor(grid) * .137).r;
  diffuseColor.rgb *= (.36 + hue * .2 + grain) * (.18 + joint * .82);
  diffuseColor.rgb *= 1. - .57 * smoothstep(.57,.78,stains.b);
  diffuseColor.rgb *= .65 + .35 * smoothstep(.04,.51,vMapUv.y);
`
const steel = /* glsl */ `
  vec3 patina = texture2D(scaleNoise, vMapUv * vec2(.84,.34)).rgb;
  float corrosion = smoothstep(.62,.71,patina.g + texture2D(scaleNoise, vMapUv*3.).r*.16);
  diffuseColor.rgb *= .71 + texture2D(map, vMapUv).r * 1.56;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.082,.03,.012) * patina.b, corrosion*.82);
`

export function materials() {
  const size = 256, scans = fallbackScans(size)
  const textures: T.Texture[] = []
  function texture(bytes: Uint8Array<ArrayBuffer>, srgb = false, repeat = 1) {
    const map = new T.DataTexture(bytes, size, size)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipmapLinearFilter
    map.repeat.setScalar(repeat)
    if (srgb) map.colorSpace = T.SRGBColorSpace
    map.generateMipmaps = map.needsUpdate = true
    textures.push(map)
    return map
  }
  const noise = texture(decayNoise(size))
  const plaster = texture(scans.plaster, true), plasterNormal = texture(scans.plasterNormal)
  const main = asylumMaterials({
    plaster, plasterNormal, timber: texture(scans.timber, true, .91), timberNormal: texture(scans.timberNormal, false, .91),
  }, noise)
  const labels = plates()
  textures.push(labels)
  const sign = new T.MeshStandardMaterial({ map: labels, roughness: .36 })
  const tile = new T.MeshStandardMaterial({ vertexColors: true, map: plaster, roughness: .31 })
  sign.onBeforeCompile = tile.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  main.iron.color.set(0xffffff)
  main.iron.map = plaster
  main.iron.normalMap = plasterNormal
  main.iron.normalScale.setScalar(.51)
  main.iron.roughness = .43
  const surfaces = { ...main, sign, tile }
  const drip = { value: 0 }
  for (const [name, material] of Object.entries(surfaces)) {
    const compile = material.onBeforeCompile
    material.customProgramCacheKey = () => 'asylum-basement-' + name
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer)
      shader.uniforms.scaleNoise = { value: noise }
      shader.uniforms.drip = drip
      shader.vertexShader = 'varying vec3 basementPoint, basementNormal;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nbasementPoint = position; basementNormal = normal;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D scaleNoise;\n' + light + (name === 'floor' ? mirror : ''))
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += practicals() * diffuseColor.rgb;
          ${name === 'floor' ? reflections : ''}`)
      if (name === 'floor') shader.fragmentShader = shader.fragmentShader
        .replace(/float water\s*=\s*[^;]+;/, '$&' + wetPatch)
        .replace('float flat_ = water;', 'relief += rippleSlope;\nfloat flat_ = water;')
      if (name === 'tile' || name === 'iron') shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', name === 'tile' ? ceramic : steel)
    }
  }
  const lit = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(3.5, 3, 2.5) })
  const palette: Record<Finish, T.Material> = { ...surfaces, lit }
  return {
    palette, drip,
    dispose() {
      for (const map of textures) map.dispose()
      for (const m of Object.values(palette)) m.dispose()
    },
  }
}
