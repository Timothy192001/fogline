// Period arms in the wearer's hands, seen from the chest camera.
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
import '../../../game/trenchArsenal/guns/rifle.ts'
import '../../../game/trenchArsenal/guns/mg.ts'
import '../../../game/trenchArsenal/guns/pistol.ts'
import '../../../game/trenchArsenal/guns/shotgun.ts'
import { GUNS, gunDamage } from '../../../game/rules/guns.ts'
import { grenadeModel } from '../../../game/grenades.ts'
import { MOUNT, THROW, mountAt, smooth, type Arm } from '../loadout.ts'
import { emplacement } from '../emplacement.ts'
import { HIT_EVENT, ordnance } from '../ordnance.ts'
import { spent } from '../spent.ts'
import { trenchGuns } from '../../../game/trenchArsenal/registry.ts'
import { ROLES, type Role } from '../../../game/trenchArsenal/profiles.ts'
import { ShoulderRecoil } from '../../../game/trenchArsenal/recoil.ts'
import { createMuzzleFlash } from '../../../game/trenchArsenal/flash.ts'
import { quality as toQuality, wearTile } from '../../../game/trenchArsenal/surface.ts'
import { createEffects, rng } from '../../../shared/arsenal/index.ts'
import { buildTrenchSleeve } from '../sleeveCloth.ts'
import { buildHand, createKit, createLook, type Hand, type Kit, type Sleeve, type ViewmodelLook } from '../../bodycam-trial/weaponModel.ts'
import type { TrenchAPI, TrenchContext, TrenchState } from '../registry.ts'
import { Hold, scatter, spread } from '../hold.ts'
import { localX } from '../assault.ts'
import { clearance, inTrench, stepAhead, TRENCH } from '../layout.ts'

export const IMPACT_EVENT = 'bodycam-trench:impact'
export const ACTION_EVENT = 'bodycam-trench:action'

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

function createArsenal(ctx: TrenchContext) {
  const { camera, scene, settings } = ctx
  const q = toQuality(settings.quality)
  const random = rng(1916)
  const post = emplacement(ctx)
  const grenades = ordnance(ctx)
  const { loadout } = ctx.state

  // ---- the hands and the rifle, in a rig carried by the camera
  const look = createLook()
  look.fill.value.setRGB(0.42, 0.4, 0.37)
  const kit: Kit = createKit(look)
  kit.glove.color.setHex(DYE.glove)
  kit.armour.color.setHex(DYE.patch)
  kit.sleeve.color.setHex(DYE.sleeve)

  const rig = new THREE.Group()
  rig.name = 'Period arms'
  const rifle = new THREE.Group()
  rifle.rotation.order = 'YXZ'
  rig.add(rifle)
  const models: Record<Arm, GunModel> = {
    rifle: buildGun('rifle'), pistol: buildGun('pistol'), shotgun: buildGun('shotgun'), mg: buildGun('mg'),
  }
  const frag = grenadeModel('frag')
  frag.visible = false
  rifle.add(frag)
  const loader = models.pistol.parts.shells
  for (let i = 0; i < 6; i++) {
    const round = new THREE.Mesh(caseGeometry(false), gunMats().brass)
    round.position.set(0.011 * Math.cos(i * Math.PI / 3), 0.011 * Math.sin(i * Math.PI / 3), 0)
    loader.add(round)
  }
  loader.visible = false

  // Lay the trench arsenal's wear over a private copy of each stock material.
  const textures: THREE.Texture[] = []
  const owned: THREE.Material[] = []
  const stock = gunMats() as unknown as Record<string, THREE.Material>
  const roleOf = new Map<THREE.Material, Role>()
  for (const role of ROLES) roleOf.set(stock[role], role)
  const copies = new Map<string, THREE.Material>()
  function copyOf(m: THREE.Material, id: Arm): THREE.Material {
    if (!(m instanceof THREE.MeshStandardMaterial)) return m
    const role = roleOf.get(m)
    const wear = role && trenchGuns.profile(id)?.wear[role]
    const key = m.uuid + JSON.stringify(wear)
    const existing = copies.get(key)
    if (existing) return existing
    const mine = m.clone()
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
    copies.set(key, mine)
    return mine
  }
  for (const id of Object.keys(models) as Arm[]) {
    const root = models[id].root
    root.name = GUNS[id].name
    root.traverse(o => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !Array.isArray(mesh.material)) mesh.material = copyOf(mesh.material, id)
    })
    rifle.add(root)
  }
  frag.traverse(o => {
    if (o instanceof THREE.Mesh) o.material = copyOf(o.material, 'rifle')
  })

  const left: Hand = buildHand(kit, 1, true, GRIP.left.curl, GRIP.left.thumb)
  const right: Hand = buildHand(kit, -1, true, GRIP.right.curl, GRIP.right.thumb)
  rifle.add(left.root, right.root)
  for (const h of [left, right]) h.root.matrixAutoUpdate = false
  const sleeves = [buildTrenchSleeve(kit), buildTrenchSleeve(kit)]
  rig.add(...sleeves.map(s => s.mesh))
  rig.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false })
  camera.add(rig)

  // ---- report: the trench arsenal's flash on the gun, the shared smoke and brass in the world
  const flash = createMuzzleFlash(rng(37), ctx.reducedMotion)
  const shoulder = new ShoulderRecoil(31)
  function landed(x: number, y: number, z: number) {
    dispatchEvent(new CustomEvent(ACTION_EVENT, { detail: { beat: 'brass', x, y, z } }))
  }
  const cases = spent(scene, random, landed, (x, z) => ctx.state.assault.ground(x, z))
  const effects = createEffects({
    scene, camera, quality: q, reducedMotion: ctx.reducedMotion, seed: 43,
    floorAt: (x, _y, z) => ctx.state.assault.ground(x, z),
    events: {
      flash(position, glow) {
        look.glow.value = glow * 2.2
        look.glowPos.value.copy(position).applyMatrix4(camera.matrixWorldInverse)
      },
      landed,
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
  const P = models.rifle.parts

  function blend(out: THREE.Matrix4, a: THREE.Matrix4, b: THREE.Matrix4, t: number) {
    a.decompose(blendA.p, blendA.q, blendA.s)
    b.decompose(blendB.p, blendB.q, blendB.s)
    blendA.p.lerp(blendB.p, t)
    blendA.q.slerp(blendB.q, t)
    return out.compose(blendA.p, blendA.q, blendA.s.set(1, 1, 1))
  }

  function poseRifle(s: TrenchState) {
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

  const work = new THREE.Vector3()
  const support = new THREE.Matrix4()
  const trigger = new THREE.Matrix4()
  function poseHands(s: TrenchState) {
    const id = loadout.active
    const u = loadout.progress
    const t = loadout.sinceShot
    const model = models[id]
    const parts = model.parts
    if (id === 'rifle') poseRifle(s)
    else {
      const kick = Math.exp(-t * 16)
      work.copy(model.gripR).add(v([0.048, 0.042, 0.036]))
      handBasis(trigger, work, v(GRIP.right.fingers), v(GRIP.right.back))
      right.root.matrix.copy(trigger)
      right.pose(0.72, 0.6, 0.28 + 0.56 * kick)
      work.copy(model.gripL).add(v([-0.044, -0.033, 0.012]))
      let reach = 0
      if (id === 'shotgun') {
        const pump = loadout.pumping
        const slide = smooth(pump, 0.03, 0.4) - smooth(pump, 0.54, 0.91)
        parts.pump.position.z = slide * 0.085
        parts.hammer.rotation.x = -slide * 0.46
        work.z += parts.pump.position.z
        const a = loadout.shellTime % 1
        const loading = loadout.reloadTime > 0 && loadout.inserting
        const push = smooth(a, 0.22, 0.78)
        parts.shell.visible = loading && a > 0.22 && a < 0.84
        parts.shell.position.set(-0.14 * (1 - push), -0.04 - 0.16 * (1 - push), 0.072 - 0.06 * push)
        parts.shell.rotation.x = -Math.PI / 2
        if (loading) {
          reach = smooth(a, 0, 0.24) - smooth(a, 0.86, 1)
          work.lerp(knob.copy(parts.shell.position).add(v([-0.028, -0.042, 0.061])), reach)
        }
      } else if (id === 'pistol') {
        const open = smooth(u, 0.08, 0.26) - smooth(u, 0.78, 0.89)
        parts.top.rotation.x = -0.88 * open
        parts.hammer.rotation.x = 0.54 * kick
        parts.cyl.rotation.z = (GUNS.pistol.mag - loadout.ammo - kick) * Math.PI / 3
        parts.cyl.children[2].visible = u < 0.258 || u >= 0.72
        loader.visible = u > 0.43 && u < 0.72
        const seat = smooth(u, 0.43, 0.72)
        loader.position.set(-0.23 * (1 - seat), 0.054 + 0.07 * (1 - seat), -0.012 + 0.036 * (1 - seat))
        loader.rotation.x = -0.88
        reach = smooth(u, 0.22, 0.43) - smooth(u, 0.72, 0.9)
        work.lerp(knob.copy(loader.position).add(v([-0.046, 0.04, 0.06])), reach)
      } else {
        const off = smooth(u, 0.12, 0.27) - smooth(u, 0.54, 0.72)
        parts.pan.position.set(-0.26 * off, 0.04 + off * 0.15, off * 0.04)
        parts.pan.visible = u < 0.27 || u > 0.54
        parts.pan.rotation.y = (GUNS.mg.mag - loadout.ammo - Math.exp(-t * 33)) * 2 * Math.PI / GUNS.mg.mag
        reach = smooth(u, 0, 0.13) - smooth(u, 0.76, 0.97)
        work.lerp(knob.copy(parts.pan.position).add(v([-0.12, 0, 0.05])), reach)
        work.y -= 0.35 * (smooth(u, 0.27, 0.36) - smooth(u, 0.46, 0.54))
      }
      handBasis(support, work, v(GRIP.left.fingers), v(GRIP.left.back))
      left.root.matrix.copy(support)
      left.pose(0.62 - 0.19 * reach, 0.37)
    }
    frag.visible = loadout.throwing && loadout.throwTime > 0.1 && loadout.throwTime < THROW.release
    if (loadout.throwing) {
      const a = loadout.throwTime
      const reach = smooth(a, 0, 0.19) - smooth(a, 0.64, THROW.length)
      const fling = smooth(a, 0.38, 0.6)
      // The support hand leaves the stock, draws, then casts over the lowered gun.
      frag.position.set(-0.15 + 0.1 * fling, -0.145 + 0.1 * fling, -0.32 - 0.34 * fling)
      frag.position.applyMatrix4(m4.copy(rifle.matrix).invert())
      frag.rotation.z = 0.44 - fling
      handBasis(support, work.copy(frag.position).add(v([-0.055, -0.032, 0.048])), v([0.8, 0.55, -0.6]), v([-0.65, -0.7, 0.25]))
      blend(left.root.matrix, left.root.matrix, support, reach)
      left.pose(0.74 - fling * 0.56, 0.48)
    }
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

  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3()
  const direction = new THREE.Vector3(), normalMatrix = new THREE.Matrix3(), transform = new THREE.Matrix4()
  const solids: THREE.Object3D[] = []
  function fire(s: TrenchState) {
    const id = loadout.active
    const model = models[id], def = GUNS[id]
    const profile = trenchGuns.profile(id)!
    rifle.updateMatrixWorld(true)
    shoulder.fire(profile.recoil, loadout.mounted ? 1 : hold.aim * 0.6, ctx.reducedMotion ? 0.52 : 1)
    flash.fire(model.root, model.muzzle, profile.flash?.size ?? 0.24)
    const matrix = model.root.matrixWorld
    // A bolt action, a revolver and a pump are shut when they fire: all the
    // smoke leaves the muzzle. The pan gun throws its case as it runs.
    effects.fire({ matrix, muzzle: model.muzzle, ejector: id === 'mg' ? model.ejector : model.muzzle, size: 0 })
    if (id === 'mg') effects.eject({ matrix, muzzle: model.muzzle, ejector: model.ejector })
    muzzle.copy(model.muzzle).applyMatrix4(matrix)
    forward.set(0, 0, -1).transformDirection(matrix)
    camera.getWorldPosition(eye)
    // Hand-held, trace from the chest so the muzzle never clips through cover,
    // and zero the carry and pointed stances to the optical axis. Port and
    // sprint still deflect the gun, and the shared cone governs accuracy.
    // On the post the muzzle is over the parapet, so the barrel is the line.
    const from = loadout.mounted ? muzzle : eye
    if (!loadout.mounted && hold.port < 0.35 && hold.run < 0.5) camera.getWorldDirection(forward)
    side.crossVectors(forward, up)
    if (side.lengthSq() > 0) side.normalize()
    const cone = spread(loadout.mounted ? 1 : hold.aim, s.player.speed, id)
    // Only solid surfaces stop a round: not the lamp's haze, the dust or the sky.
    // Walk the visible solids only: sections hidden by distance and their
    // far stand-ins must not stop a round, nor the wire between the pickets.
    const world = scene.getObjectByName('Trench segment') ?? scene.getObjectByName('Trench blockout')
    solids.length = 0
    world?.traverseVisible(o => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.name !== 'Barbed wire') solids.push(o)
    })
    // The post is solid too: a round fired from the step does not pass through its timbers.
    post.root.traverseVisible(o => { if (o instanceof THREE.Mesh) solids.push(o) })
    ray.far = def.range
    for (let i = 0; i < (def.pellets ?? 1); i++) {
      const off = scatter(cone, random(), random())
      direction.copy(forward).applyAxisAngle(up, off.yaw)
      if (side.lengthSq() > 0) direction.applyAxisAngle(side, off.pitch)
      ray.set(from, direction.normalize())
      const hit = ray.intersectObjects(solids, false)[0]
      let distance = hit?.distance ?? def.range
      let actor: { target: TrenchState['zombies'][number]; part: 'head' | 'torso' | 'limb' } | undefined
      for (const target of s.zombies) {
        if (!target.alive) continue
        if (target.trace) {
          const contact = target.trace(ray.ray)
          if (contact && contact.distance < distance) {
            actor = { target, part: contact.part }
            distance = contact.distance
          }
          continue
        }
        const contact = ray.intersectObject(target.root, true).find(h => h.object instanceof THREE.Mesh)
        if (contact && contact.distance < distance) {
          actor = { target, part: /head|helmet/i.test(contact.object.name) ? 'head' : 'torso' }
          distance = contact.distance
        }
      }
      // Bodies stop fire, the squad's too. The assault keeps a defender's
      // cover honest and scores the wound with this gun's falloff.
      const contact = s.infantry && s.assault.shoot(from, ray.ray.direction, distance,
        (low, range) => gunDamage(def, low ? 'limb' : 'torso', range))
      if (contact) {
        // Never throw dirt from a soldier or a wall behind him.
        const point = ray.ray.at(contact.distance, new THREE.Vector3())
        dispatchEvent(new CustomEvent(IMPACT_EVENT, { detail: { x: point.x, y: point.y, z: point.z, kind: 'cloth' } }))
      } else if (actor) {
        const { target, part } = actor
        const point = ray.ray.at(distance, new THREE.Vector3())
        const damage = gunDamage(def, part, distance)
        dispatchEvent(new CustomEvent(HIT_EVENT, { detail: { target, part, damage, weapon: id, point, way: ray.ray.direction.clone() } }))
      } else if (hit) {
        transform.identity()
        if (hit.instanceId !== undefined && hit.object instanceof THREE.InstancedMesh) {
          hit.object.getMatrixAt(hit.instanceId, transform)
        }
        transform.premultiply(hit.object.matrixWorld)
        const normal = hit.face ? hit.face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(transform)) : direction.clone().negate()
        strike(hit.point, normal, hit.object.name)
      }
    }
  }

  const mg = models.mg.root
  const pivot = new THREE.Vector3()
  const pose = new THREE.Object3D()
  function positionGun(s: TrenchState, dt: number) {
    const id = loadout.active
    const f = s.rifle.frame
    // The post stands in whichever section the wearer is in, as the trench does.
    mountAt(s.player.position.x, pivot)
    post.place(pivot.x - MOUNT.x)
    // Up on the fire step the gun rests on the parapet sandbags: pointed, and clear of the wall.
    const braced = !loadout.mounted && (s.infantry?.lift ?? 0) > 0.82
    // Down in the trench a wall or a raised fire step close ahead lifts the
    // gun to high port before it can pass through them.
    const lx = localX(eye.x)
    const room = !braced && eye.y < TRENCH.parapet && inTrench(lx, eye.z)
      ? Math.min(
        clearance(lx, eye.z, -Math.sin(s.player.yaw), -Math.cos(s.player.yaw)),
        stepAhead(lx, eye.z, -Math.sin(s.player.yaw), -Math.cos(s.player.yaw)),
      ) : 1.5
    const u = loadout.progress
    const reload = id === 'rifle' ? f.reloading : smooth(u, 0, 0.14) - smooth(u, 0.85, 1)
    const p = hold.step(dt, {
      time: s.time, aiming: s.player.aiming || braced, speed: s.player.speed, stride: s.player.stride,
      yaw: s.player.yaw, pitch: s.player.pitch, clearance: room + (id === 'pistol' ? 0.48 : id === 'shotgun' ? 0.18 : 0),
      working: id === 'rifle' ? f.working : 0, reloading: reload, reducedMotion: ctx.reducedMotion,
    })
    const r = shoulder.step(dt)
    models.rifle.root.visible = id === 'rifle'
    models.pistol.root.visible = id === 'pistol'
    models.shotgun.root.visible = id === 'shotgun'
    if (loadout.mounted) {
      if (mg.parent !== rifle) {
        rifle.add(mg)
        mg.position.set(0, 0, 0)
        mg.rotation.set(0, 0, 0)
      }
      pose.rotation.set(s.player.pitch + r.pitch, s.player.yaw + r.yaw, r.roll, 'YXZ')
      pose.position.set(r.x, r.y, 0.29 + r.z).applyQuaternion(pose.quaternion).add(pivot)
      pose.updateMatrix()
      m4.multiplyMatrices(camera.matrixWorldInverse, pose.matrix).decompose(rifle.position, rifle.quaternion, rifle.scale)
    } else {
      if (mg.parent !== scene) {
        scene.add(mg)
        mg.rotation.set(0, MOUNT.yaw, 0)
      }
      mg.position.copy(pivot)
      mg.position.x += 0.29
      const pistol = id === 'pistol'
      const a = loadout.throwTime
      const drop = loadout.lowered + (smooth(a, 0, 0.23) - smooth(a, 0.62, THROW.length)) * 0.72
      // A hip-held gun bucks: the shove drives it back past the hip, the flip lifts the muzzle.
      rifle.position.set(p.x + r.x - (pistol ? 0.062 : 0) + drop * 0.14,
        p.y + r.y + (pistol ? 0.048 : 0) + (id === 'shotgun' ? 0.023 : 0) - drop * 0.33, p.z + r.z * 0.8 - (pistol ? 0.19 : 0.052))
      rifle.rotation.set(p.pitch + r.pitch * 0.75 - drop * 0.86, p.yaw + r.yaw - (pistol ? 0.058 * (1 - hold.aim) : 0) - (braced ? 0.08 * hold.aim : 0),
        p.roll + r.roll - (id === 'shotgun' ? reload * 0.95 : 0))
    }
  }

  function step(dt: number, s: TrenchState) {
    const model = models[loadout.active]
    camera.getWorldPosition(eye)
    positionGun(s, dt)
    rifle.updateMatrix()
    rig.updateMatrixWorld(true)
    poseHands(s)
    rifle.updateMatrixWorld(true)
    for (const beat of loadout.beats) {
      if (beat === 'eject' || beat === 'eject_live') {
        effects.eject({ matrix: model.root.matrixWorld, muzzle: model.muzzle, ejector: model.ejector, velocity: s.player.velocity })
      } else if (beat === 'hull') {
        cases.eject(model.root.matrixWorld, model.ejector, true, s.player.velocity)
      } else if (beat === 'cases') {
        for (let i = 0; i < GUNS.pistol.mag; i++) {
          cases.eject(model.parts.cyl.matrixWorld, work.set(0, 0, 0.057), false, s.player.velocity)
        }
      }
    }
    cases.step(dt)
    grenades.step(dt)
    laySleeve(sleeves[0], left, ELBOW.left)
    laySleeve(sleeves[1], right, ELBOW.right)
    rig.visible = !s.dark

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

  const pulse = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
  const exposure = ctx.renderer.toneMappingExposure
  let lastShot = 0, age = Infinity
  return {
    beforeRender(dt: number) {
      // Keep the flash at the actual bore as the harness recoils away.
      const def = GUNS[loadout.active]
      if (lastShot !== loadout.shots) {
        age = 0
        lastShot = loadout.shots
        if (pulse) pulse.position.copy(muzzle)
      }
      if (pulse) pulse.intensity *= def.fx.flash / GUNS.rifle.fx.flash
      if (Number.isFinite(age)) {
        // A clipped frame, followed by the brief stop-down of the lens.
        const gain = ctx.reducedMotion ? 0.18 : def.fx.flash / 45
        const response = 1.15 * Math.exp(-age * 45) - 0.38 * Math.exp(-age * 6)
        ctx.renderer.toneMappingExposure = exposure * (1 + gain * response)
        if (age > 1) {
          ctx.renderer.toneMappingExposure = exposure
          age = Infinity
        } else age += dt
      }
    },
    fire,
    step,
    dispose() {
      ctx.renderer.toneMappingExposure = exposure
      camera.remove(rig)
      flash.dispose()
      effects.dispose()
      cases.dispose()
      post.dispose()
      grenades.dispose()
      models.mg.root.removeFromParent()
      scene.remove(debris)
      debris.geometry.dispose()
      ;(debris.material as THREE.Material).dispose()
      debris.dispose()
      for (const model of Object.values(models)) model.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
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
  let gun: ReturnType<typeof createArsenal> | undefined
  let delta = 0
  api.register({
    order: 45, // after the chest camera has its final pose
    onInit(ctx) { gun = createArsenal(ctx) },
    onShot(state) { gun?.fire(state) },
    onUpdate(dt, state) { delta = dt; gun?.step(dt, state) },
    onBeforeRender() { gun?.beforeRender(delta) },
    dispose() {
      gun?.dispose()
      gun = undefined
    },
  })
}
