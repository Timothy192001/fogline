// The trench section's soldiers carry the same rifles and wear the same
// helmets. A chalk band lets the wearer pick them out among the infected.
import * as THREE from 'three'
import { Body } from '../../engine/body.ts'
import { setDetail, type Character } from '../../engine/character.ts'
import { poseHands, reach, turnHand } from '../../engine/hands.ts'
import { RIFLEMAN } from '../../engine/riflemanstate.ts'
import { dress } from '../../game/gear.ts'
import { buildGun } from '../../game/guns.ts'
import { flashTextures } from '../../shared/arsenal/sprites.ts'
import { create } from './infantry.ts'
import { recruit, release } from './soldier.ts'

function makeKit(steel: THREE.MeshStandardMaterial) {
  const gun = buildGun('rifle', { lite: true })
  // The rifle factory normally draws even behind the camera for first person.
  gun.root.traverse(o => { o.frustumCulled = true })
  const flashes = flashTextures()
  const helmet = steel.clone()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ink = canvas.getContext('2d')!
  ink.drawImage(steel.map!.image, 0, 0)
  ink.fillStyle = '#e8dab4dc'
  ink.fillRect(0, 102, 256, 28)
  ink.fillStyle = '#183e4ec2'
  ink.fillRect(0, 110, 256, 11)
  helmet.map = new THREE.CanvasTexture(canvas)
  helmet.map.colorSpace = THREE.SRGBColorSpace
  return { gun, flashes, helmet, users: 0 }
}

let shared: ReturnType<typeof makeKit> | undefined
const right = new THREE.Vector3(), pole = new THREE.Vector3(), grip = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const sides = ['l', 'r'] as const

export class SquadRig {
  readonly root: THREE.Group
  private readonly body: Body
  private readonly helmet: THREE.Mesh
  private readonly kit: ReturnType<typeof makeKit>
  private readonly rifle: THREE.Group
  private readonly flash: THREE.Sprite
  private elapsed = 0
  private time = 0
  private raise = 0
  private shotAge = Infinity
  private running = false
  private hitAge = Infinity

  constructor(private c: Character, private index: number, private lite: boolean) {
    this.root = c.root
    this.root.name = 'Rifleman ' + (index + 1)
    this.body = new Body(c)
    this.helmet = dress(c, { helmet: true })[0] as THREE.Mesh
    this.kit = shared ??= makeKit(this.helmet.material as THREE.MeshStandardMaterial)
    this.kit.users++
    this.helmet.material = this.kit.helmet
    for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
      const mat = mesh.material as THREE.MeshStandardMaterial
      if (mat.normalMap && /outfit|skin/.test(mat.name)) mat.normalScale.multiplyScalar(/outfit/.test(mat.name) ? 2.4 : 1.5)
    }
    this.rifle = this.kit.gun.root.clone()
    this.root.add(this.rifle)
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.kit.flashes[index % this.kit.flashes.length], blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    this.flash.position.copy(this.kit.gun.muzzle)
    this.flash.visible = false
    this.rifle.add(this.flash)
  }

  fire() {
    this.shotAge = 0
    this.flash.material.rotation = this.time * 7
  }

  struck() {
    this.hitAge = 0
  }

  pose(x: number, y: number, z: number, yaw: number, speed: number, dt: number, aiming: boolean,
    lens?: THREE.Vector3, pitch = -0.055) {
    const { body, root, rifle, flash, kit } = this
    root.position.set(x, y, z)
    root.rotation.y = yaw
    this.time += dt
    const duck = this.hitAge < 0.72
    const flinch = Math.sin(Math.PI * Math.min(1, this.hitAge / 0.45))
    this.hitAge += dt
    const age = this.shotAge
    this.shotAge += dt
    flash.visible = age < 0.075
    if (flash.visible) {
      const heat = Math.exp(-34 * age)
      flash.material.color.setHex(0xffda98).multiplyScalar(6 * heat)
      flash.scale.setScalar(0.22 + 0.39 * heat)
    }

    // Keep their travel smooth even when only sampling distant bones at 12 Hz.
    const distance = lens ? lens.distanceTo(root.position) : 0
    const far = distance > (this.lite ? 8 : 15)
    this.elapsed += dt
    if (far && body.current && this.elapsed < (this.lite ? 0.085 : 0.055) && !flash.visible) return
    const step = this.elapsed
    this.elapsed = 0
    setDetail(this.c, far ? 'far' : distance < (this.lite ? 2.5 : 6) ? 'high' : 'low')
    for (const strap of this.helmet.children) strap.visible = !far
    root.updateWorldMatrix(true, false)
    this.running = speed > RIFLEMAN.runAbove + (this.running ? -0.2 : 0.2)
    const moving = speed > RIFLEMAN.moving
    const clip = duck ? (moving ? 'Crouch_Walk' : 'Crouch_Idle')
      : this.running ? 'Run_Sprint' : moving ? 'Walk_Forward' : 'Idle_Combat'
    const fallback = moving ? 'Jog_Fwd_Loop' : 'Idle_Loop'
    const rate = moving ? THREE.MathUtils.clamp(speed / RIFLEMAN.clipSpeed[duck ? 'CrouchWalk' : this.running ? 'Sprint' : 'Walk']!,
      RIFLEMAN.minRate, RIFLEMAN.maxRate) : 0.94 + 0.03 * (this.index % 4)
    body.play(this.c.clips.has(clip) ? clip : fallback, 0.18, rate)
    body.update(step)

    const kick = Math.max(0, 1 - age / 0.24) ** 3
    this.raise = age < 0.24 && !duck ? 1 : THREE.MathUtils.damp(this.raise, aiming && !duck ? 1 : 0, 12, step)
    const carry = 1 - this.raise
    const breath = Math.sin(3 * this.time + this.index)
    right.set(-Math.cos(yaw), 0, Math.sin(yaw))
    // Lead with the left shoulder. The running clip alternates its lead
    // by over 70 degrees, pulling the support hand right off the rifle.
    const shoulder = body.bone('upperarm_r')!
    root.worldToLocal(shoulder.getWorldPosition(pole))
    root.worldToLocal(body.bone('upperarm_l')!.getWorldPosition(grip)).sub(pole)
    const turn = Math.atan2(grip.z, grip.x) - 0.63
    body.twist('spine_01', up, 0.45 * turn)
    body.twist('spine_02', up, 0.55 * turn)
    body.twist('spine_02', right, kick * 0.12 - this.raise * 0.08 - flinch * 0.29)
    body.twist('neck_01', up, -turn * 0.65 + Math.sin(this.time * 1.5 + this.index) * (0.025 + 0.17 * carry))

    // The rifle follows the right shoulder, then both arms fit to the stock.
    const drop = carry * (this.running ? 0.42 : 0.31)
    const angle = pitch + kick * 0.16 - drop - flinch * 0.25 + 0.012 * breath
    root.worldToLocal(shoulder.getWorldPosition(rifle.position))
    rifle.position.x += 0.095
    rifle.position.y += Math.sin(angle) * 0.51 - drop * 0.08
    rifle.position.z += Math.cos(angle) * (0.51 - kick * 0.048)
    rifle.rotation.set(angle, Math.PI, 0.08 + carry * 0.24, 'YXZ')
    rifle.updateMatrixWorld()
    for (const side of sides) {
      if (side === 'l') grip.set(-0.022, -0.06, -0.12 + 0.05 * carry)
      else grip.copy(kit.gun.gripR)
      grip.applyMatrix4(rifle.matrixWorld)
      pole.copy(right).multiplyScalar(side === 'r' ? 0.8 : -0.42).sub(up)
      reach(body, side, grip, pole)
    }
    if (distance < 6) {
      turnHand(body, 'r', grip.set(0, -0.85, -0.45).transformDirection(rifle.matrixWorld),
        pole.set(-1, 0, 0).transformDirection(rifle.matrixWorld))
      turnHand(body, 'l', grip.set(0.85, 0.55, -0.45).transformDirection(rifle.matrixWorld),
        pole.set(-0.35, 1, 0).transformDirection(rifle.matrixWorld))
      poseHands(body, step, distance, 'cradle', 'trigger')
    }
  }

  dispose() {
    this.body.mixer.stopAllAction()
    this.body.mixer.uncacheRoot(this.c.model)
    this.flash.material.dispose()
    for (const strap of this.helmet.children) {
      if (!(strap instanceof THREE.Mesh)) continue
      strap.geometry.dispose()
      strap.material.dispose()
    }
    release(this.c)
    if (--this.kit.users === 0) {
      this.kit.gun.root.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      this.kit.flashes.forEach(tex => tex.dispose())
      this.kit.helmet.map?.dispose()
      this.kit.helmet.dispose()
      shared = undefined
    }
  }
}

export async function loadSquadRig(index: number, lite: boolean) {
  const c = await recruit(create(index, 'squad', 0, 0), lite)
  return new SquadRig(c, index, lite)
}
