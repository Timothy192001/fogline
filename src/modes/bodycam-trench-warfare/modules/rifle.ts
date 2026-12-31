// The period service rifle in the wearer's hands, seen from the chest camera.
//
// Reused, not rebuilt:
//  - the model is the WW1 trench game's own bolt-action rifle (src/game/guns.ts),
//  - its wear, weighted shoulder recoil and on-gun muzzle flash are the trench
//    arsenal's (src/game/trenchArsenal), with the rifle's registered profile,
//  - smoke and the spent cases thrown into the world are the shared arsenal's
//    effects (src/shared/arsenal), landing on the duckboards and in the mud,
//  - the knitted gloves and serge sleeves are the Bodycam Trial's procedural
//    hands and cloth (src/modes/bodycam-trial/weaponModel.ts), re-dyed.
// New here: the hip carry and pointed hold for a chest camera (hold.ts), the
// bolt and charger choreography (rifleAction.ts), and where the rounds land.
import * as THREE from 'three'
import { buildGun, caseGeometry, gunMats, type GunModel } from '../../../game/guns.ts'
import '../../../game/trenchArsenal/guns/rifle.ts' // registers the rifle's base profile
import { trenchGuns } from '../../../game/trenchArsenal/registry.ts'
import { ROLES, type Role } from '../../../game/trenchArsenal/profiles.ts'
import { ShoulderRecoil } from '../../../game/trenchArsenal/recoil.ts'
import { createMuzzleFlash } from '../../../game/trenchArsenal/flash.ts'
import { quality as toQuality, wearTile } from '../../../game/trenchArsenal/surface.ts'
import { createEffects, rng } from '../../../shared/arsenal/index.ts'
import { buildHand, buildSleeve, createKit, createLook, type Hand, type Kit, type Sleeve, type ViewmodelLook } from '../../bodycam-trial/weaponModel.ts'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { firstHit } from '../infantry.ts'
import { HOLD, Hold, scatter, spread } from '../hold.ts'
import { clearance, floorAt, inTrench, TRENCH } from '../layout.ts'

export const IMPACT_EVENT = 'bodycam-trench:impact'
export const ACTION_EVENT = 'bodycam-trench:action'
/** Each round that leaves the barrel, before it strikes the world: a listener
 * whose target is nearer than `distance` takes it by setting `struck`. */
export const ROUND_EVENT = 'bodycam-trench:round'
export interface Round {
  from: [number, number, number]
  /** Unit direction. */
  way: [number, number, number]
  /** To the first solid surface it would strike (m), or the ray's reach. */
  distance: number
  struck: boolean
}
/** Groups whose meshes stop a round. */
const SOLID_WORLDS = ['Trench segment', 'Trench blockout', 'No-man\'s-land']

/** Knitted wool gloves (comforts from home), a leather palm patch, khaki serge. */
const DYE = { glove: 0x5a5242, patch: 0x2c2218, sleeve: 0x4b4430 }

/** Hand placements in rifle space (barrel along -z): the wrist, where the
 * fingers point, and which way the back of the hand faces. */
const GRIP = {
  /** Left hand under the fore-end, palm up, fingers round its right side. */
  left: { at: [-0.052, -0.062, -0.255], fingers: [1, 0.35, -0.3], back: [-0.45, -1, 0.05], curl: 0.62, thumb: 0.35 },
  /** Right hand round the wrist of the stock, finger by the trigger. */
  right: { at: [0.062, 0.006, 0.122], fingers: [-0.25, -1, -0.45], back: [1, 0.25, 0.1], curl: 0.7, thumb: 0.55 },
  /** Pinching the bolt knob (offset from the knob). */
  bolt: { at: [0.035, 0.012, 0.055], fingers: [-0.55, -0.35, -1], back: [0.45, 1, -0.1], curl: 0.55, thumb: 0.65 },
  /** Thumb on the charger, pressing the rounds down (offset from the charger). */
  charger: { at: [-0.04, 0.085, 0.05], fingers: [0.55, -0.35, -0.75], back: [-0.2, 0.9, 0.35], curl: 0.4, thumb: 0.1 },
} as const

/** Where the elbows sit relative to the wrists in camera space (unit-ish), and forearm length. */
const ELBOW = { left: [-0.35, -0.75, 0.45], right: [0.55, -0.55, 0.6], forearm: 0.27 } as const

/** View-model lift: the rifle sits centimetres from the lens, outside most of
 * the lamp light. A soft fill from whatever the beam lights keeps its wood and
 * steel readable, and the muzzle flash lights it up, as the Trial's kit does. */
function liftForLens(m: THREE.MeshStandardMaterial, look: ViewmodelLook) {
  m.fog = false
  m.onBeforeCompile = shader => {
    shader.uniforms.vmFill = look.fill
    shader.uniforms.vmFillDir = look.fillDir
    shader.uniforms.vmGlow = look.glow
    shader.uniforms.vmGlowPos = look.glowPos
    shader.uniforms.vmGlowColor = look.glowColor
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 vmFill, vmFillDir, vmGlowPos, vmGlowColor;
        uniform float vmGlow;
        // The chest lamp and the muzzle light are centimetres from the rifle:
        // their raw falloff would burn it white. It takes their spill as fill.
        float vmFar(vec3 lightPos) { return smoothstep(0.45, 0.9, length(lightPos)); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
      .replace('getPointLightInfo( pointLight, geometryPosition, directLight );',
        'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color *= vmFar( pointLight.position );')
      .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );',
        'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= vmFar( spotLight.position );')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          float wrap = 0.5 + 0.5 * dot(normal, vmFillDir);
          reflectedLight.indirectDiffuse += material.diffuseColor * vmFill * (0.05 + 0.55 * wrap * wrap);
          reflectedLight.indirectSpecular += material.specularColor * vmFill * 0.5 * wrap * wrap;
          vec3 toFlash = vmGlowPos + vViewPosition;
          float d = length(toFlash);
          float facing = 0.25 + 0.75 * max(dot(normal, toFlash / max(d, 1e-4)), 0.0);
          vec3 flash = vmGlowColor * vmGlow * facing / (1.0 + 30.0 * d * d);
          reflectedLight.directDiffuse += material.diffuseColor * flash;
          reflectedLight.directSpecular += material.specularColor * flash * 0.6;
        }`)
  }
  m.customProgramCacheKey = () => 'bodycam-trench-rifle-v2'
}

const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2])

/** A hand's matrix from its wrist, finger direction and back-of-hand direction. */
function handBasis(out: THREE.Matrix4, at: THREE.Vector3, fingers: THREE.Vector3, back: THREE.Vector3) {
  const z = fingers.clone().normalize().negate()
  const y = back.clone().addScaledVector(z, -back.dot(z)).normalize()
  const x = new THREE.Vector3().crossVectors(y, z)
  return out.makeBasis(x, y, z).setPosition(at)
}

interface Impact { at: THREE.Vector3; v: THREE.Vector3; age: number; life: number; spin: number; size: number }

function createRifle(ctx: TrenchContext) {
  const { camera, scene, settings } = ctx
  const q = toQuality(settings.quality)
  const random = rng(1916)
  const profile = trenchGuns.profile('rifle')
  if (!profile) throw new Error('The trench arsenal has no rifle profile')

  // ---- the hands and the rifle, in a rig carried by the camera
  const look = createLook()
  look.fill.value.setRGB(0.42, 0.4, 0.37)
  const kit: Kit = createKit(look)
  kit.glove.color.setHex(DYE.glove)
  kit.armour.color.setHex(DYE.patch)
  kit.sleeve.color.setHex(DYE.sleeve)

  const rig = new THREE.Group()
  rig.name = 'Rifle rig'
  const rifle = new THREE.Group()
  rifle.rotation.order = 'YXZ'
  rig.add(rifle)
  const model: GunModel = buildGun('rifle')
  rifle.add(model.root)

  // Lay the trench arsenal's wear over a private copy of each stock material.
  const textures: THREE.Texture[] = []
  const owned: THREE.Material[] = []
  const stock = gunMats() as unknown as Record<string, THREE.Material>
  const roleOf = new Map<THREE.Material, Role>()
  for (const role of ROLES) roleOf.set(stock[role], role)
  const copies = new Map<THREE.Material, THREE.Material>()
  function copyOf(m: THREE.Material): THREE.Material {
    let c = copies.get(m)
    if (c) return c
    if (!(m instanceof THREE.MeshStandardMaterial)) { copies.set(m, m); return m }
    const mine = m.clone()
    const role = roleOf.get(m)
    const wear = role && profile!.wear[role]
    if (wear) {
      const tile = wearTile(wear, q, m)
      const relief = new THREE.DataTexture(tile.surface as Uint8Array<ArrayBuffer>, tile.side, tile.side)
      relief.wrapS = relief.wrapT = THREE.RepeatWrapping
      relief.minFilter = THREE.LinearMipmapLinearFilter
      relief.magFilter = THREE.LinearFilter
      relief.generateMipmaps = true
      relief.repeat.set(wear.repeat[0], wear.repeat[1])
      if (wear.turn) { relief.center.set(0.5, 0.5); relief.rotation = Math.PI / 2 }
      relief.needsUpdate = true
      mine.roughnessMap = relief
      mine.bumpMap = relief
      mine.bumpScale = wear.bump
      if (tile.metal) mine.metalnessMap = relief
      mine.roughness = tile.roughness
      mine.metalness = tile.metalness
      textures.push(relief)
    }
    liftForLens(mine, look)
    owned.push(mine)
    copies.set(m, mine)
    return mine
  }
  model.root.traverse(o => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    if (!Array.isArray(mesh.material)) mesh.material = copyOf(mesh.material)
    mesh.castShadow = mesh.receiveShadow = false
  })

  const left: Hand = buildHand(kit, 1, true, GRIP.left.curl, GRIP.left.thumb)
  const right: Hand = buildHand(kit, -1, true, GRIP.right.curl, GRIP.right.thumb)
  rifle.add(left.root, right.root)
  for (const h of [left, right]) h.root.matrixAutoUpdate = false
  const sleeves: Sleeve[] = [buildSleeve(kit), buildSleeve(kit)]
  rig.add(...sleeves.map(s => s.mesh))
  rig.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false })
  camera.add(rig)

  // ---- report: the trench arsenal's flash on the gun, the shared smoke and brass in the world
  const flash = createMuzzleFlash(rng(37), ctx.reducedMotion)
  const shoulder = new ShoulderRecoil(31)
  const effects = createEffects({
    scene, camera, quality: q, reducedMotion: ctx.reducedMotion, seed: 43,
    floorAt: (x, _y, z) => floorAt(x, z),
    events: {
      flash(position, glow) {
        look.glow.value = glow * 2.2
        look.glowPos.value.copy(position).applyMatrix4(camera.matrixWorldInverse)
      },
      landed(x, y, z) {
        dispatchEvent(new CustomEvent(ACTION_EVENT, { detail: { beat: 'brass', x, y, z } }))
      },
    },
  })
  // Rifle brass, not pistol brass: swap the shared case for the trench game's bottle-necked one.
  scene.getObjectByName('Gun effects')?.traverse(o => {
    const brass = o as THREE.InstancedMesh
    if (!brass.isInstancedMesh || !(brass.material instanceof THREE.MeshStandardMaterial)) return
    const shared = brass.geometry
    brass.geometry = caseGeometry(true)
    shared.dispose()
  })

  // ---- where the rounds go: a ray down the barrel, a spurt of earth where it lands
  const ray = new THREE.Raycaster()
  ray.far = 120
  const debris = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.012), new THREE.MeshStandardMaterial({ color: 0x3a2f24, roughness: 1 }), 120)
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  debris.count = 0
  debris.frustumCulled = false
  debris.name = 'Bullet strike earth'
  scene.add(debris)
  const impacts: Impact[] = []
  let nextImpact = 0

  const hold = new Hold()
  const muzzle = new THREE.Vector3(), forward = new THREE.Vector3(), eye = new THREE.Vector3()
  const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4()
  const knob = new THREE.Vector3(), chargerAt = new THREE.Vector3()
  const place = new THREE.Object3D()
  const wrist = { at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3() }
  const elbow = new THREE.Vector3()
  const grips = {
    left: handBasis(new THREE.Matrix4(), v(GRIP.left.at), v(GRIP.left.fingers), v(GRIP.left.back)),
    right: handBasis(new THREE.Matrix4(), v(GRIP.right.at), v(GRIP.right.fingers), v(GRIP.right.back)),
  }
  const blendA = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }
  const blendB = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }
  const P = model.parts

  function blend(out: THREE.Matrix4, a: THREE.Matrix4, b: THREE.Matrix4, t: number) {
    a.decompose(blendA.p, blendA.q, blendA.s)
    b.decompose(blendB.p, blendB.q, blendB.s)
    blendA.p.lerp(blendB.p, t)
    blendA.q.slerp(blendB.q, t)
    return out.compose(blendA.p, blendA.q, blendA.s.set(1, 1, 1))
  }

  function poseHands(s: TrenchState) {
    const f = s.rifle.frame
    // The bolt: handle turns up, then the bolt slides back (trench game's travel).
    P.handle.rotation.z = f.lift * 1.1
    P.bolt.position.z = -0.02 + f.travel * 0.085
    P.bolt.updateMatrixWorld(true)
    // Right hand: from the stock to the knob and back.
    knob.setFromMatrixPosition(P.handle.children[1].matrixWorld)
    m4.copy(rifle.matrixWorld).invert()
    knob.applyMatrix4(m4)
    const onBolt = handBasis(m5, knob.clone().add(v(GRIP.bolt.at)), v(GRIP.bolt.fingers), v(GRIP.bolt.back))
    blend(right.root.matrix, grips.right, onBolt, f.toBolt)
    right.pose(GRIP.right.curl + (GRIP.bolt.curl - GRIP.right.curl) * f.toBolt,
      GRIP.right.thumb + (GRIP.bolt.thumb - GRIP.right.thumb) * f.toBolt,
      f.toBolt > 0.5 ? 0.6 : 0.25 + 0.55 * f.trigger)
    // The charger rides from below the frame up into the guides over the boltway.
    const clip = P.clip
    clip.visible = f.chargerVisible
    if (f.chargerVisible) {
      const seat = chargerAt.set(0, 0.03, -0.04)
      clip.position.set(seat.x - (1 - f.charger) * 0.16, seat.y + (1 - f.charger) * 0.05 - f.strip * 0.02, seat.z + (1 - f.charger) * 0.08)
      clip.rotation.set(0, 0, (1 - f.charger) * 0.6)
    }
    const onCharger = handBasis(m5, clip.position.clone().add(v(GRIP.charger.at)), v(GRIP.charger.fingers), v(GRIP.charger.back))
    blend(left.root.matrix, grips.left, onCharger, f.toCharger)
    left.pose(GRIP.left.curl + (GRIP.charger.curl - GRIP.left.curl) * f.toCharger,
      GRIP.left.thumb + (GRIP.charger.thumb - GRIP.left.thumb) * f.toCharger)
    left.root.matrixWorldNeedsUpdate = right.root.matrixWorldNeedsUpdate = true
  }

  function laySleeve(sleeve: Sleeve, hand: Hand, bias: readonly number[]) {
    // The glove's own axes in rig space, from a little way up its cuff.
    m4.multiplyMatrices(rifle.matrix, hand.root.matrix).extractBasis(wrist.right, wrist.up, wrist.back)
    wrist.at.set(0, -0.002, 0.014).applyMatrix4(m4)
    elbow.copy(wrist.back).add(v(bias)).normalize().multiplyScalar(ELBOW.forearm).add(wrist.at)
    sleeve.lay(wrist, elbow)
  }

  function strike(point: THREE.Vector3, normal: THREE.Vector3, kind: string) {
    const n = 10
    for (let i = 0; i < n; i++) {
      const slot = impacts[nextImpact] ?? (impacts[nextImpact] = { at: new THREE.Vector3(), v: new THREE.Vector3(), age: 9, life: 1, spin: 0, size: 1 })
      nextImpact = (nextImpact + 1) % debris.instanceMatrix.count
      slot.at.copy(point).addScaledVector(normal, 0.02)
      slot.v.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.6).addScaledVector(normal, 1.6 + random() * 2.2)
      slot.v.y += 1.2 + random()
      slot.age = 0
      slot.life = 0.5 + random() * 0.6
      slot.spin = random() * 20
      slot.size = 0.5 + random() * 1.4
    }
    dispatchEvent(new CustomEvent(IMPACT_EVENT, { detail: { x: point.x, y: point.y, z: point.z, kind } }))
  }

  function fire(s: TrenchState) {
    rifle.updateMatrixWorld(true)
    shoulder.fire(profile!.recoil, hold.aim * 0.6, 1)
    flash.fire(model.root, model.muzzle, profile!.flash?.size ?? 0.24)
    // A bolt action is shut when it fires: all the smoke leaves the muzzle.
    effects.fire({ matrix: model.root.matrixWorld, muzzle: model.muzzle, ejector: model.muzzle, size: 0 })
    // Down the barrel, from the muzzle unless it is in the wall (then from the chest).
    muzzle.copy(model.muzzle).applyMatrix4(model.root.matrixWorld)
    forward.set(0, 0, -1).transformDirection(model.root.matrixWorld)
    camera.getWorldPosition(eye)
    const from = inTrench(muzzle.x, muzzle.z) && muzzle.y < TRENCH.parapet ? muzzle : eye
    const cone = spread(hold.aim, s.player.speed)
    const off = scatter(cone, random(), random())
    forward.applyAxisAngle(new THREE.Vector3(0, 1, 0), off.yaw)
    const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    if (side.lengthSq() > 0) forward.applyAxisAngle(side, off.pitch)
    ray.set(from, forward.normalize())
    // Only solid surfaces stop a round: not the lamp's haze, the dust or the sky.
    const worlds = SOLID_WORLDS.map(name => scene.getObjectByName(name)).filter((o): o is THREE.Object3D => !!o && o.visible)
    const hit = ray.intersectObjects(worlds, true).find(h => {
      const mesh = h.object as THREE.Mesh
      return mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial
    })
    // The firing line's men (modules/infantry.ts) and the day's own (modules/troops.ts):
    // whoever is nearest along the round takes it, before the ground behind him.
    const section = s.infantry
    const contact = section ? firstHit(section.men, from, ray.ray.direction, hit?.distance ?? ray.far) : undefined
    const round: Round = { from: from.toArray(), way: forward.toArray(), distance: contact?.distance ?? hit?.distance ?? ray.far, struck: false }
    dispatchEvent(new CustomEvent(ROUND_EVENT, { detail: round }))
    if (round.struck) return
    if (section && contact) {
      // Friendly bodies stop fire. Never throw dirt from a soldier or a wall behind him.
      const { man, distance } = contact
      const point = ray.ray.at(distance, new THREE.Vector3())
      if (man.role !== 'squad') section.hurt(man, point.y < man.y + 0.78 - man.duck * 0.3 ? 60 : 110)
      dispatchEvent(new CustomEvent(IMPACT_EVENT, { detail: { x: point.x, y: point.y, z: point.z, kind: 'cloth' } }))
      return
    }
    if (hit) {
      const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : forward.clone().negate()
      strike(hit.point, normal, hit.object.name)
    }
  }

  function step(dt: number, s: TrenchState) {
    const f = s.rifle.frame
    for (const beat of s.rifle.events) {
      if (beat === 'eject' || beat === 'eject_live') {
        rifle.updateMatrixWorld(true)
        effects.eject({ matrix: model.root.matrixWorld, muzzle: model.muzzle, ejector: model.ejector, velocity: { x: s.player.velocity.x, z: s.player.velocity.z } })
      }
    }
    camera.getWorldPosition(eye)
    // On the step the rifle rests braced on the bags; out of the trench nothing
    // is close in front of the muzzle; in it, the walls bring it up to the port.
    const zone = s.player.zone
    const braced = zone === 'step'
    const room = braced ? 2 : zone === 'trench' ? clearance(eye.x, eye.z, -Math.sin(s.player.yaw), -Math.cos(s.player.yaw)) : HOLD.reach + 0.5
    const p = hold.step(dt, {
      time: s.time, aiming: s.player.aiming || braced, speed: s.player.speed, stride: s.player.stride,
      yaw: s.player.yaw, pitch: s.player.pitch, clearance: room,
      working: f.working, reloading: f.reloading, reducedMotion: ctx.reducedMotion,
    })
    const r = shoulder.step(dt)
    // A hip-held rifle bucks: the shove drives it back past the hip, the flip lifts the muzzle.
    rifle.position.set(p.x + r.x, p.y + r.y, p.z + r.z * 0.8)
    rifle.rotation.set(p.pitch + r.pitch * 0.75, p.yaw + r.yaw - (braced ? 0.08 * hold.aim : 0), p.roll + r.roll)
    rifle.updateMatrix()
    rig.updateMatrixWorld(true)
    poseHands(s)
    rifle.updateMatrixWorld(true)
    laySleeve(sleeves[0], left, ELBOW.left)
    laySleeve(sleeves[1], right, ELBOW.right)
    // Down for good, the rifle falls out of his hands and out of the picture.
    rig.visible = !s.dark && s.player.hurt < 1

    flash.update(dt)
    effects.update(dt)
    // Earth thrown up by the strikes, falling back.
    let n = 0
    for (const d of impacts) {
      if (d.age >= d.life) continue
      d.age += dt
      d.v.y -= 9.8 * dt
      d.at.addScaledVector(d.v, dt)
      const k = 1 - d.age / d.life
      place.position.copy(d.at)
      place.rotation.set(d.spin * d.age, d.spin * 0.7 * d.age, 0)
      place.scale.setScalar(d.size * Math.max(0.05, k))
      place.updateMatrix()
      debris.setMatrixAt(n++, place.matrix)
    }
    debris.count = n
    if (n) debris.instanceMatrix.needsUpdate = true
  }

  return {
    hold,
    fire,
    step,
    dispose() {
      camera.remove(rig)
      flash.dispose()
      effects.dispose()
      scene.remove(debris)
      debris.geometry.dispose()
      ;(debris.material as THREE.Material).dispose()
      debris.dispose()
      model.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
      for (const h of [left, right]) h.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
      for (const s of sleeves) s.mesh.geometry.dispose()
      for (const m of owned) m.dispose()
      for (const t of textures) t.dispose()
      for (const m of [kit.glove, kit.armour, kit.sleeve, kit.steel, kit.polymer, kit.dark, kit.brass, kit.copper, kit.tritium, kit.lens]) m.dispose()
      for (const t of kit.textures) t.dispose()
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let gun: ReturnType<typeof createRifle> | undefined
  api.register({
    order: 30, // after the chest camera has its final pose
    onInit(ctx) { gun = createRifle(ctx) },
    onShot(state) { gun?.fire(state) },
    onUpdate(dt, state) { gun?.step(dt, state) },
    dispose() {
      gun?.dispose()
      gun = undefined
    },
  })
}
