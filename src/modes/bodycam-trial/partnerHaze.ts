import * as THREE from 'three'
import { partnerHaze, projectTorso, torsoRadius } from './partner.ts'

const maxBodies = 3 // the trial's full cast

/** A hand torch is often seen broadside. Camera-facing samples keep its
 * shaft continuous even when the light sweeps straight across the lens. */
export function makePartnerHaze(beam: THREE.SpotLight, quality: string, zombies: readonly { root: THREE.Object3D }[]) {
  const { discs, step, slope } = partnerHaze(beam.angle, beam.distance, quality)
  const hips = Array.from({ length: maxBodies }, () => new THREE.Vector3())
  const chests = Array.from({ length: maxBodies }, () => new THREE.Vector3())
  const rigs = new WeakMap<THREE.Object3D, { hip: THREE.Object3D; chest: THREE.Object3D } | null>()
  const uniforms = {
    tint: { value: beam.color },
    slope: { value: slope },
    range: { value: beam.distance },
    weight: { value: step },
    lightMatrix: { value: beam.shadow.matrix },
    depthMap: { value: null as THREE.Texture | null },
    shadowed: { value: false },
    hips: { value: hips }, chests: { value: chests }, bodies: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `
      uniform mat4 lightMatrix;
      varying vec4 lightCoord;
      varying vec3 local;
      varying vec2 disc;
      varying float strength;
      void main() {
        vec3 center = instanceMatrix[3].xyz;
        disc = position.xy * 2.0;
        vec3 offset = vec3(disc * instanceMatrix[0].x, 0.0);
        // Rotate the billboard back into torch space to clip it to the cone.
        local = center + offset * mat3(modelViewMatrix);
        lightCoord = lightMatrix * modelMatrix * vec4(local, 1.0);
        vec4 eye = modelViewMatrix * vec4(center, 1.0);
        gl_Position = projectionMatrix * (eye + vec4(offset, 0.0));
        // Many more samples overlap looking down the shaft. Avoid a whiteout
        // when the partner turns past us to cover a threat at our backs.
        float along = dot(normalize(eye.xyz), modelViewMatrix[2].xyz);
        strength = (1.0 - 0.86 * pow(abs(along), 6.0)) * smoothstep(0.12, 0.6, -eye.z);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>
      uniform sampler2D depthMap;
      uniform bool shadowed;
      uniform int bodies;
      uniform vec3 hips[${maxBodies}], chests[${maxBodies}];
      uniform vec3 tint;
      uniform float slope, range, weight;
      varying vec4 lightCoord;
      varying vec3 local;
      varying vec2 disc;
      varying float strength;
      void main() {
        float r = length(local.xy) / (slope * local.z);
        if (r >= 1.0 || dot(disc, disc) >= 1.0) discard;
        float transmission = 1.0;
        if (shadowed) {
          vec3 p = lightCoord.xyz / lightCoord.w;
          if (p.z > unpackRGBAToDepth(texture2D(depthMap, p.xy))) discard;
        } else if (bodies > 0) {
          vec2 ray = local.xy / local.z;
          for (int i = 0; i < ${maxBodies}; i++) {
            if (i >= bodies) break;
            vec2 axis = chests[i].xy - hips[i].xy;
            float axisSq = dot(axis, axis);
            float t = axisSq < 1e-8 ? step(hips[i].z, chests[i].z)
              : clamp(dot(ray - hips[i].xy, axis) / axisSq, 0.0, 1.0);
            vec3 joint = mix(hips[i], chests[i], t);
            // Reciprocal depth interpolates linearly on the projected axis.
            // Only cut the shaft beyond the body, feathering over 10 cm.
            float radius = ${torsoRadius} * joint.z;
            float rim = smoothstep(0.75 * radius, 1.2 * radius, length(ray - joint.xy));
            float behind = smoothstep(1.0, 1.0 + 0.1 * joint.z, local.z * joint.z);
            transmission = min(transmission, mix(1.0, rim, behind));
          }
        }
        float edge = (1.0 - smoothstep(0.08, 1.0, r)) * (1.0 - smoothstep(0.0, 1.0, length(disc)));
        float falloff = (1.0 - smoothstep(0.35 * range, range, local.z)) / (1.0 + 0.7 * local.z);
        gl_FragColor = vec4(tint * 0.13, weight * strength * edge * falloff * transmission);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const haze = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, discs.length)
  haze.name = 'Partner flashlight haze'
  const matrix = new THREE.Matrix4()
  discs.forEach(({ radius, z }, i) => {
    haze.setMatrixAt(i, matrix.makeScale(radius, radius, 1).setPosition(0, 0, z))
  })
  // The renderer allocates the shadow target during its first shadow pass.
  // Without a map, use the same posed joints already drawn in this scene.
  haze.onBeforeRender = renderer => {
    uniforms.depthMap.value = beam.shadow.map?.texture ?? null
    uniforms.shadowed.value = renderer.shadowMap.enabled && beam.castShadow && !!beam.shadow.map
    if (uniforms.shadowed.value) return
    matrix.copy(beam.matrixWorld).invert()
    let count = 0
    for (const { root } of zombies) {
      if (!root.visible || !root.parent) continue
      let rig = rigs.get(root)
      if (rig === undefined) {
        const hip = root.getObjectByName('pelvis'), chest = root.getObjectByName('spine_03')
        rig = hip && chest ? { hip, chest } : null
        rigs.set(root, rig)
      }
      if (!rig) continue
      const a = hips[count].setFromMatrixPosition(rig.hip.matrixWorld).applyMatrix4(matrix)
      const b = chests[count].setFromMatrixPosition(rig.chest.matrixWorld).applyMatrix4(matrix)
      if (!projectTorso(a, b, slope, beam.distance)) continue
      count++
      if (count === maxBodies) break
    }
    uniforms.bodies.value = count
  }
  beam.add(haze)
  return () => {
    haze.removeFromParent()
    haze.dispose()
    haze.geometry.dispose()
    material.dispose()
  }
}
