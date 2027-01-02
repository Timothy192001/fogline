import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { Drain, POOL, Pools, poolGore } from '../bloodPool.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { rayCapsule, type Vec } from '../zombieBrain.ts'

type Entry = BodycamState['zombies'][number]
interface Body {
  neck?: THREE.Object3D
  head?: THREE.Object3D
  chest?: THREE.Object3D
  alive: boolean
  /** The last round fired would have passed through its head. */
  inHead: boolean
  drain: Drain | null
}

const v = new THREE.Vector3(), w = new THREE.Vector3()

function build(pools: Pools) {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const slots = new THREE.InstancedBufferAttribute(pools.data, 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('pool', slots)
  const uniforms = {
    now: { value: 0 }, mirror: { value: null as THREE.Texture | null }, mirrorLevel: { value: 0 },
  }
  const material = new THREE.MeshStandardMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
  material.customProgramCacheKey = () => 'bodycam-blood-pool'
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 pool;
        uniform float now;
        varying vec2 vFloor;
        varying vec3 vScreen;
        varying float vFront, vAge;
        flat varying vec2 vCentre;
      `)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        vFloor = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
        vCentre = pool.xy;
        vAge = max(0.0, now - pool.w);
        vFront = pool.z * sqrt(1.0 - exp(-vAge / ${POOL.spread.toFixed(1)})); // poolGrowth()
        vScreen = gl_Position.xyw;
      `)
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D mirror;
        uniform float mirrorLevel;
        varying vec2 vFloor;
        varying vec3 vScreen;
        varying float vFront, vAge;
        flat varying vec2 vCentre;
        float poolHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 9371.7); }
        float poolNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f *= f * (3.0 - 2.0 * f);
          return mix(mix(poolHash(i), poolHash(i + vec2(1.0, 0.0)), f.x),
            mix(poolHash(i + vec2(0.0, 1.0)), poolHash(i + 1.0), f.x), f.y);
        }
      `)
      // It finds the low spots first, and runs ahead along the joints between
      // the half-metre tiles. Deep blood is black and only the rim shows red.
      .replace('#include <map_fragment>', /* glsl */ `
        vec2 away = vFloor - vCentre;
        float ragged = 0.7 * poolNoise(vFloor * 5.0 + vCentre * 7.0) + 0.3 * poolNoise(vFloor * 13.0) - 0.5;
        vec2 tile = fract(vFloor * 2.0);
        vec2 side = min(tile, 1.0 - tile) * 0.5;
        float joint = 1.0 - smoothstep(0.003, 0.009, min(side.x, side.y));
        float inside = vFront * (1.0 + 0.5 * ragged + 0.12 * joint) - length(away);
        float soft = 0.004 + fwidth(length(away));
        float deep = 1.0 - exp(-max(inside, 0.0) / 0.03);
        float dry = smoothstep(25.0, 140.0, vAge);
        diffuseColor.rgb = mix(vec3(0.085, 0.005, 0.0036), vec3(0.014, 0.0009, 0.0007), deep);
        diffuseColor.a = 0.97 * smoothstep(0.0, soft, inside);
        if (diffuseColor.a < 0.004) discard;
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.1, 0.34, dry);')
      // A liquid surface, flat but for the pull of its wet edge.
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec2 lean = away / max(length(away), 0.001) * 0.7 * exp(-max(inside, 0.0) / 0.012);
        vec3 level = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        normal = normalize((viewMatrix * vec4(lean.x, 1.0, lean.y, 0.0)).xyz);
      `)
      // The puddles have already drawn what a wet floor reflects.
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        if (mirrorLevel > 0.0) {
          vec2 at = vScreen.xy / vScreen.z * 0.5 + 0.5, tilt = (normal - level).xy;
          at = vec2(at.x + tilt.x * 0.12, 1.0 - at.y + tilt.y * 0.3);
          float facing = clamp(dot(normalize(vViewPosition), level), 0.0, 1.0);
          float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 3.0);
          totalEmissiveRadiance += mirrorLevel * fresnel * (1.0 - 0.6 * dry) * textureLod(mirror, at, 0.6).rgb;
        }
      `)
  }
  const mesh = new THREE.InstancedMesh(geometry, material, POOL.most)
  mesh.name = 'Blood pools'
  mesh.receiveShadow = true
  mesh.frustumCulled = false // they lie wherever a body fell
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  mesh.raycast = () => {}
  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < POOL.most; i++) mesh.setMatrixAt(i, nowhere)
  return { mesh, geometry, material, slots, uniforms }
}

export function registerBodycamModule({ scene, camera, settings, state, register }: BodycamAPI): void {
  const gore = poolGore(settings.gore)
  if (!gore) return
  const random = generator(5381)
  const pools = new Pools(), matrix = new THREE.Matrix4()
  const bodies = new Map<Entry, Body>()
  let kit: ReturnType<typeof build> | undefined
  let floor: THREE.Object3D | undefined

  function know(entry: Entry): Body {
    let body = bodies.get(entry)
    if (!body) {
      const bone = (name: string) => entry.root.getObjectByName(name)
      body = { neck: bone('neck_01'), head: bone('Head'), chest: bone('spine_03'), alive: entry.alive, inHead: false, drain: null }
      bodies.set(entry, body)
    }
    return body
  }

  function start(x: number, z: number, radius: number) {
    const { mesh, slots } = kit!
    const size = radius * POOL.edge
    const slot = pools.add(x, z, radius, state.time)
    mesh.setMatrixAt(slot, matrix.makeScale(size, 1, size).setPosition(x, state.player.position.y + 0.001, z))
    mesh.instanceMatrix.needsUpdate = true
    slots.needsUpdate = true
  }

  register({
    order: 5, // before the zombies answer the shot, while its target still stands
    onShot() {
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray() as unknown as Vec
      const way = camera.getWorldDirection(v).toArray() as unknown as Vec
      for (const entry of state.zombies) {
        const body = know(entry)
        body.inHead = false
        if (!entry.alive || !body.neck || !body.head) continue
        entry.root.updateWorldMatrix(true, true)
        const a = body.neck.getWorldPosition(v), b = body.head.getWorldPosition(w)
        b.addScaledVector(w.clone().sub(a).normalize(), 0.09)
        body.inHead = rayCapsule(from, way, { a: a.toArray(), b: b.toArray(), radius: 0.13, part: 'head' }) !== null
      }
    },
    dispose() {
      bodies.clear()
      kit?.mesh.removeFromParent()
      kit?.mesh.dispose()
      kit?.geometry.dispose()
      kit?.material.dispose()
      kit = undefined
    },
  })
  register({
    order: 96, // after the bodies have moved and the puddles have been drawn
    onInit() {
      // In the scene from the start, so no death waits for a shader. Made
      // after the spatter, which it runs over, so it is drawn after it too.
      kit = build(pools)
      scene.add(kit.mesh)
    },
    onUpdate(dt) {
      if (!kit) return
      kit.uniforms.now.value = state.time
      for (const entry of state.zombies) {
        const body = know(entry)
        if (body.alive !== entry.alive) body.drain = entry.alive ? null : new Drain()
        body.alive = entry.alive
        const wound = body.inHead ? body.head : body.chest
        if (!body.drain || !wound) continue
        const { x, y, z } = wound.getWorldPosition(v)
        if (!body.drain.settle(x, y - state.player.position.y, z, dt)) continue
        body.drain = null
        const radius = gore * (body.inHead ? POOL.head : POOL.body) * (0.85 + 0.3 * random())
        // No floor is level. It gets out from under the body to one side.
        const slope = 6.283 * random(), off = 0.3 * radius
        start(x + off * Math.cos(slope), z + off * Math.sin(slope), radius)
      }
    },
    onBeforeRender() {
      if (!kit) return
      if (!floor?.parent?.parent) floor = scene.getObjectByName('Asylum floor')
      const seen = ((floor as THREE.Mesh | undefined)?.material as THREE.Material | undefined)?.userData.mirror
      kit.uniforms.mirror.value = seen?.mirror.value ?? null
      kit.uniforms.mirrorLevel.value = seen?.mirror.value ? seen.mirrorLevel.value : 0
    },
  })
}
