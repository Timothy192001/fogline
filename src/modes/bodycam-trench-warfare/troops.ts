import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loadCharacter, updateDetail, type Character } from '../../engine/character.ts'
import { Body } from '../../engine/body.ts'
import { poseHands } from '../../engine/hands.ts'
import { dress } from '../../game/gear.ts'
import { rifleReady } from '../../game/poses.ts'
import { buildGun } from '../../game/guns.ts'
import { modelOf } from '../../game/squad.ts'
import type { Man } from './assault.ts'

// Bake the WW1 lightweight rifle's static parts together once for the pool.
export function serviceRifle() {
  const gun = buildGun('rifle', { lite: true })
  gun.parts.clip.visible = false
  gun.root.updateMatrixWorld(true)
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  gun.root.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(o.matrixWorld)
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key)
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    if (!parts.has(o.material)) parts.set(o.material, [])
    parts.get(o.material)!.push(g)
  })
  const root = new THREE.Group()
  for (const [mat, gs] of parts) root.add(new THREE.Mesh(mergeGeometries(gs)!, mat))
  return root
}

function release(c: Character) {
  c.root.removeFromParent()
  c.root.traverse(o => {
    if (o instanceof THREE.SkinnedMesh) {
      o.skeleton.dispose()
      o.material.dispose()
    } else if (o instanceof THREE.Mesh && !o.userData.helmet) {
      o.geometry.dispose()
      o.material.dispose()
    }
  })
}

const forward = new THREE.Vector3(0, 0, -1)
export async function recruit(m: Man, rifle: THREE.Group, scene: THREE.Scene, disposed: () => boolean) {
  const index = [1, 2, 5][m.id % 3]
  const c = await loadCharacter(modelOf(index), { lod: true }).catch(() => loadCharacter(modelOf(0), { lod: true }))
  dress(c, m.enemy ? { cap: true } : { helmet: true })
  await c.detail.loaded
  if (disposed()) { release(c); return }
  if (m.enemy) {
    for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
      const material = mesh.material as THREE.MeshStandardMaterial
      if (!/skin|eyes|hair/.test(material.name)) material.color.multiply(new THREE.Color(0x8ca2b3))
    }
  }
  const body = new Body(c)
  const gun = rifle.clone()
  const dir = new THREE.Vector3(), right = new THREE.Vector3(), elbow = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const { root } = c
  root.visible = gun.visible = false
  scene.add(root, gun)
  let kick = 0
  return {
    fire() { kick = 1 },
    step(dt: number, camera: THREE.Camera) {
      if (!m.hp && !root.visible) return
      root.visible = true
      root.position.copy(m)
      const running = m.stage === 'cross', climbing = m.stage === 'climb'
      const looking = !!m.aim && m.hp > 0 && !climbing
      const yaw = looking && m.aim ? Math.atan2(m.aim.x - m.x, m.aim.z - m.z) : m.enemy ? Math.PI / 2 : -Math.PI / 2
      if (m.hp) {
        const turn = yaw - m.heading
        m.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-11 * dt))
      }
      root.rotation.y = m.heading
      root.updateMatrixWorld(true)
      updateDetail(c, camera, 5, 17)
      if (!m.hp) {
        if (body.current !== 'Death01') body.playOnce('Death01', 0.12)
        body.update(dt)
        gun.visible = false
        return
      }
      const clip = running ? 'Jog_Fwd_Loop' : climbing ? 'Walk_Loop' : m.stage === 'drop' ? 'Jump_Loop' : 'Idle_Loop'
      body.play(clip, 0.16, climbing ? 1.35 : 1)
      body.update(dt)
      kick = Math.max(0, kick - dt * 4)
      const s = Math.sin(m.heading), z = Math.cos(m.heading)
      axis.set(z, 0, -s)
      body.twist('spine_02', axis, climbing ? 0.46 : 0.1 - 0.16 * kick)
      const slope = looking && m.aim
        ? (m.aim.y - m.y) / Math.max(1, Math.hypot(m.aim.x - m.x, m.aim.z - m.z))
        : running ? -0.32 : -0.54
      dir.set(s, slope + kick * 0.12, z).normalize()
      rifleReady(body, dir, looking ? 1 : 0.5)
      body.bone('hand_r')?.getWorldPosition(right)
      if (climbing) {
        dir.set(s, 0.9 + Math.sin(m.clock * 10) * 0.6, z)
        body.aim('upperarm_l', 'lowerarm_l', dir, 1)
        body.aim('lowerarm_l', 'hand_l', dir, 1)
        dir.set(s, 1.6, z).normalize()
      } else {
        // Keep the stock on the firing line through a running stride.
        // Bring the support hand to the fore-end from the posed elbow.
        body.bone('lowerarm_l')?.getWorldPosition(elbow)
        axis.copy(right).addScaledVector(dir, 0.31).sub(elbow)
        body.aim('lowerarm_l', 'hand_l', axis)
      }
      poseHands(body, dt, root.position.distanceTo(camera.position), 'grip', 'trigger')
      gun.position.copy(right).addScaledVector(dir, -0.08)
      gun.quaternion.setFromUnitVectors(forward, dir)
      gun.visible = true
    },
    dispose() {
      gun.removeFromParent()
      body.mixer.stopAllAction()
      body.mixer.uncacheRoot(c.model)
      release(c)
    },
  }
}
