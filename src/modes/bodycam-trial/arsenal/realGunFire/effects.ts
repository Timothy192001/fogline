import * as THREE from 'three'
import {
  advanceCase, advancePuff, blast, BRASS, chance, eject, SMOKE,
  type Aim, type Case, type Puff, type Vec,
} from '../../discharge.ts'
import { CASES, PUFFS, profiles, type FireMotion, type Gun } from './motion.ts'
import { brassMaterial, flameMaterial, smokeMaterial } from './materials.ts'
import { caseGeometry, flameGeometry } from './models.ts'

interface Options {
  scene: THREE.Scene
  beam?: THREE.SpotLight
  floorAt(x: number, y: number, z: number, fallback: number): number
  reducedMotion: boolean
}

interface Shell {
  body: Case
  radius: number
  length: number
  floor: number
}

function smokeBatch() {
  const { material, noise } = smokeMaterial()
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const ball = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4)
  const look = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3)
  g.setAttribute('ball', ball.setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('look', look.setUsage(THREE.DynamicDrawUsage))
  const mesh = new THREE.Mesh(g, material)
  mesh.name = 'Bore and port haze'
  mesh.renderOrder = 3
  mesh.frustumCulled = false
  return { mesh, ball, look, noise }
}

export function createEffects({ scene, beam, floorAt, reducedMotion }: Options) {
  const random = chance(356)
  const brass = new THREE.InstancedMesh(caseGeometry(), brassMaterial(), CASES)
  brass.name = 'Ejected brass'
  brass.frustumCulled = false
  brass.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  brass.count = 0
  const smoke = smokeBatch()
  const flame = new THREE.Mesh(flameGeometry(), flameMaterial())
  flame.name = 'Bore flame'
  flame.renderOrder = 10
  flame.visible = brass.visible = smoke.mesh.visible = false
  scene.add(flame, brass, smoke.mesh)

  const shells: Shell[] = []
  const puffs: Puff[] = []
  const slot = new THREE.Object3D()
  slot.rotation.order = 'YXZ'
  const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3()
  const muzzle = new THREE.Vector3(), port = new THREE.Vector3()
  let next = 0, cloud = 0, heat = 0, wait = 0, hotGun: Gun | undefined

  function add(puff: Puff) {
    puffs[cloud] = puff
    cloud = (cloud + 1) % PUFFS
  }

  function drawCases(dt: number) {
    let dirty = false
    for (let i = 0; i < shells.length; i++) {
      const { body, radius, length } = shells[i]
      if (body.resting) continue
      const at = body.at
      // Sample under the case, independently of the player's subsequent steps.
      const floor = floorAt(at[0], at[1], at[2], shells[i].floor)
      shells[i].floor = floor
      advanceCase(body, floor + radius - BRASS.radius, dt)
      slot.position.fromArray(at)
      slot.rotation.set(body.tilt, body.heading, 0)
      slot.scale.set(radius / BRASS.radius, radius / BRASS.radius, length / BRASS.length)
      slot.updateMatrix()
      brass.setMatrixAt(i, slot.matrix)
      dirty = true
    }
    if (dirty) brass.instanceMatrix.needsUpdate = true
    brass.count = shells.length
    brass.visible = brass.count > 0
  }

  function drawPuffs(dt: number, glow: number) {
    let count = 0
    for (const p of puffs) {
      if (p.age >= p.life || !advancePuff(p, dt)) continue
      const t = p.age / p.life
      const radius = p.size + p.growth * (1 - Math.exp(-3.2 * t))
      const opacity = p.density * Math.min(1, p.age / 0.035) * (1 - t) ** 1.4
      smoke.ball.setXYZW(count, p.at[0], p.at[1], p.at[2], radius)
      smoke.look.setXYZ(count++, opacity, p.seed, p.age)
    }
    smoke.mesh.visible = count > 0
    if (!count) return
    smoke.mesh.geometry.instanceCount = count
    smoke.ball.needsUpdate = smoke.look.needsUpdate = true
    const u = smoke.mesh.material.uniforms
    u.muzzle.value.copy(muzzle)
    u.glow.value = glow * (reducedMotion ? 0.1 : 0.3)
    if (beam) {
      beam.getWorldPosition(u.source.value)
      beam.target.getWorldPosition(u.axis.value).sub(u.source.value).normalize()
      u.tint.value.copy(beam.color).multiplyScalar(beam.visible ? Math.min(1.3, beam.intensity / 130) : 0)
      u.cone.value = Math.cos(beam.angle)
    } else u.tint.value.setScalar(0)
  }

  return {
    muzzle, port,
    update(dt: number, pose: THREE.Quaternion, id: Gun, motion: FireMotion,
      fired: boolean, count: number, velocity: { x: number; z: number }, floor: number, scale: number) {
      const profile = profiles[id]
      if (hotGun !== id || !scale) heat = 0
      flame.visible = motion.flash > 0 && scale > 0
      if (flame.visible) {
        flame.position.copy(muzzle)
        flame.quaternion.copy(pose)
        flame.rotateZ(motion.seed * Math.PI * 2)
        flame.scale.setScalar(profile.flame * (0.84 + 0.32 * motion.seed) * scale)
        flame.material.uniforms.seed.value = motion.seed
        flame.material.uniforms.power.value = motion.flash
      }
      if (fired || count) {
        right.set(1, 0, 0).applyQuaternion(pose)
        up.set(0, 1, 0).applyQuaternion(pose)
        back.set(0, 0, -1).applyQuaternion(pose)
        const aim: Aim = { right: right.toArray(), up: up.toArray(), forward: back.toArray() }
        const origin: Vec = port.toArray()
        if (fired) {
          const gas = blast(muzzle.toArray(), origin, aim, random)
          for (let i = 0; i < gas.length; i++) {
            const p = gas[i]
            const vent = i === gas.length - 1
            p.density *= profile.gas * (vent ? 0.89 : 0.56)
            p.growth *= vent ? 0.64 : 0.53
            p.size *= 0.72
            add(p)
          }
          hotGun = id
          heat = SMOKE.wisp
          wait = 0.1
        }
        for (let i = 0; i < count; i++) {
          const body = eject(origin, aim, velocity, random)
          if (profile.action === 'cylinder') {
            body.velocity[0] *= 0.15 + random() * 0.34
            body.velocity[1] = -0.2 - random() * 0.4
            body.velocity[2] += (random() - 0.5) * 0.6
          }
          shells[next] = { body, radius: profile.radius, length: profile.length, floor }
          next = (next + 1) % CASES
        }
      }
      heat = Math.max(0, heat - dt)
      wait -= dt
      if (heat > 0 && wait <= 0) {
        wait = 0.15
        const p = puffs[cloud] ?? { at: [0,0,0], velocity: [0,0,0] } as Puff
        muzzle.toArray(p.at)
        p.velocity[0] = (random() - 0.5) * 0.13
        p.velocity[1] = 0.38 + random() * 0.24
        p.velocity[2] = (random() - 0.5) * 0.13
        p.age = 0
        p.life = 0.9
        p.seed = random()
        p.size = 0.009
        p.growth = 0.054
        p.density = 0.26 * heat / SMOKE.wisp
        add(p)
      }
      brass.material.emissiveIntensity = 0.18 + motion.glow * 4
      drawCases(dt)
      drawPuffs(dt, motion.glow)
    },
    dispose() {
      scene.remove(brass, smoke.mesh, flame)
      brass.dispose()
      smoke.noise.dispose()
      for (const m of [brass, smoke.mesh, flame]) {
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
}
