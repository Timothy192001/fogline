import * as THREE from 'three'
import { decayNoise } from '../../asylum.ts'

export function brassMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xe1ab55, roughness: 0.37, metalness: 0.36, emissive: 0x311904, emissiveIntensity: 0.12,
  })
}

export function flameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { seed: { value: 0 }, power: { value: 0 } },
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float disc;
      void main(){
        vUv = uv;
        disc = abs(normal.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float disc;
      uniform float seed, power;
      void main(){
        vec2 p = vUv * 2. - 1.;
        float heat;
        if (disc > .9) {
          float r = length(p);
          float a = atan(p.y, p.x + .00001);
          float edge = .39 + .09*sin(a*5. + seed*47.) + .055*sin(a*11. - seed*20.);
          heat = 1. - smoothstep(.10, edge, r) + .18*exp(-4.*r)*(1.-r);
        } else {
          float f = vUv.y;
          float x = abs(p.x + .14*sin(f*19. + seed*40.)*f);
          float width = .35 + .54*sin(3.14*f) + .09*sin(36.*f + seed*31.);
          heat = (1. - smoothstep(.04, width, x)) * (1. - smoothstep(.19, 1., f));
        }
        vec3 tint = mix(vec3(1.,.26,.045),vec3(1.,.85,.51),smoothstep(.18,.84,heat));
        gl_FragColor = vec4(tint * 4.5, max(0., heat) * power);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** World-space haze, with the flashlight sampled across each wisp. Works
 * with shadow maps disabled, including low quality and a moving beam. */
export function smokeMaterial() {
  const noise = new THREE.DataTexture(decayNoise(128), 128, 128)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.minFilter = noise.magFilter = THREE.LinearFilter
  noise.needsUpdate = true
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      noise: { value: noise }, source: { value: new THREE.Vector3() },
      axis: { value: new THREE.Vector3() }, tint: { value: new THREE.Color() },
      cone: { value: 0 }, glow: { value: 0 }, muzzle: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      attribute vec4 ball;
      attribute vec3 look;
      varying vec2 uvSmoke;
      varying vec3 cloud, world;
      void main(){
        uvSmoke = position.xy;
        vec4 eye = viewMatrix * vec4(ball.xyz, 1.);
        cloud = vec3(look.x * smoothstep(.09,.32,-eye.z), look.yz);
        eye.xy += uvSmoke * ball.w * vec2(.72, 1.14);
        world = cameraPosition + (vec4(eye.xyz,0.) * viewMatrix).xyz;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      uniform vec3 source, axis, tint, muzzle;
      uniform float cone, glow;
      varying vec2 uvSmoke;
      varying vec3 cloud, world;
      void main(){
        vec2 p = uvSmoke;
        vec2 st = p * vec2(.19,.13) + vec2(cloud.y, cloud.y*3.1 - cloud.z*.053);
        vec2 flow = texture2D(noise, st).rg - .5;
        p.x += flow.y * .55;
        float strand = texture2D(noise, st*1.8 + flow*.22).b;
        float alpha = cloud.x * (1. - smoothstep(.03,1.,dot(p,p))) * smoothstep(.26,.77,strand);
        vec3 ray = world - source;
        float beam = smoothstep(cone,1.,dot(normalize(ray),axis));
        // The lamp sits below and to the right of the port. Scattered
        // spill reaches the near gas before it enters the direct cone.
        float spill = .19 * (1. - smoothstep(.24,1.2,length(ray)));
        vec3 light = vec3(.018,.019,.021) + tint * (spill + beam / (.55 + length(ray)));
        light += vec3(1.,.55,.24) * glow / (.18 + distance(world,muzzle));
        gl_FragColor = vec4(light,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  return { material, noise }
}
