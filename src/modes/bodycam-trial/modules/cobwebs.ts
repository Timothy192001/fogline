import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import { COBWEB, Drift, buildCobwebs, cobwebMesh } from '../cobwebs.ts'
import type { BodycamAPI } from '../registry.ts'

// A thread is lit all round, brightest side-on to the light, and passes far
// more on than it sends back. So a web is faint in your own flashlight and
// glows when somebody else's, or a wall lamp, is behind it.
const fibre = /* glsl */ `
  #include <lights_lambert_pars_fragment>
  void RE_Direct_Fibre(const in IncidentLight lamp, const in vec3 p, const in vec3 way, const in vec3 eye,
      const in vec3 coat, const in LambertMaterial material, inout ReflectedLight sum) {
    float across = dot(way, lamp.direction);
    float behind = 0.5 - 0.5 * dot(eye, lamp.direction);
    vec3 light = lamp.color * sqrt(max(0.0, 1.0 - across * across)) * (0.9 + 3.0 * pow(max(behind, 0.0), 5.0));
    // The ones on a lampshade are a hand's width from the bulb.
    light /= 1.0 + 0.16 * max3(light);
    sum.directDiffuse += light * BRDF_Lambert(material.diffuseColor);
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Fibre
`

function hang(eye: THREE.Camera) {
  const webs = buildCobwebs(), data = cobwebMesh(webs), drift = new Drift(webs)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3))
  geometry.setAttribute('thread', new THREE.BufferAttribute(data.thread, 3))
  geometry.setIndex(data.index)

  const uniforms = {
    drift: { value: drift.at }, draught: { value: 0 }, time: { value: 0 }, screenHeight: { value: 540 },
  }
  const material = new THREE.MeshLambertMaterial({
    color: 0xb9b3a4, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // Drawn as separate backs and fronts, the normal is turned round for the
    // backs. Here that turns the ribbon round too, and both passes cull it.
    forceSinglePass: true,
  })
  material.customProgramCacheKey = () => 'bodycam-cobwebs'
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        attribute vec3 thread;
        uniform vec3 drift[${webs.length}];
        uniform float draught, time, screenHeight;
        varying float vCover, vEdge;
      `)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = position;
        float phase = thread.z * 2.4 + position.y * 3.0;
        transformed += thread.y * (drift[int(thread.z + 0.5)]
          + draught * vec3(sin(time * 0.9 + phase), 0.3 * sin(time * 1.7 + phase), cos(time * 0.7 + 1.3 * phase)));
      `)
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        // Never narrower than a pixel. What it gains in width it loses in
        // strength, or distant threads would break up and crawl.
        float pixel = max(0.0, -mvPosition.z) / (projectionMatrix[1][1] * screenHeight);
        float halfWidth = max(abs(thread.x), pixel);
        vCover = abs(thread.x) / halfWidth;
        vEdge = sign(thread.x);
        vec3 out_ = cross(transformedNormal, mvPosition.xyz);
        mvPosition.xyz += out_ * (vEdge * halfWidth / max(length(out_), 1e-5));
        gl_Position = projectionMatrix * mvPosition;
      `)
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying float vCover, vEdge;')
      .replace('#include <color_fragment>', 'diffuseColor.a *= vCover * (1.0 - 0.6 * vEdge * vEdge);')
      .replace('#include <lights_lambert_pars_fragment>', fibre)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Cobwebs'
  mesh.receiveShadow = true
  mesh.visible = false
  mesh.matrixAutoUpdate = false
  mesh.raycast = () => {} // a bullet, or the tracker's line of sight, goes through
  const view = new THREE.Vector4()
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    if (camera === eye) uniforms.screenHeight.value = renderer.getCurrentViewport(view).w
  }
  return { mesh, drift, uniforms }
}

export function registerBodycamModule(api: BodycamAPI): void {
  const { scene, camera } = api
  let webs: ReturnType<typeof hang> | undefined
  const from = new THREE.Vector3(), way = new THREE.Vector3()
  const seen = new WeakMap<THREE.Object3D, { x: number; z: number }>()

  api.register({
    order: 40, // after everybody has moved
    onInit() {
      webs = hang(camera)
      if (!api.reducedMotion) webs.uniforms.draught.value = COBWEB.draught
      // Beside the hall, not in it: other modules measure what the hall holds.
      scene.add(webs.mesh)
    },
    onShot() {
      camera.updateWorldMatrix(true, false)
      camera.getWorldPosition(from)
      camera.getWorldDirection(way)
      from.addScaledVector(way, 0.5)
      webs?.drift.blast([from.x, from.y, from.z], [way.x, way.y, way.z])
    },
    onUpdate(dt, { player, zombies, time }) {
      if (!webs) return
      // They are strung between posts and lamps the stand-in corridor lacks.
      webs.mesh.visible = scene.children.some(o => o.name === 'Asylum corridor' && o.visible)
      webs.uniforms.time.value = time
      if (dt <= 0) return
      const { drift } = webs
      drift.wake(player.position.x, player.position.z, player.velocity.x, player.velocity.z, dt)
      for (const { root, alive } of zombies) {
        const { x, z } = root.position, last = seen.get(root)
        if (!alive) {
          seen.delete(root)
          continue
        }
        // Skip the jump when one is brought back at the end of the hall.
        if (last && Math.hypot(x - last.x, z - last.z) < 6 * dt) drift.wake(x, z, (x - last.x) / dt, (z - last.z) / dt, dt)
        seen.set(root, { x, z })
      }
      drift.update(dt)
    },
    dispose() {
      if (!webs) return
      webs.mesh.removeFromParent()
      webs.mesh.geometry.dispose()
      webs.mesh.material.dispose()
      webs = undefined
    },
  })
}
