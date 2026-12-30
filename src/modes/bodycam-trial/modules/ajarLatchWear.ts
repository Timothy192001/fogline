import * as THREE from 'three'
import { followLatch, stileCorner, wearFade, wearStrips, WEAR, type latchPose } from '../ajarLatchWear.ts'
import type { BodycamAPI } from '../registry.ts'

// Work in mm about the spindle. A few short nail scores describe the turn
// of the hand. Conserve coverage as each hairline gets narrower than a pixel.
const scores = /* glsl */ `
  varying vec2 vGrip;
  float score(vec2 p, float radius, float height, float span, float width) {
    float d = length(p) - radius;
    float px = max(width, fwidth(d));
    float taper = 1.0 - smoothstep(0.3, 1.0, abs(p.y - height) / span);
    return taper * (width / px) * (1.0 - smoothstep(0.0, px, abs(d)));
  }
`

const rub = /* glsl */ `
  vec2 mm = vGrip;
  vec3 smudge = texture2D(decay, mm * 0.008).rgb;
  vec2 fibre = texture2D(decay, vec2(mm.x * 0.085 + 0.19 * smudge.b, mm.y * 0.004)).rg;
  float track = smoothstep(0.24, 0.76, fibre.r * 0.7 + fibre.g * 0.3);
  float cuts = score(mm, 37.4, 9.0, 14.0, 0.47)
             + score(mm, 39.2, 7.0, 8.0, 0.29)
             + score(mm, 34.1, -14.0, 6.0, 0.55)
             + score(mm, 42.5, -24.0, 9.0, 0.34);
  cuts *= smoothstep(0.2, 0.6, smudge.g) * (1.0 - smoothstep(1.0, 5.0, fwidth(mm.x)));

  // An uneven thumb pad on one side, longer finger trails on the other.
  vec2 q = mm / vec2(${(WEAR.halfWidth * 1000).toFixed(1)}, ${(WEAR.halfHeight * 1000).toFixed(1)});
  vec2 pad = vec2((abs(q.x) - 0.62) * 2.8, q.y + 0.11 * sign(q.x));
  float edge = length(pad) + 0.29 * (smudge.r - 0.5) + 0.16 * (track - 0.5);
  float feather = smoothstep(${WEAR.inside * 1000}, 29.0, abs(mm.x))
                * (1.0 - smoothstep(0.84, 1.0, max(abs(q.x), abs(q.y))));
  float polish = (1.0 - smoothstep(0.3, 1.1, edge)) * (0.65 + 0.35 * track);
  diffuseColor.a *= feather * min(1.0, polish + cuts);
  diffuseColor.rgb *= vec3(1.23, 1.34, 1.42) + 0.23 * track + cuts * 1.1;
  rough = mix(0.37, 0.26, track) + 0.24 * cuts;
  flat_ = 0.62;
  relief = vec2((fibre.g - 0.5) * 0.32, 0.05 * (smudge.b - 0.5) + 0.12 * cuts);
`

// A flat coat reflects a chest light away from the viewer at the jamb.
// The rubbed fibres scatter some of the narrow core back along the grain.
// Use incident light after shadowing and metering, never an emissive stripe.
const sheen = /* glsl */ `
  #if NUM_SPOT_LIGHTS > 0
    float glint = 0.0;
    for (int i = 0; i < NUM_SPOT_LIGHTS; ++i) {
      SpotLight lamp = spotLights[i];
      if (lamp.coneCos < 0.5 || max3(lamp.color) < 0.01) continue;
      vec3 ray = normalize(lamp.position + vViewPosition);
      vec3 delta = ray - lamp.direction;
      float along = dot(delta, normalize(tbn[1])) + 0.014 * (smudge.g - 0.5);
      float core = exp(-420.0 * dot(delta, delta) - 1650.0 * along * along);
      glint = max(glint, core * saturate(dot(ray, normal)));
    }
    vec3 incident = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.005));
    float shine = (0.045 + 0.20 * track * track + 0.08 * cuts) * glint;
    reflectedLight.directSpecular += incident * vec3(1.0, 0.88, 0.72) * shine;
  #endif
`

function varnish(source: THREE.MeshStandardMaterial) {
  // Borrow the wood shader, including its metered lights, filtered decay
  // and scanned normals. Keep the shared opaque material entirely untouched.
  const material = source.clone()
  material.transparent = true
  material.depthWrite = false
  material.polygonOffset = true
  material.polygonOffsetFactor = material.polygonOffsetUnits = -1
  material.customProgramCacheKey = () => source.customProgramCacheKey() + '|ajar-latch'
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer)
    shader.vertexShader = 'varying vec2 vGrip;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrip = position.xy * 1000.0;')
    shader.fragmentShader = scores + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + rub)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + sheen)
  }
  return material
}

function grain(geometry: THREE.BufferGeometry, pose: ReturnType<typeof latchPose>) {
  const { position, uv, color } = geometry.attributes
  if (!position || !uv || !color) return
  const corner = stileCorner(position.array, pose)
  if (!corner) return
  const { index, dx, dy } = corner
  const u = uv.getX(index) - dx, v = uv.getY(index) - dy
  const sheet = wearStrips()
  const tint = new THREE.Color().fromBufferAttribute(color, index)
  const coords: number[] = [], colors: number[] = []
  for (let i = 0; i < sheet.position.length; i += 3) {
    coords.push(u + sheet.position[i], v + sheet.position[i + 1])
    colors.push(tint.r, tint.g, tint.b)
  }
  const g = new THREE.BufferGeometry()
  g.setIndex(sheet.index)
  g.setAttribute('position', new THREE.Float32BufferAttribute(sheet.position, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

export function registerBodycamModule({ scene, camera, register }: BodycamAPI) {
  const centre = new THREE.Vector3()
  let update: (() => void) | undefined
  const sync = followLatch<THREE.Object3D>((wood, pose) => {
    if (!(wood instanceof THREE.Mesh) || !(wood.material instanceof THREE.MeshStandardMaterial)
      || wood.material.name !== 'wood') return () => {}
    const source = wood.material
    const geometry = grain(wood.geometry, pose)
    if (!geometry) return () => {}
    const material = varnish(source)
    const patch = new THREE.Mesh(geometry, material)
    patch.name = 'Latch varnish'
    patch.position.set(pose.x, pose.y, pose.z)
    patch.rotation.y = pose.yaw
    patch.receiveShadow = true
    patch.raycast = () => {}
    patch.renderOrder = -1
    wood.add(patch)
    update = () => {
      // The hall can upgrade each scan independently after the first draw.
      material.map = source.map
      material.normalMap = source.normalMap
      material.opacity = wearFade(patch.getWorldPosition(centre).distanceTo(camera.position))
      patch.visible = material.opacity > 0
    }
    return () => {
      update = undefined
      patch.removeFromParent()
      geometry.dispose()
      material.dispose()
    }
  })
  register({
    onBeforeRender() {
      sync(scene.children)
      update?.()
    },
    dispose() { sync([]) },
  })
}
