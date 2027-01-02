// Bodycam Trial, pillar 5: the low-held pistol. Gloved hands and a compact
// pistol in a compressed point-shooting hold in the lower middle of the chest
// camera's frame (no sights-up aiming: the body light does the aiming),
// breathing and walking sway, inertia against turns, a snappy kick with a
// slide cycle, flash, smoke and brass, and a quick tactical reload: the old
// magazine drops, the support hand fetches a fresh one from off-screen, seats
// it and regrips. Only a dry reload needs the overhand rack.
//
// The host owns the trigger and the reload timer (state.weapon); this module
// only reads it, so hands always finish exactly when the ammunition refills.
// Input added here: right mouse holds the arms punched out; on touch, a fire
// button (hold to keep the arms up, drag down off it to reload). Fire,
// reload (R / the touch Reload button) and look stay the host's.
//
// Beats are broadcast as `bodycam-weapon` window events ({ detail: { beat } })
// so a sound or haptics module can follow without importing this one.
import * as THREE from 'three'
import {
  TRIGGER_FINGER, WeaponAnimator, gripAxis, magDrop, mixPose, pose, pressTrigger, stancePose, startReload, tickWeapon,
  triggerFinger, type HandPose, type Pose, type WeaponState,
} from '../weaponAnim.ts'
import { GRENADE_THROW_DURATION, MELEE_DURATION } from '../trenchActions.ts'
import {
  buildCase, buildHand, buildMagazine, buildPistol, buildSleeve, buildTrenchHand, createKit, createLook, flameTexture, flashTextures,
  haloTexture, smokeTexture, SLIDE_TRAVEL, type Hand, type Kit, type Sleeve,
} from '../weaponModel.ts'

// Structural subset of the trial registry (registry.ts), so the module also
// builds and runs on its own.
export interface WeaponContext {
  daybreak?: boolean
  field?: import('../daybreak.ts').Daybreak
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  canvas?: HTMLCanvasElement
  ui?: HTMLElement
  settings?: { stickRight?: boolean }
  reducedMotion?: boolean
  state: WeaponHostState
}
export interface WeaponHostState {
  player: { yaw: number; pitch: number; speed: number; stride: number }
  weapon: WeaponState
}
export interface WeaponHooks {
  order: number
  onInit(ctx: WeaponContext): void
  onUpdate(dt: number, state: WeaponHostState): void
  onShot(state: WeaponHostState): void
  onReload(state: WeaponHostState): void
  dispose(): void
}

/** How the firing hand sits on the grip, the support hand's carry of a fresh
 * magazine (magazine space), and where the forearms run to (camera space).
 * Positions in metres, rotations XYZ radians. */
export const VIEWMODEL = {
  right: { pos: [0.029, -0.007, 0.06], rot: [-0.32, 0.12, -1.5], curl: 0.92, thumb: 0.6, index: 0.32 },
  hold: { pos: [-0.032, -0.068, 0.045], rot: [0, -0.25, 1.5708], curl: 0.82, thumb: 0.6 },
  rightElbow: [0.34, -0.25, 0.0],
  leftElbow: [-0.36, -0.25, 0.0],
  /** The hem's distance up the glove's cuff. */
  sleeveStart: 0.014,
  muzzleLight: 26,
  /** Added to the hands' bounce light at the peak of a flash. */
  flashFill: { r: 10, g: 6, b: 3 },
  flashSize: 0.105,
} as const

const TRENCH_HANDS = {
  right: { pos: [0.024, -0.008, 0.056], rot: [-0.26, 0.08, -1.52], curl: 0.86, thumb: 0.55, index: 0.25 },
  support: [-0.031, -0.022, 0.036, -0.18, -0.24, 1.52, 0.8, 0.32] as HandPose,
  rightElbow: [0.30, -0.34, 0.06] as readonly number[],
  leftElbow: [-0.32, -0.34, 0.06] as readonly number[],
  ads: { ndcX: 0.0, ndcY: -0.13, depth: 1.18, pitch: 0.0, yaw: 0.0, roll: 0.0 },
}

type HostWindow = { bodycamTrial?: { shot?: () => void; reload?: () => void } }
const hostWindow = () => (typeof window === 'undefined' ? undefined : (window as unknown as HostWindow))

interface Brass { o: THREE.Group; v: THREE.Vector3; w: THREE.Vector3; age: number }
interface Puff { s: THREE.Sprite; age: number; v: THREE.Vector3 }

export interface WeaponOptions {
  /** Run the weapon timers here (no trial host). */
  standalone?: boolean
  seed?: number
}

export function createBodycamWeapon(options: WeaponOptions = {}): WeaponHooks & { animator: WeaponAnimator; rig: THREE.Group } {
  const animator = new WeaponAnimator(options.seed ?? 1)
  const rig = new THREE.Group()
  rig.name = 'Bodycam viewmodel'
  const listeners = new AbortController()
  const look = createLook(), fill = look.fill.value.clone()
  let ctx: WeaponContext | undefined
  let kit: Kit | undefined
  const disposables: { dispose(): void }[] = []
  const removeLater: HTMLElement[] = []
  let extendHeld = false
  let lightChecked = false
  let muzzleLight: THREE.PointLight | undefined

  // Built in onInit.
  let gunPivot: THREE.Group, pistol: ReturnType<typeof buildPistol>, right: Hand, left: Hand
  let sleeves: Sleeve[] = [], falling: THREE.Group, fallingRound: THREE.Object3D, seatedRound: THREE.Object3D
  let star: THREE.Mesh, flames: THREE.Mesh[] = [], halo: THREE.Mesh, starTex: THREE.Texture[] = []
  const brass: Brass[] = [], puffs: Puff[] = []
  let brassIndex = 0, puffIndex = 0, lastShotId = 0, dropping = false
  const dropOrigin = new THREE.Matrix4(), dropAxis = new THREE.Vector3()
  const random = (() => { let s = 99; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) })()

  // Scratch.
  const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3()
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(), s1 = new THREE.Vector3(1, 1, 1)
  const wrist = { at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3() }
  const finger: number[] = []
  const handPos = new THREE.Vector3(), magMatrix = new THREE.Matrix4(), adsPose = pose(), gunPose = pose()
  const holdMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...VIEWMODEL.hold.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...VIEWMODEL.hold.rot)), s1)

  function fire() {
    const host = hostWindow()?.bodycamTrial
    if (host?.shot) return host.shot()
    if (ctx) pressTrigger(ctx.state.weapon)
  }
  function reload() {
    const host = hostWindow()?.bodycamTrial
    if (host?.reload) return host.reload()
    if (ctx) startReload(ctx.state.weapon)
  }

  function bindInput(c: WeaponContext) {
    const { signal } = listeners
    const canvas = c.canvas
    if (canvas) {
      // Right mouse: punch the arms out. Not an aim-down-sights; the gun stays low.
      canvas.addEventListener('mousedown', e => {
        if (e.button === 2) {
          if (c.field) c.field.actions.setAdsHold(true)
          else extendHeld = true
        }
      }, { signal })
      window.addEventListener('mouseup', e => {
        if (e.button === 2) {
          if (c.field) c.field.actions.setAdsHold(false)
          else extendHeld = false
        }
      }, { signal })
      canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal })
      window.addEventListener('blur', () => {
        extendHeld = false
        c.field?.actions.setAdsHold(false)
      }, { signal })
    }
    if (options.standalone) {
      // Without the trial host nothing else listens for the trigger and reload keys.
      canvas?.addEventListener('mousedown', e => { if (e.button === 0) fire() }, { signal })
      window.addEventListener('keydown', e => { if (e.code === 'KeyR' && !e.repeat) reload() }, { signal })
    }
    if (!c.ui || typeof document === 'undefined') return
    const edge = c.settings?.stickRight ? 'left' : 'right'
    const b = document.createElement('button')
    b.textContent = 'Fire'
    b.setAttribute('aria-label', 'Fire')
    b.style.cssText = `position:absolute;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 62px);
      ${edge}:max(14px,env(safe-area-inset-${edge}));width:78px;height:78px;border-radius:50%;
      color:#fffa;font:600 14px system-ui;letter-spacing:.04em;background:#1116;border:1px solid #fff3;
      touch-action:none;user-select:none;-webkit-user-select:none`
    const forceTouch = c.daybreak && typeof location !== 'undefined' && new URLSearchParams(location.search).get('touch') === '1'
    b.hidden = !forceTouch && typeof matchMedia === 'function' && !matchMedia('(pointer: coarse)').matches
    // Tap to fire (hold keeps the arms up); drag down off the button to reload.
    let pressY = NaN
    b.addEventListener('pointerdown', e => {
      e.preventDefault()
      e.stopPropagation()
      b.setPointerCapture?.(e.pointerId)
      extendHeld = true
      pressY = e.clientY
      fire()
    }, { signal })
    b.addEventListener('pointermove', e => {
      if (e.clientY - pressY > 48) {
        pressY = NaN
        extendHeld = false
        reload()
      }
    }, { signal })
    const up = () => { extendHeld = false; pressY = NaN }
    b.addEventListener('pointerup', up, { signal })
    b.addEventListener('pointercancel', up, { signal })
    b.addEventListener('lostpointercapture', up, { signal })
    b.addEventListener('contextmenu', e => e.preventDefault(), { signal })
    canvas?.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') b.hidden = false }, { signal })
    c.ui.append(b)
    removeLater.push(b)
  }

  function additive(map: THREE.Texture, color = 0xffffff, boost = 1) {
    const m = new THREE.MeshBasicMaterial({
      map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      color: new THREE.Color(color).multiplyScalar(boost),
    })
    disposables.push(m)
    return m
  }

  function build(c: WeaponContext) {
    kit = createKit(look)
    const k = kit
    disposables.push(k.glove, k.armour, k.sleeve, k.steel, k.polymer, k.dark, k.brass, k.copper, k.tritium, k.lens, ...k.textures)

    gunPivot = new THREE.Group()
    gunPivot.name = 'Grip'
    gunPivot.rotation.order = 'YXZ'
    rig.add(gunPivot)
    pistol = buildPistol(k)
    gunPivot.add(pistol.root)
    pistol.seated.matrixAutoUpdate = false
    seatedRound = pistol.seated.getObjectByName('round')!

    const R = c.daybreak ? TRENCH_HANDS.right : VIEWMODEL.right
    right = c.daybreak
      ? buildTrenchHand(k, -1, false, R.curl, R.thumb)
      : buildHand(k, -1, false, R.curl, R.thumb)
    right.root.position.set(R.pos[0], R.pos[1], R.pos[2])
    right.root.rotation.set(R.rot[0], R.rot[1], R.rot[2])
    if (c.daybreak) right.pose(R.curl, R.thumb, R.index)
    else {
      // Leave room for the padded finger in front of the blade.
      pistol.trigger.position.z = TRIGGER_FINGER.triggerZ
      poseIndex(0, c.state.weapon)
    }
    gunPivot.add(right.root)

    left = c.daybreak ? buildTrenchHand(k, 1, true, 0.8, 0.32) : buildHand(k, 1, true)
    gunPivot.add(left.root)

    sleeves = [buildSleeve(k), buildSleeve(k)]
    rig.add(...sleeves.map(s => s.mesh))

    falling = buildMagazine(k, true)
    falling.matrixAutoUpdate = false
    falling.visible = false
    fallingRound = falling.getObjectByName('round')!
    rig.add(falling)

    // Flash: a star facing the lens, two crossed flame tongues along the bore, a soft halo.
    starTex = flashTextures()
    const flameTex = flameTexture(), haloTex = haloTexture(), smokeTex = smokeTexture()
    disposables.push(...starTex, flameTex, haloTex, smokeTex)
    const plane = new THREE.PlaneGeometry(1, 1)
    const tongue = new THREE.PlaneGeometry(0.45, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2)
    disposables.push(plane, tongue)
    const flashGroup = new THREE.Group()
    flashGroup.position.copy(pistol.muzzle)
    pistol.root.add(flashGroup)
    star = new THREE.Mesh(plane, additive(starTex[0], 0xffffff, 2.2))
    halo = new THREE.Mesh(plane, additive(haloTex, 0xffd8a0, 1))
    halo.position.z = 0.01
    flashGroup.add(star, halo)
    const flameMat = additive(flameTex, 0xffe2b0, 1.6)
    for (let i = 0; i < 2; i++) {
      const f = new THREE.Mesh(tongue, flameMat)
      f.rotation.z = i * Math.PI / 2
      flames.push(f)
      flashGroup.add(f)
    }
    for (const o of [star, halo, ...flames]) { o.visible = false; o.renderOrder = 10; o.frustumCulled = false }

    for (let i = 0; i < 5; i++) {
      const o = buildCase(k, false)
      o.visible = false
      rig.add(o)
      brass.push({ o, v: new THREE.Vector3(), w: new THREE.Vector3(), age: 9 })
    }
    const smokeMat = new THREE.SpriteMaterial({ map: smokeTex, color: 0x8f8c84, transparent: true, depthWrite: false, opacity: 0, fog: true })
    disposables.push(smokeMat)
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(smokeMat.clone())
      disposables.push(s.material)
      s.visible = false
      c.scene.add(s)
      puffs.push({ s, age: 9, v: new THREE.Vector3() })
    }

    rig.traverse(o => {
      o.castShadow = false
      o.receiveShadow = false
    })
    c.camera.add(rig)
  }

  function poseIndex(pull: number, weapon: WeaponState) {
    const [x, a, b, c, tilt] = triggerFinger(pull, weapon, finger)
    const [base, middle, tip] = right.index
    // Convert the knuckle from pistol space to the fixed firing glove.
    // Roll the nail outwards so local -X flexes the next two joints inward.
    q1.copy(right.root.quaternion).invert()
    base.position.set(x, TRIGGER_FINGER.y, TRIGGER_FINGER.z).sub(right.root.position).applyQuaternion(q1)
    base.quaternion.setFromEuler(e1.set(tilt, a, -Math.PI / 2)).premultiply(q1)
    middle.rotation.x = a - b
    tip.rotation.x = b - c
  }

  function checkLight(c: WeaponContext) {
    lightChecked = true
    // A lighting module brings its own flash light; only add one when none is there.
    if (c.scene.getObjectByName('Muzzle flash')) return
    muzzleLight = new THREE.PointLight(0xffd29a, 0, 8, 2)
    muzzleLight.name = 'Viewmodel muzzle light'
    muzzleLight.position.copy(pistol.muzzle).add(v3.set(0, 0.02, -0.06))
    pistol.root.add(muzzleLight)
  }

  function ejectFrom(b: Brass) {
    // Port position and a throw up and to the right, in camera space.
    v3.copy(pistol.port).applyMatrix4(gunPivot.matrix)
    b.o.position.copy(v3)
    b.o.rotation.set(random() * 6, random() * 6, random() * 6)
    b.v.set(1.5 + random() * 0.6, 1.25 + random() * 0.5, 0.35 + random() * 0.3)
    b.w.set((random() - 0.5) * 50, (random() - 0.5) * 40, (random() - 0.5) * 50)
    b.age = 0
    b.o.visible = true
  }

  function broadcast(beat: string) {
    if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return
    window.dispatchEvent(new CustomEvent('bodycam-weapon', { detail: { beat } }))
  }

  function applyPose(o: THREE.Object3D, p: Pose) {
    o.position.set(p.x, p.y, p.z)
    o.rotation.set(p.pitch, p.yaw, p.roll)
  }

  function sleeveTo(sleeve: Sleeve, hand: THREE.Object3D, elbow: readonly number[], gun: Pose) {
    // The glove's own axes in camera space, from a little way up its cuff.
    hand.updateMatrix()
    m4.multiplyMatrices(gunPivot.matrix, hand.matrix).extractBasis(wrist.right, wrist.up, wrist.back)
    wrist.at.set(0, -0.002, VIEWMODEL.sleeveStart).applyMatrix4(m4)
    // Elbows ride half the gun's motion: the forearms swing with the hands.
    v4.set(elbow[0] + gun.x * 0.5, elbow[1] + gun.y * 0.5, elbow[2] + gun.z * 0.5)
    sleeve.lay(wrist, v4)
  }

  const hooks: WeaponHooks = {
    order: 30,
    onInit(c) {
      ctx = c
      build(c)
      bindInput(c)
    },
    // Shots and reloads are read from the weapon counters on the next update,
    // so a missed or doubled hook call can't desync the hands.
    onShot() {},
    onReload() {},
    onUpdate(dt, state) {
      if (!ctx || !kit) return
      if (options.standalone) tickWeapon(state.weapon, dt)
      if (!lightChecked) checkLight(ctx)
      const f = animator.update(dt, inputFrom(state))
      for (const beat of f.events) broadcast(beat)

      const actions = ctx.field?.actions
      gunPose.x = f.gun.x; gunPose.y = f.gun.y; gunPose.z = f.gun.z
      gunPose.pitch = f.gun.pitch; gunPose.yaw = f.gun.yaw; gunPose.roll = f.gun.roll
      if (actions) {
        if (actions.adsBlend > 0.001 && !f.reloading) {
          stancePose(TRENCH_HANDS.ads, ctx.camera.fov, ctx.camera.aspect, adsPose)
          // Keep subtle recoil kick during ADS, dampen hip sway
          adsPose.y += f.gun.pitch * 0.008
          adsPose.z += Math.max(0, f.gun.z - adsPose.z) * 0.15
          adsPose.pitch += f.gun.pitch * 0.45
          mixPose(gunPose, gunPose, adsPose, actions.adsBlend)
        }
        // Subtle vertical inertia when jumping or landing
        gunPose.y += actions.landDip * 0.35 - Math.max(-0.025, Math.min(0.025, actions.vy * 0.004))
        // Melee shove/slash arc
        if (actions.meleeTimer > 0) {
          const u = 1 - actions.meleeTimer / MELEE_DURATION
          const swing = Math.sin(u * Math.PI)
          const jab = Math.sin(Math.min(1, u * 1.4) * Math.PI)
          gunPose.x -= swing * 0.14
          gunPose.y += swing * 0.045
          gunPose.z -= jab * 0.16
          gunPose.yaw += swing * 0.72
          gunPose.pitch -= swing * 0.22
          gunPose.roll += swing * 0.95
        }
      }
      applyPose(gunPivot, gunPose)
      gunPivot.updateMatrix()
      pistol.slide.position.z = f.slide * SLIDE_TRAVEL
      pistol.trigger.rotation.x = -0.32 * f.trigger
      pistol.release.position.x = -0.0118 + 0.0022 * f.release
      if (ctx.daybreak) {
        const R = TRENCH_HANDS.right
        right.pose(R.curl, R.thumb, R.index + 0.28 * f.trigger)
      } else poseIndex(f.trigger, state.weapon)

      // Magazines.
      const seated = !f.reloading || (f.mag === null && f.drop < 0)
      pistol.seated.visible = seated || f.mag !== null
      if (f.mag) {
        q1.setFromEuler(e1.set(f.mag.pitch, f.mag.yaw, f.mag.roll))
        m4.compose(v3.set(f.mag.x, f.mag.y, f.mag.z), q1, s1)
        pistol.seated.matrix.multiplyMatrices(pistol.magSeat, m4)
      } else pistol.seated.matrix.copy(pistol.magSeat)
      seatedRound.visible = f.mag !== null || state.weapon.ammo > 0 || f.reloading
      updateDrop(f.drop, f.oldMagLoaded)

      // Support hand: its own track, or carried by the fresh magazine.
      const L = (ctx.daybreak && !f.reloading) ? TRENCH_HANDS.support : (f.left as HandPose)
      handPos.set(L[0], L[1], L[2])
      q1.setFromEuler(e1.set(L[3], L[4], L[5]))
      let curl = L[6], thumb = L[7]
      if (actions && actions.grenadeThrowTimer > 0 && !f.reloading) {
        const u = 1 - actions.grenadeThrowTimer / GRENADE_THROW_DURATION
        const lob = Math.sin(u * Math.PI)
        handPos.x -= lob * 0.11
        handPos.y += lob * 0.08
        handPos.z -= lob * 0.14
        curl = Math.max(0.15, curl - lob * 0.65)
      }
      if (f.holdMag > 0 && f.mag) {
        magMatrix.copy(pistol.seated.matrix).multiply(holdMatrix)
        magMatrix.decompose(v4, q2, v3)
        handPos.lerp(v4, f.holdMag)
        q1.slerp(q2, f.holdMag)
        curl += (VIEWMODEL.hold.curl - curl) * f.holdMag
        thumb += (VIEWMODEL.hold.thumb - thumb) * f.holdMag
      }
      left.root.position.copy(handPos)
      left.root.quaternion.copy(q1)
      left.pose(curl, thumb)

      if (ctx.daybreak) {
        const ads = actions?.adsBlend ?? 0
        const rElbow = [TRENCH_HANDS.rightElbow[0] + ads * 0.08, TRENCH_HANDS.rightElbow[1] - ads * 0.16, TRENCH_HANDS.rightElbow[2] - ads * 0.08]
        const lElbow = [TRENCH_HANDS.leftElbow[0] - ads * 0.08, TRENCH_HANDS.leftElbow[1] - ads * 0.16, TRENCH_HANDS.leftElbow[2] - ads * 0.08]
        sleeveTo(sleeves[0], right.root, rElbow, gunPose)
        sleeveTo(sleeves[1], left.root, lElbow, gunPose)
      } else {
        sleeveTo(sleeves[0], right.root, VIEWMODEL.rightElbow, gunPose)
        sleeveTo(sleeves[1], left.root, VIEWMODEL.leftElbow, gunPose)
      }

      updateFlash(f.flash, f.glow, f.shotId)
      updateBrass(dt)
      updatePuffs(dt)
    },
    dispose() {
      listeners.abort()
      removeLater.forEach(el => el.remove())
      rig.parent?.remove(rig)
      for (const p of puffs) p.s.parent?.remove(p.s)
      const geometries = new Set<THREE.BufferGeometry>()
      rig.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) geometries.add(m.geometry) })
      geometries.forEach(g => g.dispose())
      disposables.forEach(d => d.dispose())
      muzzleLight?.dispose()
      ctx = undefined
    },
  }

  function inputFrom(state: WeaponHostState) {
    const cam = ctx!.camera
    return {
      speed: state.player.speed,
      stride: state.player.stride,
      yaw: state.player.yaw,
      pitch: state.player.pitch,
      extend: extendHeld,
      weapon: state.weapon,
      fov: cam.fov,
      aspect: cam.aspect,
      reducedMotion: ctx!.reducedMotion,
    }
  }

  function updateDrop(t: number, loaded: boolean) {
    if (t < 0) {
      falling.visible = dropping = false
      return
    }
    if (!dropping) {
      // Freeze where the magazine left the well, in camera space.
      dropping = true
      dropOrigin.multiplyMatrices(gunPivot.matrix, pistol.magSeat)
      const a = gripAxis()
      dropAxis.set(a.x, a.y, a.z).transformDirection(gunPivot.matrix)
      fallingRound.visible = loaded
    }
    const d = magDrop(t)
    // Slides out along the well for the first few centimetres, then falls straight down.
    const slide = Math.min(d.along, 0.05)
    v3.copy(dropAxis).multiplyScalar(slide)
    v3.y -= Math.max(0, d.along - 0.05)
    v3.x += d.side
    v3.z += d.back
    m4.copy(dropOrigin)
    m4.setPosition(v4.setFromMatrixPosition(dropOrigin).add(v3))
    m5.makeRotationFromEuler(e1.set(d.tumble * 0.6, 0, -d.tumble))
    falling.matrix.copy(m4).multiply(m5)
    falling.visible = t < 0.8
  }

  function updateFlash(flash: number, glow: number, shotId: number) {
    if (shotId !== lastShotId) {
      lastShotId = shotId
      const mat = star.material as THREE.MeshBasicMaterial
      mat.map = starTex[Math.floor(random() * starTex.length)]
      const size = VIEWMODEL.flashSize * (0.8 + random() * 0.45)
      star.scale.setScalar(size)
      star.rotation.z = random() * Math.PI * 2
      halo.scale.setScalar(size * 4.2)
      const l = 0.06 + random() * 0.05
      for (const f of flames) f.scale.set(size * 0.55, l, 1)
      ejectFrom(brass[brassIndex])
      brassIndex = (brassIndex + 1) % brass.length
      puff()
    }
    const on = flash > 0.01
    for (const o of [star, halo, ...flames]) o.visible = on
    if (on) {
      ;(star.material as THREE.MeshBasicMaterial).opacity = flash
      ;(halo.material as THREE.MeshBasicMaterial).opacity = flash * 0.45
      ;(flames[0].material as THREE.MeshBasicMaterial).opacity = flash * 0.9
    }
    look.glow.value = glow * 9
    // The whole hall flares, and its walls throw that back over the hands.
    const { r, g, b } = VIEWMODEL.flashFill
    look.fill.value.setRGB(fill.r + r * glow, fill.g + g * glow, fill.b + b * glow)
    v3.copy(pistol.muzzle).applyMatrix4(gunPivot.matrix)
    look.glowPos.value.copy(v3)
    if (muzzleLight) muzzleLight.intensity = glow * VIEWMODEL.muzzleLight
  }

  function updateBrass(dt: number) {
    for (const b of brass) {
      if (b.age > 0.55) { b.o.visible = false; continue }
      b.age += dt
      b.v.y -= 9.8 * dt
      b.o.position.addScaledVector(b.v, dt)
      b.o.rotation.x += b.w.x * dt
      b.o.rotation.y += b.w.y * dt
      b.o.rotation.z += b.w.z * dt
    }
  }

  function puff() {
    if (!ctx) return
    const p = puffs[puffIndex]
    puffIndex = (puffIndex + 1) % puffs.length
    pistol.root.updateWorldMatrix(true, false)
    p.s.position.copy(pistol.muzzle).applyMatrix4(pistol.root.matrixWorld)
    // Drift along the bore and up.
    v3.set(0, 0, -1).transformDirection(pistol.root.matrixWorld)
    p.v.copy(v3).multiplyScalar(0.35).add(v4.set(0, 0.12, 0))
    p.age = 0
    p.s.visible = true
  }

  function updatePuffs(dt: number) {
    for (const p of puffs) {
      if (!p.s.visible) continue
      p.age += dt
      const t = p.age / 0.95
      if (t >= 1) { p.s.visible = false; continue }
      p.s.position.addScaledVector(p.v, dt)
      p.v.multiplyScalar(Math.exp(-2.5 * dt))
      p.s.scale.setScalar(0.05 + 0.24 * Math.sqrt(t))
      ;(p.s.material as THREE.SpriteMaterial).opacity = 0.2 * (1 - t) ** 1.6 * Math.min(1, t * 12)
    }
  }

  return Object.assign(hooks, { animator, rig })
}

/** Registry entry point (src/modes/bodycam-trial/registry.ts). */
export function registerBodycamModule(api: { register(module: WeaponHooks): void }): void {
  api.register(createBodycamWeapon())
}
