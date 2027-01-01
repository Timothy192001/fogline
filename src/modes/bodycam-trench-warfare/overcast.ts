import * as THREE from 'three'

/** Stratified overcast with a brighter, hazy horizon. */
export function overcast() {
  const flash = { value: 0 }, flashDir = { value: new THREE.Vector3(-1, 0.05, -0.3).normalize() }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { flash, flashDir, time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 dir;
      void main() {
        dir = normalize(position);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        gl_Position.z = gl_Position.w; // always at the back
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 dir;
      uniform float flash, time;
      uniform vec3 flashDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        vec3 ray = normalize(dir);
        float h = max(ray.y, 0.0);
        vec2 p = ray.xz / (0.19 + h) * 2.6 + time * vec2(0.012, 0.003);
        // Ragged layers of stratus lit through thinner patches. Lose detail
        // toward the horizon as the sightline through the haze lengthens.
        float cloud = 0.5 * noise(p) + 0.26 * noise(p * 2.3 + 4.0)
          + 0.14 * noise(p * 5.1) + 0.07 * noise(p * 10.3) + 0.03 * noise(p * 21.0);
        // The bright exposure washes the layers out to a flat white sheet.
        // Spread them further apart so the cloud banks and gaps read, while
        // keeping the same average so the daylight stays as bright.
        cloud = clamp((cloud - 0.5) * 1.9 + 0.52, 0.0, 1.0);
        vec3 grey = mix(vec3(0.38, 0.46, 0.55), vec3(1.7, 1.82, 1.88), smoothstep(0.18, 0.8, cloud));
        vec3 c = mix(vec3(1.95, 1.94, 1.87), grey, smoothstep(0.0, 0.65, h));
        // Shellfire behind the clouds: a wide warm glow toward its bearing.
        float toward = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(flashDir.x, 0.0, flashDir.z))), 0.0), 6.0);
        c += vec3(1.7, 0.8, 0.28) * flash * toward * (1.0 - smoothstep(0.0, 0.45, h)) * (0.6 + 0.6 * cloud);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  sky.name = 'Overcast sky'
  sky.renderOrder = -10
  sky.frustumCulled = false
  return { sky, flash, flashDir }
}
