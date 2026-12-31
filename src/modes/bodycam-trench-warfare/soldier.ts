// The trench game's skinned men and kit, using its fitted combat and
// locomotion clips. Keep a rifle and skeleton for the lifetime of each slot.
import * as THREE from 'three'
import { Body } from '../../engine/body.ts'
import { loadCharacter, setDetail, type Character } from '../../engine/character.ts'
import { poseHands } from '../../engine/hands.ts'
import { Ragdoll, RAGDOLL } from '../../engine/ragdoll.ts'
import { movesUrl } from '../../engine/wwmoves.ts'
import { dress } from '../../game/gear.ts'
import type { GunModel } from '../../game/guns.ts'
import { rifleReady } from '../../game/poses.ts'
import { localX } from './assault.ts'
import { chest, type Man } from './infantry.ts'

export function release(c: Character) {
  // The GLTF cache owns geometry and maps, the copy owns materials and bones.
  const skeletons = new Set<THREE.Skeleton>()
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    skeletons.add(mesh.skeleton)
    ;(mesh.material as THREE.Material).dispose()
  }
  for (const s of skeletons) s.dispose()
  c.root.removeFromParent()
}

export async function recruit(m: Man, lite: boolean) {
  const model = lite ? 'rb_soldier' : ['rb_soldier', 'rb_soldier_2', 'rb_soldier_3'][m.id % 3]
  const opts = { lod: true, moves: movesUrl() }
  const c = await loadCharacter('models/' + model + '.json', opts)
    .catch(() => loadCharacter('models/soldier_1.json', opts))
  await c.detail.loaded
  return c
}

const up = new THREE.Vector3(0, 1, 0)
const arm = new THREE.Vector3(), elbow = new THREE.Vector3(), hand = new THREE.Vector3()
const axis = new THREE.Vector3(), pole = new THREE.Vector3()

// Solve the triangle from a moving shoulder to a fixed point on the stock.
// Preserve the roll from the underlying clip and take the elbow out and down.
function grip(body: Body, side: 'r' | 'l', target: THREE.Vector3, right: THREE.Vector3) {
  const upper = 'upperarm_' + side, lower = 'lowerarm_' + side, wrist = 'hand_' + side
  const a = body.bone(upper), b = body.bone(lower), c = body.bone(wrist)
  if (!a || !b || !c) return
  a.getWorldPosition(arm)
  b.getWorldPosition(elbow)
  c.getWorldPosition(hand)
  const l = arm.distanceTo(elbow), r = elbow.distanceTo(hand)
  const d = THREE.MathUtils.clamp(arm.distanceTo(target), Math.abs(l - r) + 0.001, l + r - 0.001)
  axis.subVectors(target, arm).normalize()
  pole.copy(right).multiplyScalar(side === 'r' ? 0.8 : -0.42).sub(up)
  pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  const along = (l * l + d * d - r * r) / (2 * d)
  elbow.copy(axis).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, l * l - along * along)))
  body.aim(upper, lower, elbow)
  body.aim(lower, wrist, axis.multiplyScalar(d).sub(elbow))
}

export function rigSoldier(c: Character, man: Man, gun: GunModel, lite: boolean, physics: boolean, ground: (x: number, z: number) => number) {
  const ally = man.role === 'squad'
  const [helmet] = dress(c, { helmet: true })
  if (!ally) {
    // A different silhouette at the skyline, field grey against brown wool.
    helmet?.scale.multiply(new THREE.Vector3(0.91, 1.32, 0.91))
    for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
      const mat = mesh.material as THREE.MeshStandardMaterial
      if (mat.name.includes('outfit')) mat.color.setHex(0x98afbd)
    }
  }
  // Daylight is mostly soft sky fill, so the uniforms' sewn seams, pockets and
  // cloth folds barely shade and the men read as smooth clay. Let that relief
  // catch the light harder, for this mode's soldiers only.
  for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (mat.normalMap && /outfit|skin/.test(mat.name)) mat.normalScale.multiplyScalar(/outfit/.test(mat.name) ? 2.4 : 1.5)
  }
  const body = new Body(c)
  const rag = new Ragdoll(c, ground)
  const rifle = gun.root.clone()
  const group = new THREE.Group()
  group.name = (ally ? 'Section ' : 'Infantry ') + man.id
  group.add(c.root, rifle)
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), goal = new THREE.Vector3()
  const muzzle = new THREE.Vector3()
  const next = new THREE.Vector3()
  let elapsed = 0, dead = false, stride = 0

  function update(dt: number, eye: THREE.Vector3) {
    const m = man
    const dist = Math.hypot(m.x - eye.x, m.z - eye.z)
    const fallen = m.stage === 'fallen'
    // Down on the boards, the earthen wall hides the entire opposing line.
    group.visible = m.stage !== 'reserve' && !(eye.y < 1.98 && Math.abs(m.x - eye.x + localX(eye.x)) > 3.2)
      && !(fallen && m.age > 12)
    if (!group.visible && !fallen && !dead) return false
    elapsed += dt
    if (fallen !== dead) {
      dead = fallen
      if (dead) body.playOnce('Death01', 0.08)
      else { rag.reset(); body.play('Idle_Loop', 0) }
    }
    if (fallen && m.age > 4 && !rag.running) return false
    const far = dist > (lite ? 8 : 14)
    if (far && elapsed < (lite ? 0.085 : 0.055) && !m.kick && !fallen) return false
    dt = Math.min(elapsed, 0.15)
    elapsed = 0
    setDetail(c, far ? 'far' : dist < (lite ? 3 : 6) ? 'high' : 'low')
    const running = m.stage === 'rush' || m.stage === 'cross' || m.stage === 'climb' || m.stage === 'drop'
    c.root.position.set(m.x, m.y, m.z)
    c.root.rotation.y = m.yaw
    c.root.updateMatrixWorld()
    if (fallen) {
      if (!rag.used) {
        body.update(dt)
        if (physics && m.age > 0.2 && m.age < 0.45) {
          // The engine's switch defaults off. Scope it to this start only.
          const before = RAGDOLL.on
          try {
            RAGDOLL.on = true
            rag.start(goal.set(ally ? 1.3 : -1.3, 0.2, Math.sin(m.id) * 0.5))
          } finally { RAGDOLL.on = before }
        }
      }
      if (rag.running) rag.update(dt)
      rifle.position.y = Math.max(m.y + 0.045, rifle.position.y - dt * 7 * m.age)
      rifle.rotation.z += dt * 4 * (m.age < 0.4 ? 1 : 0)
      return false
    }
    const clip = running ? 'Run_Sprint' : m.duck > 0.42 ? 'Crouch_Idle' : 'Idle_Combat'
    body.play(c.clips.has(clip) ? clip : running ? 'Jog_Fwd_Loop' : 'Idle_Loop', 0.18,
      running ? Math.max(0.6, m.speed / 5.7) : 0.94 + 0.03 * (m.id % 4))
    body.update(dt)
    const kick = (m.kick / 0.22) ** 3
    const flinch = Math.sin(m.flinch / 0.42 * Math.PI)
    forward.set(Math.sin(m.yaw), 0, Math.cos(m.yaw))
    right.crossVectors(forward, up)
    body.twist('spine_02', right, kick * 0.12 - flinch * 0.29 - (running ? 0 : 0.08))
    body.twist('neck_01', up, flinch * 0.2 + Math.sin(m.age * 2 + m.id) * (m.target ? 0.035 : 0.17))
    const target = m.target === 'player' ? eye : m.target && chest(m.target)
    const pitch = target ? Math.atan2(target.y - chest(m).y, Math.hypot(target.x - m.x, target.z - m.z)) : -0.07
    const working = m.reload > 0 ? 1 : Math.sin(Math.PI * Math.min(1, m.cooldown / 2.8)) * m.duck
    const drop = running ? 0.46 : 0.32 * m.duck + 0.24 * working
    // Tuck the butt in and cant the barrel up to clear the revetment
    // while working the bolt or dropping behind the sandbags.
    const port = !running && (m.stage === 'line' || m.stage === 'ready') ? m.duck : 0
    forward.y = pitch + kick * 0.16 - drop + port * 2.8 + 0.012 * Math.sin(3 * m.age + m.id)
    forward.normalize()
    rifleReady(body, forward, 1 - drop)
    const shoulder = body.bone('upperarm_r')!
    shoulder.getWorldPosition(rifle.position)
    rifle.position.addScaledVector(forward, 0.32 - kick * 0.062 - port * 0.19).addScaledVector(right, -0.069)
    rifle.position.y -= 0.034 + drop * 0.19
    next.copy(rifle.position).add(forward)
    rifle.lookAt(next) // Object3D faces along +Z, rifle bore along -Z
    rifle.rotateY(Math.PI)
    rifle.rotateZ(0.08 + working * 0.58 + (running ? 0.24 : 0))
    rifle.updateMatrixWorld()
    if (!far || !lite) {
      grip(body, 'l', goal.copy(gun.gripL).applyMatrix4(rifle.matrixWorld), right)
      goal.copy(gun.gripR).applyMatrix4(rifle.matrixWorld)
      goal.y += working * (0.08 + 0.07 * Math.sin(m.age * 8))
      grip(body, 'r', goal, right)
      if (dist < 6) poseHands(body, dt, dist, 'grip', working > 0.6 ? 'loose' : 'trigger')
    }
    muzzle.copy(gun.muzzle).applyMatrix4(rifle.matrixWorld)
    if (physics) rag.track(dt)
    stride += dt * m.speed
    if (stride > 1.45) { stride %= 1.45; return dist < 10 }
    return false
  }

  return {
    group, muzzle, update,
    dispose() {
      rag.reset()
      body.mixer.stopAllAction()
      body.mixer.uncacheRoot(c.model)
      group.removeFromParent()
      helmet?.children.forEach(o => {
        const strap = o as THREE.Mesh
        strap.geometry.dispose()
        ;(strap.material as THREE.Material).dispose()
      })
      release(c)
    },
  }
}
