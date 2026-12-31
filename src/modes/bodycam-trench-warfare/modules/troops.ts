// The day's own men (../troops.ts brains): their waves coming over from their
// support line, their main trench's garrison and gun, and our second file,
// who stand to between the firing line's squad (modules/infantry.ts) and go
// all the way over with the wearer. They wear the trench game's own soldier
// bodies (public/models soldier_*, rb_soldier_*), moving on the WW rifleman's
// retargeted clips (engine/wwmoves.ts): walking, running stooped, kneeling to
// fire, ducking below a parapet. Ours wear khaki and the brimmed helmet; theirs
// field grey and a deep, flared one. Everyone is plastered in mud to the knee
// and grimed to the eyes. Rifles are the trench game's own, held between the
// hands. The wearer's rounds strike their bodies (the same capsules as the
// Bodycam Trial's dead), and a man killed goes down limp onto the real ground.
import * as THREE from 'three'
import { Body } from '../../../engine/body.ts'
import { loadCharacter, setDetail, updateDetail, type Character } from '../../../engine/character.ts'
import { poseHands } from '../../../engine/hands.ts'
import { RAGDOLL, Ragdoll } from '../../../engine/ragdoll.ts'
import { movesUrl } from '../../../engine/wwmoves.ts'
import { dress } from '../../../game/gear.ts'
import { buildGun } from '../../../game/guns.ts'
import { firstHit, type Capsule, type Vec } from '../../bodycam-trial/zombieBrain.ts'
import { meterBeam } from '../../bodycam-trial/asylumMaterials.ts'
import { Battle, type Act, type Man, type Part, type Wearer } from '../troops.ts'
import { FIELD, craterCover, fieldHeight, inEnemyTrench } from '../field.ts'
import { exposure } from '../ground.ts'
import { TRENCH, floorAt, inTrench } from '../layout.ts'
import { PHASES, SOUND_EVENT, WOUND_EVENT, type SoundRequest, type Wound } from '../mission.ts'
import { ROUND_EVENT, type Round } from './rifle.ts'
import { SPURT_EVENT, type Spurt } from './barrage.ts'
import type { TrenchAPI, TrenchContext } from '../registry.ts'

const OURS = ['soldier_1', 'soldier_3', 'rb_soldier', 'soldier_5']
const THEIRS = ['soldier_2', 'rb_soldier_2', 'soldier_4', 'rb_soldier_3', 'soldier_6']

/** Mean linear colour of the cloth in the models' own textures (partnerUniform.ts). */
const KHAKI = [0.125, 0.087, 0.033] as const
/** What the cloth should average instead: our worn khaki, their field grey. */
export const CLOTH = {
  ours: [0.085, 0.066, 0.034],
  theirs: [0.052, 0.056, 0.047],
} as const

/** Bones at the ends of each hit capsule; the head's runs on past its bone. */
const BODY: [from: string, to: string, radius: number, part: Part][] = [
  ['neck_01', 'Head', 0.13, 'head'],
  ['pelvis', 'spine_03', 0.17, 'torso'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, Part][] => [
    ['upperarm', 'lowerarm', 0.06, 'limb'], ['lowerarm', 'hand', 0.055, 'limb'],
    ['thigh', 'calf', 0.095, 'limb'], ['calf', 'foot', 0.07, 'limb'],
  ].map(([a, b, r, p]) => [`${a}_${s}`, `${b}_${s}`, r, p] as [string, string, number, Part])),
]

const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))
const spurt = (detail: Spurt) => window.dispatchEvent(new CustomEvent(SPURT_EVENT, { detail }))

/** Mud to the knees, splashed higher, and grime over everything: a shader
 * patch on the model's own material, keyed on the bind-pose height. */
function muddy(m: THREE.MeshStandardMaterial, skin: boolean, knee: number) {
  const before = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer)
    shader.uniforms.mudKnee = { value: knee }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMud;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMud = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMud;\nuniform float mudKnee;')
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        float mudN = sin(vMud.x * 41.0 + vMud.z * 17.0) * sin(vMud.z * 37.0 - vMud.y * 23.0) * 0.5
          + sin((vMud.x + vMud.y) * 13.0) * 0.25;
        float caked = 1.0 - smoothstep(mudKnee * 0.75, mudKnee * 1.25, vMud.y + mudN * 0.12);
        float splash = (1.0 - smoothstep(mudKnee, mudKnee * 2.2, vMud.y)) * smoothstep(0.35, 0.6, mudN);
        float mud = clamp(caked + splash * 0.6, 0.0, 1.0) * ${skin ? '0.55' : '0.92'};
        diffuseColor.rgb *= ${skin ? '0.66' : '0.78'}; // grime, everywhere
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.042, 0.03), mud);
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        // Wet mud shines a little where it is thick; dry cloth does not.
        roughnessFactor = mix(roughnessFactor, 0.5, clamp(caked, 0.0, 1.0) * 0.6);
      `)
    // Metered like the trial's dead, or a man an arm's length from the chest lamp burns out white.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
  }
  m.customProgramCacheKey = () => `${key}|btw-mud-${skin ? 'skin' : 'cloth'}`
}

/** Their helmet: a deep steel bowl flaring out over the neck and ears. */
function enemyHelmet(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2)
    pts.push(new THREE.Vector2(Math.sin(a) * 0.108, 0.1 * Math.cos(a) ** 1.1))
  }
  pts.push(new THREE.Vector2(0.112, -0.03), new THREE.Vector2(0.125, -0.06), new THREE.Vector2(0.14, -0.072), new THREE.Vector2(0.142, -0.078))
  const g = new THREE.LatheGeometry(pts, 20)
  // Cut the front up into a short peak over the eyes; the skirt stays deep at the back.
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i)
    if (y < 0 && z > 0) p.setY(i, y * (1 - 0.6 * (z / 0.14)))
  }
  g.computeVertexNormals()
  return g
}

interface Actor {
  man: Man
  c: Character
  body: Body
  rifle: THREE.Object3D
  muzzle: THREE.Vector3
  gripR: THREE.Vector3
  ragdoll: Ragdoll | null
  limp: boolean
  fell: boolean
  lunge: number
  flash: THREE.Sprite
}

function createTroops(ctx: TrenchContext) {
  const { scene, camera, state, settings } = ctx
  const lite = settings.quality === 'low'
  const rich = settings.quality === 'high'
  // The firing line (modules/infantry.ts) already has our squad on the step and
  // their forward line out in front; on phones this file adds only the enemy.
  const counts = lite ? { attackers: 3, defenders: 3, friends: 0 } : rich ? { attackers: 6, defenders: 5, friends: 3 } : { attackers: 5, defenders: 4, friends: 2 }
  const battle = new Battle(counts)
  const actors = new Map<number, Actor>()
  const wasLimp = RAGDOLL.on
  RAGDOLL.on = !lite
  let gone = false

  // One template rifle; every man carries a copy sharing its geometry.
  const gun = buildGun('rifle', { lite: true })
  const helmetGeo = enemyHelmet()
  // Painted steel, dulled with mud: it should not mirror the chest lamp.
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x34382f, roughness: 0.78, metalness: 0.18 })
  // Muzzle flashes: a shared sprite look and one light that jumps to the latest shot.
  const flashTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,248,220,1)')
    r.addColorStop(0.25, 'rgba(255,190,90,0.8)')
    r.addColorStop(1, 'rgba(255,120,40,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  })()
  const flashMat = new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })
  const flashLight = new THREE.PointLight(0xffb066, 0, 14, 2)
  flashLight.name = 'Rifle flashes out in the dark'
  scene.add(flashLight)
  state.lights.push(flashLight)

  const ground = (x: number, z: number) => inEnemyTrench(x, z) ? TRENCH.mud + 0.02 : inTrench(x, z) ? floorAt(x, z) : x < FIELD.seam ? fieldHeight(x, z) : TRENCH.ground

  async function load(man: Man, id: string) {
    const c = await loadCharacter(`models/${id}.json`, { lod: true, moves: movesUrl() })
    if (gone) return
    const ours = man.side === 'ours'
    const tint = CLOTH[man.side]
    const gear = dress(c, { helmet: true })
    if (!ours) for (const g of gear) if (g.userData.helmet) {
      const h = g as THREE.Mesh
      h.geometry = helmetGeo
      h.material = helmetMat
      h.position.y += 0.012
      for (const child of [...h.children]) h.remove(child) // their chin strap is a different kit
    }
    const knee = 0.5 * (c.meta.builtHeight ?? c.meta.height)
    for (const mesh of [...c.detail.high, ...c.detail.low, ...c.detail.far]) {
      const m = mesh.material as THREE.MeshStandardMaterial
      if (!m.isMeshStandardMaterial) continue
      const skin = m.name === 'mh_skin'
      if (m.name === 'mh_outfit') m.color.setRGB(tint[0] / KHAKI[0], tint[1] / KHAKI[1], tint[2] / KHAKI[2])
      muddy(m, skin, knee)
    }
    // Late-loading simpler levels get the same treatment.
    void c.detail.loaded?.then(() => {
      for (const mesh of [...c.detail.low, ...c.detail.far]) {
        const m = mesh.material as THREE.MeshStandardMaterial
        if (!m.isMeshStandardMaterial || m.customProgramCacheKey().includes('btw-mud')) continue
        if (m.name === 'mh_outfit') m.color.setRGB(tint[0] / KHAKI[0], tint[1] / KHAKI[1], tint[2] / KHAKI[2])
        muddy(m, m.name === 'mh_skin', knee)
      }
    })
    if (lite) setDetail(c, 'low')
    const body = new Body(c)
    body.play('Idle_Combat', 0)
    const rifle = gun.root.clone()
    rifle.traverse(o => { o.castShadow = !lite; o.frustumCulled = true })
    const flash = new THREE.Sprite(flashMat)
    flash.visible = false
    scene.add(c.root, rifle, flash)
    actors.set(man.id, {
      man, c, body, rifle, muzzle: gun.muzzle, gripR: gun.gripR, ragdoll: RAGDOLL.on ? new Ragdoll(c, ground) : null,
      limp: false, fell: false, lunge: 0, flash,
    })
  }

  // Bodies: one model each, ours from our list, theirs from theirs.
  battle.men.forEach((man, i) => {
    const list = man.side === 'ours' ? OURS : THEIRS
    load(man, list[i % list.length]).catch(error => console.warn('Bodycam Trench Warfare: a soldier did not load', error))
  })

  // Where the day starts decides who is where.
  const start = PHASES.indexOf(state.mission.phase)
  battle.manOurLine()
  let theirLine = false
  if (start >= PHASES.indexOf('bombard')) { battle.manTheirLine(); theirLine = true }
  if (start >= PHASES.indexOf('whistle') && start <= PHASES.indexOf('storm')) battle.over()

  const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3(), eye = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const FORWARD = new THREE.Vector3(0, 0, -1)

  function capsules(a: Actor): Capsule[] {
    a.c.root.updateWorldMatrix(true, true)
    return BODY.flatMap(([from, to, radius, part]) => {
      const b0 = a.c.bones.get(from), b1 = a.c.bones.get(to)
      if (!b0 || !b1) return []
      b0.getWorldPosition(v)
      b1.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
      return [{ a: v.toArray() as unknown as Vec, b: w.toArray() as unknown as Vec, radius, part }]
    })
  }

  /** The wearer's round: the nearest man along it, nearer than the ground. */
  function round(e: Event) {
    const r = (e as CustomEvent<Round>).detail
    let best: { a: Actor; distance: number; part: Part } | null = null
    for (const a of actors.values()) {
      const t = a.man.task
      if (t === 'dead' || t === 'idle' || !a.c.root.visible) continue
      const dx = a.man.x - r.from[0], dz = a.man.z - r.from[2]
      // Only men roughly along the line of the shot get the full test.
      const along = dx * r.way[0] + dz * r.way[2]
      if (along < 0 || along > r.distance + 1 || Math.abs(dx * r.way[2] - dz * r.way[0]) > 1.5) continue
      const hit = firstHit(r.from, r.way, capsules(a))
      if (hit && hit.distance < r.distance && (!best || hit.distance < best.distance)) best = { a, ...hit }
    }
    if (!best) return
    r.struck = true
    const at: [number, number, number] = [r.from[0] + r.way[0] * best.distance, r.from[1] + r.way[1] * best.distance, r.from[2] + r.way[2] * best.distance]
    const acts: Act[] = []
    battle.hit(best.a.man, best.part, r.way[0], r.way[2], acts)
    sound({ name: 'flesh', at, volume: 0.9, ref: 3 })
    handle(acts)
  }
  window.addEventListener(ROUND_EVENT, round)

  function muzzleOf(a: Actor | undefined, man: Man, out: THREE.Vector3) {
    if (a) return out.copy(a.muzzle).applyMatrix4(a.rifle.matrixWorld)
    return out.set(man.x, man.y + 1.4, man.z)
  }

  function flashAt(a: Actor | undefined, man: Man, big: number) {
    muzzleOf(a, man, v)
    flashLight.position.copy(v)
    flashLight.intensity = 90 * big
    if (a) {
      a.flash.position.copy(v)
      a.flash.scale.setScalar(0.45 * big + Math.random() * 0.2)
      a.flash.visible = true
    }
  }

  function handle(acts: Act[]) {
    camera.getWorldPosition(eye)
    const p = state.player.position
    for (const act of acts) {
      const a = actors.get(act.man.id)
      switch (act.kind) {
        case 'shot': {
          flashAt(a, act.man, 1)
          const d = Math.hypot(act.man.x - eye.x, act.man.z - eye.z)
          sound({ name: d > 26 ? 'rifle_far' : 'rifle', at: [act.man.x, act.man.y + 1.4, act.man.z], volume: d > 26 ? 0.8 : 0.75, ref: 6, rate: 0.95 + Math.random() * 0.1 })
          if (act.hit === 'wearer') {
            const wound: Wound = { amount: 0.3 + Math.random() * 0.14, x: act.man.x, z: act.man.z, kind: 'round' }
            window.dispatchEvent(new CustomEvent(WOUND_EVENT, { detail: wound }))
          } else {
            const [x, y, z] = act.at
            const near = Math.hypot(x - p.x, z - p.z)
            // The crack of a round going past, close.
            if (near < 4) sound({ name: Math.random() < 0.5 ? 'ricochet' : 'ping', at: [x, y, z], volume: 0.5, rate: 1.1 + Math.random() * 0.3, ref: 2 })
            if (!act.hit) spurt({ x, y: ground(x, z), z, size: 0.6 })
          }
          break
        }
        case 'round': {
          flashAt(a, act.man, 1.4)
          if (Math.random() < 0.55) sound({ name: 'mg', at: [act.man.x, act.man.y + 1.2, act.man.z], volume: 0.7, ref: 10 })
          const [x, y, z] = act.at
          if (act.hit) {
            const wound: Wound = { amount: 0.26 + Math.random() * 0.1, x: act.man.x, z: act.man.z, kind: 'round' }
            window.dispatchEvent(new CustomEvent(WOUND_EVENT, { detail: wound }))
          } else {
            spurt({ x, y, z, size: 0.8 })
            if (Math.hypot(x - p.x, z - p.z) < 5) sound({ name: Math.random() < 0.6 ? 'ricochet' : 'thud', at: [x, y + 0.3, z], volume: 0.6, ref: 2.5 })
          }
          break
        }
        case 'stab': {
          if (a) a.lunge = 0.32
          const wound: Wound = { amount: 0.42, x: act.man.x, z: act.man.z, kind: 'bayonet' }
          window.dispatchEvent(new CustomEvent(WOUND_EVENT, { detail: wound }))
          sound({ name: 'stab', volume: 1 })
          break
        }
        case 'killed': {
          if (!a) break
          const f = act.man.fall
          const push = f.part === 'head' ? 1.0 : 1.7
          a.limp = !!a.ragdoll && a.ragdoll.start(v.set(f.x * push, 0.25, f.z * push))
          if (!a.limp) a.body.playOnce('Death01', 0.12)
          a.fell = true
          break
        }
        case 'jump': {
          sound({ name: 'thud', at: [act.man.x, act.man.y + 0.3, act.man.z], volume: 0.7, ref: 4 })
          break
        }
      }
    }
  }

  /** Clip for what he is doing, and its rate for his ground speed. */
  function animate(a: Actor, dt: number) {
    const { man, body } = a
    let clip = 'Idle_Combat', rate = 1
    switch (man.task) {
      case 'advance': clip = man.low > 0.5 ? 'Crouch_Walk' : 'Walk_Forward'; rate = Math.max(0.5, man.speed / 1.4); break
      case 'rush': clip = 'Run_Sprint'; rate = Math.max(0.7, man.speed / 3.6); break
      case 'kneel': case 'snagged': clip = 'Crouch_Idle'; break
      case 'line': clip = man.low > 0.3 ? 'Crouch_Idle' : 'Idle_Combat'; break
      case 'climb': clip = man.timer < 0 ? 'Crouch_Idle' : 'Crouch_Walk'; rate = 1.2; break
      case 'raid': clip = man.speed > 1.2 ? 'Run_Sprint' : 'Idle_Combat'; rate = Math.max(0.7, man.speed / 3.2); break
      default: break
    }
    if (!a.c.clips.has(clip)) clip = man.speed > 2.5 ? 'Sprint_Loop' : man.speed > 0.3 ? 'Walk_Loop' : 'Idle_Loop'
    body.play(clip, 0.25, rate)
    body.update(dt)
    if (man.task === 'snagged') {
      // Tearing at the barbs: the body wrenches side to side.
      const t = state.time * 7 + man.id
      body.twist('spine_02', axis.set(0, 1, 0), 0.35 * Math.sin(t))
      body.twist('spine_01', axis.set(1, 0, 0), 0.2 * Math.sin(t * 1.3))
    }
  }

  /** The rifle between his hands: butt at the right, barrel out through the left. */
  function placeRifle(a: Actor) {
    const hr = a.c.bones.get('hand_r'), hl = a.c.bones.get('hand_l')
    if (!hr || !hl) return
    hr.getWorldPosition(v)
    hl.getWorldPosition(w)
    axis.subVectors(w, v)
    if (axis.lengthSq() < 1e-4) axis.set(Math.sin(a.man.heading), 0, Math.cos(a.man.heading))
    q.setFromUnitVectors(FORWARD, axis.normalize())
    a.rifle.quaternion.copy(q)
    a.rifle.position.copy(v).sub(w.copy(a.gripR).applyQuaternion(q))
    a.rifle.updateMatrixWorld(true)
  }

  function canReuse(m: Man) {
    // Bodies are only cleared out of sight: far off in the dark, or behind the wearer.
    const d = Math.hypot(m.x - eye.x, m.z - eye.z)
    camera.getWorldDirection(v)
    return d > 24 || (m.x - eye.x) * v.x + (m.z - eye.z) * v.z < -1
  }

  return {
    update(dt: number) {
      const s = state
      camera.getWorldPosition(eye)
      for (const cue of s.mission.cues) {
        if (cue.kind === 'wave') battle.wave(cue.count, s.player.position.z)
        if (cue.kind === 'over') battle.over()
      }
      if (!theirLine && (s.mission.phase === 'lull' || s.mission.phase === 'bombard' || s.mission.phase === 'whistle')) {
        battle.manTheirLine()
        theirLine = true
      }
      const p = s.player.position
      const wearer: Wearer = {
        x: p.x, y: p.y, z: p.z, zone: s.player.zone, dead: s.player.hurt >= 1,
        exposure: exposure(s.player.zone, s.player.zone === 'field' ? craterCover(p.x, p.z) : 0),
      }
      handle(battle.step(dt, wearer, canReuse))
      s.mission.enemy = {
        attackers: battle.alive('attacker'), pending: battle.pending,
        raiders: battle.raiders(), defenders: battle.defendersLeft(),
      }
      flashLight.intensity *= Math.exp(-40 * dt)
      for (const a of actors.values()) {
        const { man, c } = a
        a.flash.visible = a.flash.visible && man.fired < 0.05
        c.root.visible = man.task !== 'idle'
        a.rifle.visible = c.root.visible && !(man.task === 'dead' && a.limp)
        if (!c.root.visible) continue
        if (man.task === 'dead') {
          if (a.limp && a.ragdoll) {
            for (let left = dt; left > 0 && a.ragdoll.running; left -= 1 / 60) a.ragdoll.update(Math.min(left, 1 / 60))
          } else a.body.update(dt)
          if (!a.limp) placeRifle(a)
          if (man.timer < 0.05 && !a.limp) c.root.position.y = ground(man.x, man.z)
          continue
        }
        if (a.fell) {
          // Sent out again after being cleared away: back on his feet.
          a.fell = a.limp = false
          a.ragdoll?.reset()
        }
        a.lunge = Math.max(0, a.lunge - dt)
        const thrust = Math.sin(Math.PI * Math.min(1, a.lunge / 0.32)) * 0.35
        c.root.position.set(man.x + Math.sin(man.heading) * thrust, man.y, man.z + Math.cos(man.heading) * thrust)
        // Ducked below their parapet, or bent double through the wire.
        // Theirs duck right down below their parapet between shots; ours just crouch on the step.
        if (man.task === 'line' && man.side === 'theirs') c.root.position.y -= man.low * 0.55
        c.root.rotation.y = man.heading
        animate(a, dt)
        const dist = c.root.position.distanceTo(eye)
        if (!lite) updateDetail(c, camera)
        poseHands(a.body, dt, dist, 'grip', man.fired < 0.3 ? 'trigger' : 'grip')
        placeRifle(a)
        a.ragdoll?.track(dt)
      }
    },
    dispose() {
      gone = true
      window.removeEventListener(ROUND_EVENT, round)
      RAGDOLL.on = wasLimp
      for (const a of actors.values()) {
        a.ragdoll?.stop()
        a.body.mixer.stopAllAction()
        a.c.root.removeFromParent()
        a.rifle.removeFromParent()
        a.flash.removeFromParent()
        const skeletons = new Set<THREE.Skeleton>()
        for (const mesh of [...a.c.detail.high, ...a.c.detail.low, ...a.c.detail.far]) {
          skeletons.add(mesh.skeleton)
          ;(mesh.material as THREE.Material).dispose()
        }
        for (const sk of skeletons) sk.dispose()
      }
      actors.clear()
      scene.remove(flashLight)
      const i = state.lights.indexOf(flashLight)
      if (i >= 0) state.lights.splice(i, 1)
      flashLight.dispose()
      gun.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
      helmetGeo.dispose()
      helmetMat.dispose()
      flashMat.dispose()
      flashTex.dispose()
      state.mission.enemy = { attackers: 0, pending: 0, raiders: 0, defenders: 0 }
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let troops: ReturnType<typeof createTroops> | undefined
  api.register({
    order: 10, // after the script's cues and the chest camera, before the rifle and the barrage
    onInit(ctx) { troops = createTroops(ctx) },
    onUpdate(dt) { troops?.update(dt) },
    dispose() {
      troops?.dispose()
      troops = undefined
    },
  })
}
