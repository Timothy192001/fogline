import * as THREE from 'three'
import { budget, type Quality } from './finish.ts'
import { flashCurve, glowCurve, rng } from './handling.ts'
import { BRASS, SMOKE, advanceCase, advancePuff, blast, eject, puffLook, wisp,
  type Aim, type Case, type Puff, type Vec } from './particles.ts'
import { flameTexture, flashTextures, haloTexture, smokeTexture } from './sprites.ts'

/** Metres in root space. Hosts with a separate view scene can pass a matrix
 * mapping root space into world space, sampled at the actual action beat. */
export interface Shot {
  matrix: THREE.Matrix4
  /** Set when matrix maps into camera space (a separate view scene). */
  cameraSpace?: boolean
  muzzle: THREE.Vector3
  ejector: THREE.Vector3
  velocity?: { x: number; z: number }
  size?: number
}

export interface EffectOptions {
  scene: THREE.Scene
  camera: THREE.Camera
  quality: Quality
  reducedMotion?: boolean
  seed?: number
  floorAt?: (x: number, y: number, z: number) => number
  events?: {
    flash?(position: THREE.Vector3, glow: number): void
    landed?(x: number, y: number, z: number): void
  }
}

export function caseGeometry() {
  const { radius: r, length } = BRASS
  const profile = [[0, 0], [r, 0], [r, 0.0013], [r * 0.82, 0.0016], [r * 0.82, 0.0024],
    [r, 0.0032], [r * 0.95, length], [r * 0.82, length], [r * 0.78, length * 0.4], [0, length * 0.4]]
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y - length / 2)), 10)
    .rotateX(Math.PI / 2)
}

// Camera-facing quads. One dynamic batch even when several reports overlap.
function smokeBatch(count: number, map: THREE.Texture) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(
    [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const centres = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const looks = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2)
  geometry.setAttribute('centre', centres.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('look', looks.setUsage(THREE.DynamicDrawUsage))
  geometry.instanceCount = 0
  const material = new THREE.ShaderMaterial({
    uniforms: { smokeMap: { value: map } }, transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec4 centre;
      attribute vec2 look;
      varying vec3 sampleAt;
      void main() {
        float c = cos(look.x), s = sin(look.x);
        vec4 p = modelViewMatrix * vec4(centre.xyz, 1.);
        p.xy += mat2(c, s, -s, c) * position.xy * centre.w;
        gl_Position = projectionMatrix * p;
        sampleAt = vec3(position.xy * 0.5 + 0.5, look.y);
      }`,
    fragmentShader: `
      uniform sampler2D smokeMap;
      varying vec3 sampleAt;
      void main() {
        vec4 smoke = texture2D(smokeMap, sampleAt.xy);
        gl_FragColor = vec4(smoke.rgb * vec3(.40, .395, .375), smoke.a * sampleAt.z);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  const puffs: Puff[] = []
  let next = 0
  function emit(puff: Puff) {
    puffs[next] = puff
    next = (next + 1) % count
  }
  function update(dt: number) {
    let n = 0
    for (const p of puffs) {
      if (p.age >= p.life || !advancePuff(p, dt)) continue
      const { radius, opacity } = puffLook(p)
      centres.setXYZW(n, p.at[0], p.at[1], p.at[2], radius)
      looks.setXY(n++, p.seed * Math.PI * 2, opacity)
    }
    geometry.instanceCount = n
    if (n) centres.needsUpdate = looks.needsUpdate = true
  }
  return { mesh, emit, update, dispose() { material.dispose(); geometry.dispose() } }
}

/** Call fire for the report and eject separately for the action. For a
 * self-loader call both on the same beat. Revolvers can keep their brass. */
export function createEffects(options: EffectOptions) {
  const limit = budget(options.quality)
  const random = rng(options.seed ?? 99)
  const root = new THREE.Group()
  root.name = 'Gun effects'
  const stars = flashTextures(), halo = haloTexture(), flame = flameTexture(), smoke = smokeTexture()
  const plane = new THREE.PlaneGeometry(1, 1)
  const tongue = new THREE.PlaneGeometry(0.45, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2)
  function additive(map: THREE.Texture, color: number, gain: number) {
    return new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(gain), map, transparent: true,
      blending: THREE.AdditiveBlending, fog: false, depthWrite: false, side: THREE.DoubleSide,
    })
  }
  const star = new THREE.Mesh(plane, additive(stars[0], 0xffffff, 2.2))
  const bloom = new THREE.Mesh(plane, additive(halo, 0xffd8a0, 1))
  const jet = new THREE.Mesh(tongue, additive(flame, 0xffe2b0, 1.6))
  const cross = jet.clone()
  cross.rotation.z = Math.PI / 2
  const flash = new THREE.Group()
  flash.visible = false
  flash.add(star, bloom, jet, cross)
  root.add(flash)
  const brass = new THREE.InstancedMesh(caseGeometry(),
    new THREE.MeshStandardMaterial({ color: 0xd09a48, metalness: 0.38, roughness: 0.32 }), limit.cases)
  brass.frustumCulled = false
  brass.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  brass.count = 0
  root.add(brass)
  const cases: { body: Case; landed: boolean }[] = []
  const clouds = smokeBatch(limit.smoke, smoke)
  root.add(clouds.mesh)
  options.scene.add(root)
  let nextCase = 0, age = Infinity, nextWisp = 0, disposed = false
  const transform = new THREE.Object3D(), axis = new THREE.Vector3()
  const world = new THREE.Matrix4()
  let lit = false
  const muzzle: Vec = [0, 0, 0], port: Vec = [0, 0, 0]
  const aim: Aim = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] }
  function readShot(shot: Shot) {
    const m = world.copy(shot.matrix)
    if (shot.cameraSpace) {
      options.camera.updateWorldMatrix(true, false)
      m.premultiply(options.camera.matrixWorld)
    }
    axis.copy(shot.ejector).applyMatrix4(m).toArray(port)
    axis.set(1, 0, 0).transformDirection(m).toArray(aim.right)
    axis.set(0, 1, 0).transformDirection(m).toArray(aim.up)
    axis.set(0, 0, -1).transformDirection(m).toArray(aim.forward)
  }
  function fire(shot: Shot) {
    if (disposed) return
    readShot(shot)
    flash.position.copy(shot.muzzle).applyMatrix4(world).toArray(muzzle)
    flash.quaternion.setFromRotationMatrix(transform.matrix.extractRotation(world))
    const size = (shot.size ?? 0.105) * (0.8 + random() * 0.45)
    star.material.map = stars[Math.floor(random() * stars.length)]
    star.rotation.z = random() * 2 * Math.PI
    star.scale.setScalar(size)
    bloom.scale.setScalar(size * 4.2)
    jet.scale.set(size * 0.55, 1, 0.06 + random() * 0.05)
    cross.scale.copy(jet.scale)
    for (const p of blast(muzzle, port, aim, random)) clouds.emit(p)
    lit = true
    age = 0
    nextWisp = SMOKE.wispEvery
  }
  function ejectCase(shot: Shot) {
    if (disposed) return
    readShot(shot)
    const body = eject(port, aim, shot.velocity ?? { x: 0, z: 0 }, random)
    cases[nextCase] = { body, landed: false }
    nextCase = (nextCase + 1) % limit.cases
  }
  function update(seconds: number) {
    if (disposed) return
    const dt = Math.min(0.1, Math.max(0, seconds))
    // Sample first, then age. Even on a slow frame there is a single peak.
    if (Number.isFinite(age)) {
      const gain = options.reducedMotion ? 0.42 : 1
      const opacity = gain * flashCurve(age)
      flash.visible = opacity > 0.01
      star.material.opacity = opacity
      bloom.material.opacity = 0.45 * opacity
      jet.material.opacity = 0.9 * opacity
      if (lit) {
        const glow = gain * glowCurve(age)
        options.events?.flash?.(flash.position, glow)
        lit = glow > 0
      }
      if (age >= nextWisp && age < SMOKE.wisp) {
        clouds.emit(wisp(muzzle, 1 - age / SMOKE.wisp, random))
        nextWisp = age + SMOKE.wispEvery
      }
      age = age >= SMOKE.wisp ? Infinity : age + dt
    }
    clouds.update(dt)
    let dirty = false
    for (let i = 0; i < cases.length; i++) {
      const slot = cases[i], c = slot.body
      if (c.resting) continue
      const floor = options.floorAt?.(...c.at) ?? 0
      const falling = c.velocity[1] < 0
      advanceCase(c, floor, dt)
      if (!slot.landed && falling && c.velocity[1] >= 0) {
        slot.landed = true
        options.events?.landed?.(...c.at)
      }
      transform.position.fromArray(c.at)
      transform.rotation.set(c.tilt, c.heading, 0, 'YXZ')
      transform.updateMatrix()
      brass.setMatrixAt(i, transform.matrix)
      dirty = true
    }
    brass.count = cases.length
    if (dirty) brass.instanceMatrix.needsUpdate = true
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    clouds.dispose()
    for (const item of [...stars, halo, flame, smoke, brass, brass.geometry, brass.material,
      plane, tongue, star.material, bloom.material, jet.material]) item.dispose()
    if (lit) options.events?.flash?.(flash.position, 0)
  }
  return { fire, eject: ejectCase, update, dispose }
}
