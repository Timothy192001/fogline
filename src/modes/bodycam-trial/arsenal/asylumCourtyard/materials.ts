import * as T from 'three'
import { decayNoise } from '../../asylum.ts'
import { fallbackScans } from '../../asylumFallback.ts'
import { asylumMaterials, meterBeam } from '../../asylumMaterials.ts'
import { lamps, south, beds, chapelWalls, pews, posts, altar, vanX, type Rect } from './layout.ts'

function texture(bytes: Uint8Array<ArrayBuffer>, size: number, scale = 1, srgb = false) {
  const map = new T.DataTexture(bytes, size, size)
  if (srgb) map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.setScalar(scale)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

// Ground contact and pools of occlusion. Store one byte per texel, computed
// once from the same footprint as the movement solver.
function contacts() {
  const size = 256, data = new Uint8Array(size * size).fill(255)
  const shapes: Rect[] = [...beds, ...chapelWalls, ...pews, ...posts, altar, [vanX, -7.8, 2.19, 5.64],
  [-6, -1.7, 10, 3.4], [6, -1.7, 10, 3.4], [0, -21.78, 22, 0.4], [-10.8, -11, 0.44, 22], [10.8, -11, 0.44, 22]]
  for (const [x, z, w, d] of shapes) {
    for (let j = 0; j < size; j++) {
      const dz = Math.max(0, Math.abs(z + 22 * (j + 0.5) / size) - d / 2)
      if (dz > 1.5) continue
      for (let i = 0; i < size; i++) {
        const dx = Math.max(0, Math.abs(22 * (i + 0.5) / size - 11 - x) - w / 2)
        const shade = 255 - 222 * Math.exp(-3.6 * Math.sqrt(dx * dx + dz * dz))
        data[j * size + i] = Math.min(data[j * size + i], shade)
      }
    }
  }
  const map = new T.DataTexture(data, size, size, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// Wet flagstones, staggered rows in the drive and smaller setts on the sides.
// Break up joints and reflections independently at three spatial scales.
const paving = /* glsl */ `
  vec2 p = court.xz;
  vec3 stain = texture2D(weather, p * 0.137).rgb;
  vec3 grit = texture2D(weather, p * 1.26).rgb;
  float lane = 1.0 - step(1.96, abs(p.x));
  vec2 tile = p * mix(vec2(3.6,5.0),vec2(1.53,2.4),lane);
  tile.x += 0.5 * mod(floor(tile.y),2.0);
  float variation = texture2D(weather, floor(tile)*0.237).b;
  vec2 edge = abs(fract(tile + 0.027*(grit.rg-0.5)) - 0.5);
  float joint = smoothstep(0.449,0.493,max(edge.x,edge.y));
  float wet = smoothstep(0.53,0.61,stain.g*0.8+grit.r*0.2);
  float shade = texture2D(contact, vec2(p.x+11.0,-p.y)/22.0).r;
  float tracks = smoothstep(0.09,0.16,abs(abs(p.x)-0.94)+grit.b*0.049);
  diffuseColor.rgb *= mix(vec3(0.061,0.055,0.044),vec3(0.136,0.129,0.111),lane);
  diffuseColor.rgb *= shade * (0.31+variation*0.74+grit.r*0.46) * (0.68+0.32*tracks)
    * (0.6+stain.b*0.64) * (1.0-0.58*joint) * (1.0-0.62*wet);
  float roughnessFactor = mix(0.69+joint*0.2,0.19,wet);
`

// Local radiance only. No scene lights or global fog state to toggle at
// either end of the passage. Work in linear colour before the bodycam grade.
const air = /* glsl */ `
  vec3 N = inverseTransformDirection(normal, viewMatrix);
  vec3 V = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
  vec3 L = normalize(vec3(0.27,0.58,-0.81));
  float openAir = smoothstep(3.4,4.4,-court.z);
  float rim = max(0.0,dot(N,L));
  vec3 moon = vec3(0.048,0.099,0.18) * (0.16 + rim) * openAir;
  float spec = pow(max(dot(reflect(-V,N),L),0.0),46.0);
  outgoingLight += moon * (diffuseColor.rgb + spec * 0.64*(1.0-material.roughness));
  for(int k=0;k<5;k++){
    vec3 bulb = lightsCourt[k]-court;
    float r2 = dot(bulb,bulb);
    float falloff = max(0.0,1.0-r2*0.057);
    float power = (k==4 ? 0.52 : 2.7)*falloff*falloff/(0.26+r2);
    vec3 toLamp = normalize(bulb);
    float glint = pow(max(dot(reflect(-V,N),toLamp),0.0),32.0);
    outgoingLight += vec3(1.0,0.52,0.17)*power*(diffuseColor.rgb*(0.09+max(0.0,dot(N,toLamp)))
      + 0.38*glint*(1.0-material.roughness));
  }
  float dist = length(vViewPosition);
  float cloud = texture2D(weather,court.xz*0.086).b;
  float lowMist = (1.0-smoothstep(0.1,2.6,court.y))*cloud;
  float fogAmount = 1.0-exp(-dist*dist*(0.00136+0.00195*lowMist));
  outgoingLight = mix(outgoingLight,vec3(0.038,0.067,0.103)*(0.72+lowMist),fogAmount);
`

export function courtyardMaterials(low: boolean) {
  const size = low ? 128 : 256
  const scan = fallbackScans(size)
  const maps = {
    plaster: texture(scan.plaster, size, 1 / 2.4, true), plasterNormal: texture(scan.plasterNormal, size, 1 / 2.4),
    timber: texture(scan.timber, size, 1 / 1.1, true), timberNormal: texture(scan.timberNormal, size, 1 / 1.1),
  }
  const weather = texture(decayNoise(size), size), contact = contacts()
  const materials = asylumMaterials(maps, weather)
  const drive = new T.MeshStandardMaterial({ normalMap: maps.plasterNormal, normalScale: new T.Vector2(0.37, 0.37) })
  const paint = new T.MeshStandardMaterial({ color: 0x692a1c, roughness: 0.59 })
  const glow = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(4.7, 2.28, 0.57) })
  const lightsCourt = lamps.map(([x, y, z]) => new T.Vector3(x, y, z))
  for (const [name, m] of Object.entries({ ...materials, drive, paint })) {
    const prior = m.onBeforeCompile
    m.customProgramCacheKey = () => 'court-' + name
    m.onBeforeCompile = (shader, renderer) => {
      prior.call(m, shader, renderer)
      if (m === drive || m === paint) shader.fragmentShader = meterBeam(shader.fragmentShader)
      if (m === drive) shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', paving)
      Object.assign(shader.uniforms, {
        weather: { value: weather }, lightsCourt: { value: lightsCourt },
        contact: { value: contact }
      })
      shader.vertexShader = 'varying vec3 court;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        court = (vec4(mvPosition.xyz,1.0) * viewMatrix).xyz;
        court += cameraPosition - vec3(0.0,0.0,${south.toFixed(3)});
      `)
      shader.fragmentShader = 'varying vec3 court; uniform sampler2D weather, contact; uniform vec3 lightsCourt[5];\n'
        + shader.fragmentShader.replace('#include <opaque_fragment>', air + '\n#include <opaque_fragment>')
    }
  }
  return {
    materials, drive, glow, paint, weather, dispose() {
      for (const m of [...Object.values(materials), drive, glow, paint, ...Object.values(maps), weather, contact]) m.dispose()
    }
  }
}
