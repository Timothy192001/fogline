// Pillar 9: a distinct, code-made report for every Bodycam gun (pistol, pump
// gun, revolver, carbine), ringing in the room it is fired in, with the
// hands' handling and the spent cases on the floor in time with the guns.
//
// The sounds, rooms and engine live in ../arsenal/realGunSound/ and take plain
// options, so the trench game can share them. This file only listens:
//   - the host's shot and reload hooks;
//   - 'bodycam-weapon' ({ beat } from modules/weapon.ts, or { id, event }) and
//     'fogline-arsenal' ({ id, event }) window events for each gun's hands;
//   - scene.userData.foglineArsenal.active for which gun is up (pistol if none);
//   - a few rays from the chest for the room and the floor underfoot.
// A gun that never announces its handling follows schedules cut to the
// host's reload timer.
//
// Doubling: the chest-mic foley (modules/foley.ts) and the soundscape
// (modules/audio.ts) play their own pistol report, case and magazine clicks.
// While this module can play a gun in full, those sources are gated off inside
// their own hooks (see gate.ts) and everything else they play is untouched.
// Disposing restores the prototype and their sounds come back as they were.
import * as THREE from 'three'
import { reloadSound } from '../audioSynth.ts'
import { groupLevel } from '../../../engine/mix.ts'
import { reloadCues } from '../foley.ts'
import { SFX } from '../../../engine/sfx.ts'
import { modulePaths } from '../lifecycle.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { createGunAudio } from '../arsenal/realGunSound/engine.ts'
import { GunCuePlanner, parseWeaponEvent, type Scheduled } from '../arsenal/realGunSound/events.ts'
import { ReportGate, type StartLike } from '../arsenal/realGunSound/gate.ts'
import { gunFamily, type GunId } from '../arsenal/realGunSound/profiles.ts'
import { PROBE, RoomTracker, isArchitecture, surfaceOf, type ProbeAxis } from '../arsenal/realGunSound/rooms.ts'
import type { Surface } from '../arsenal/realGunSound/synth.ts'

declare global {
  interface Window {
    /** Read-only diagnostics for headless checks. */
    bodycamTrialGunAudio?: {
      gun(): string
      stats(): ReturnType<ReturnType<typeof createGunAudio>['stats']>
      gated(): { report: number; casing: number; reload: number; kept: number }
      surface(): Surface
      pending(): number
      peak(): number
    }
  }
}

/** The older sound modules on this build and not skipped by the URL. */
const SIBLINGS = import.meta.glob(['./foley.ts', './audio.ts'], { eager: true, import: 'registerBodycamModule' })
function running(name: 'foley' | 'audio', search: string) {
  const files = Object.keys(SIBLINGS).includes(`./${name}.ts`) ? { [`./modules/${name}.ts`]: {} } : {}
  return modulePaths(files, search).length > 0
}

/** Gate brackets: just before foley (30) and audio (31), just after them. */
const OPEN = 29.9, CLOSE = 31.1, MAIN = 32
/** Scheduled cues are handed to the audio clock this far ahead. */
const LOOKAHEAD = 0.05
const VIEWMODEL = 'Bodycam viewmodel'

type Arsenal = { active?: unknown }

export function registerBodycamModule(api: BodycamAPI): void {
  const { camera, scene, settings, state } = api
  const search = typeof location === 'undefined' ? '' : location.search
  const foley = running('foley', search), audio = running('audio', search)
  const phone = settings.quality === 'low' || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
  const muted = () => (settings as { muted?: unknown }).muted === true
  const engine = createGunAudio({ phone, level: () => groupLevel(settings, 'effects', document.hidden || muted()) })
  const planner = new GunCuePlanner()
  const gate = new ReportGate()
  const tracker = new RoomTracker('corridor')
  const off = new AbortController()
  const proto = typeof AudioBufferSourceNode === 'undefined' ? undefined : AudioBufferSourceNode.prototype as unknown as StartLike
  let undo: (() => void) | undefined
  let surface: Surface = 'tile'
  let wanted = false
  let printsFor = -1
  let switchedAt = -Infinity
  let probeIn = 0, scanIn = 0
  let architecture: THREE.Object3D[] = []
  // The older modules' own reload progress, mirrored to know which frames
  // they play a magazine click in (their onReload/onUpdate do the same sums).
  let mirror = 0, dry = false
  let diagnostics: Window['bodycamTrialGunAudio']

  const ray = new THREE.Raycaster()
  ray.far = PROBE.range
  const hits: THREE.Intersection[] = []
  const at = new THREE.Vector3(), way = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3()
  const up = new THREE.Vector3(), spot = new THREE.Vector3()
  const ear: [number, number, number] = [0, 0, 0], face: [number, number, number] = [0, 0, -1], top: [number, number, number] = [0, 1, 0]

  // ---- Which gun --------------------------------------------------------------

  function activeGun(): GunId {
    const arsenal = (scene.userData as { foglineArsenal?: Arsenal }).foglineArsenal
    return typeof arsenal?.active === 'string' ? gunFamily(arsenal.active) : planner.active
  }

  function followArsenal() {
    const gun = activeGun()
    if (gun === planner.active) return
    // The switcher changed the gun without telling us: still play the swap.
    play(planner.event({ gun, event: 'switch' }, state.time))
    switchedAt = state.time
  }

  // ---- Waking -------------------------------------------------------------------

  function wake() {
    if (document.hidden || off.signal.aborted) return
    wanted = true
    const c = engine.wake()
    if (c) {
      gate.mine = c
      learnPrints(c)
    }
  }

  /** Fingerprints of the older modules' magazine and slide sounds. */
  function learnPrints(c: AudioContext) {
    if (printsFor === c.sampleRate) return
    printsFor = c.sampleRate
    if (foley) {
      for (const rate of new Set([c.sampleRate, 44100, 48000])) {
        try {
          const offline = new OfflineAudioContext(1, 1, rate)
          for (const name of ['mag_out', 'mag_in', 'slide_back', 'slide_fwd']) {
            for (const buffer of SFX[name](offline)) gate.prints.add(rate, buffer.getChannelData(0))
          }
        } catch { /* no offline context: those clicks stay */ }
      }
      // The magazine hitting the floor is a recording: know it by its length.
      for (let i = 1; i <= 2; i++) {
        fetch(`${import.meta.env.BASE_URL}audio/clip_${i}.mp3`, { signal: off.signal })
          .then(reply => (reply.ok ? reply.arrayBuffer() : Promise.reject(new Error(String(reply.status)))))
          .then(data => c.decodeAudioData(data))
          .then(buffer => gate.prints.addLength(buffer.sampleRate, buffer.length))
          .catch(() => {})
      }
    } else if (audio) {
      // The soundscape plays the whole reload itself when foley is skipped.
      for (const kind of ['reach', 'release', 'clatter', 'seat', 'slide'] as const) {
        const salt = [...kind].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7)
        for (let i = 0; i < 2; i++) gate.prints.add(48000, reloadSound(48000, kind, (salt + 977 * i) >>> 0))
      }
    }
  }

  // ---- Gate ---------------------------------------------------------------------

  function openGate(phase: 'shot' | 'reload') {
    closeGate()
    if (!proto) return
    gate.open(phase)
    undo = gate.patch(proto)
  }

  function closeGate() {
    undo?.()
    undo = undefined
    gate.close()
  }

  // ---- Playing ------------------------------------------------------------------

  function play(list: Scheduled[]) {
    for (const s of list) {
      const delay = Math.max(0, s.at - state.time)
      const floor = s.cue.type !== 'handling'
      engine.cue(s, delay, surface, floor ? floorSpot(s.cue.type === 'magazine') : undefined)
    }
  }

  /** Cases land to the right, a magazine at the feet a little ahead. */
  function floorSpot(magazine: boolean): [number, number, number] {
    const { x, y, z } = state.player.position
    camera.getWorldDirection(fwd)
    fwd.y = 0
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1)
    fwd.normalize()
    right.set(-fwd.z, 0, fwd.x)
    spot.set(x, y + 0.02, z)
    if (magazine) spot.addScaledVector(fwd, 0.25).addScaledVector(right, -0.08)
    else spot.addScaledVector(right, 0.85).addScaledVector(fwd, 0.2)
    return [spot.x, spot.y, spot.z]
  }

  function onWeaponEvent(event: Event) {
    const parsed = parseWeaponEvent(event.type, (event as CustomEvent).detail, activeGun())
    if (!parsed) return
    if (parsed.event === 'switch') switchedAt = state.time
    play(planner.event(parsed, state.time))
  }

  // ---- Room ---------------------------------------------------------------------

  function scan() {
    architecture = scene.children.filter(o => o.visible && o !== camera && isArchitecture(o.name))
  }

  function visible(o: THREE.Object3D | null): boolean {
    for (; o; o = o.parent) if (!o.visible) return false
    return true
  }

  function cast(axis: ProbeAxis): number {
    camera.getWorldPosition(at)
    camera.getWorldDirection(fwd)
    fwd.y = 0
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1)
    fwd.normalize()
    if (axis === 'up') way.set(0, 1, 0)
    else if (axis === 'down') way.set(0, -1, 0)
    else if (axis === 'ahead') way.copy(fwd)
    else if (axis === 'behind') way.copy(fwd).negate()
    else way.set(axis === 'right' ? -fwd.z : fwd.z, 0, axis === 'right' ? fwd.x : -fwd.x)
    ray.set(at, way)
    hits.length = 0
    ray.intersectObjects(architecture, true, hits)
    for (const hit of hits) {
      const o = hit.object as THREE.Mesh
      if (!(o as { isMesh?: boolean }).isMesh || (o as { isSkinnedMesh?: boolean }).isSkinnedMesh || !visible(o)) continue
      if (axis === 'down') {
        const material = Array.isArray(o.material) ? o.material[0] : o.material
        const tagged = (o.userData as { surface?: unknown }).surface
        surface = surfaceOf(typeof tagged === 'string' ? tagged : undefined, o.name, material?.name)
      }
      return hit.distance
    }
    return Infinity
  }

  function probe(dt: number) {
    scanIn -= dt
    if (scanIn <= 0) {
      scanIn = 1
      scan()
    }
    if (!architecture.length) return
    probeIn -= dt
    if (probeIn > 0) return
    probeIn = phone ? PROBE.interval * 1.6 : PROBE.interval
    const axis = tracker.axis()
    if (tracker.record(axis, cast(axis))) engine.setRoom(tracker.room)
  }

  function listen() {
    camera.getWorldPosition(at)
    camera.getWorldDirection(way)
    up.set(0, 1, 0).transformDirection(camera.matrixWorld)
    ear[0] = at.x; ear[1] = at.y; ear[2] = at.z
    face[0] = way.x; face[1] = way.y; face[2] = way.z
    top[0] = up.x; top[1] = up.y; top[2] = up.z
    engine.listener(ear, face, top)
  }

  // ---- Hooks --------------------------------------------------------------------

  // Opens the gate for the older modules' hooks this frame or shot.
  api.register({
    order: OPEN,
    onShot() {
      const gun = activeGun()
      planner.active = gun
      const cues = planner.shot(gun, state.time)
      // Make one decision for both layers. While warming up, leave the
      // original shot and case intact. Silence both layers on mute.
      const silent = engine.syncLevel() === 0
      if ((foley || audio) && !proto) return
      if (!silent && !engine.report(gun)) return
      if (foley || audio) openGate('shot')
      if (!silent) play(cues)
    },
    onUpdate(_dt, { weapon }: BodycamState) {
      if (!mirror && !weapon.reloadRemaining) return
      const done = weapon.reloadRemaining > 0 ? 1 - weapon.reloadRemaining / weapon.reloadTime : mirror > 0 ? 1 : 0
      const due = reloadCues(mirror, done, dry).length > 0
      mirror = weapon.reloadRemaining > 0 ? done : 0
      if (due && (foley || audio) && (engine.syncLevel() === 0 || engine.canHandle())) openGate('reload')
    },
    dispose: closeGate,
  })

  api.register({
    order: CLOSE,
    onShot: closeGate,
    onUpdate: closeGate,
    dispose: closeGate,
  })

  api.register({
    order: MAIN,
    onInit() {
      const { signal } = off
      engine.prepare()
      for (const type of ['pointerdown', 'mousedown', 'touchend', 'keydown']) {
        window.addEventListener(type, wake, { signal, capture: true, passive: true })
      }
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) engine.suspend()
        else if (wanted) engine.resume()
      }, { signal })
      window.addEventListener('bodycam-weapon', onWeaponEvent, { signal })
      window.addEventListener('fogline-arsenal', onWeaponEvent, { signal })
      const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation
      if (activation?.hasBeenActive) wake()
      planner.active = activeGun()
      scan()
      window.bodycamTrialGunAudio = diagnostics = {
        gun: () => planner.active,
        stats: () => engine.stats(),
        gated: () => ({ ...gate.counts }),
        surface: () => surface,
        pending: () => planner.pending().length,
        peak: () => engine.takePeak(),
      }
    },
    onShot: closeGate,
    onReload({ weapon }) {
      dry = weapon.ammo === 0
      mirror = 0
      planner.reload(activeGun(), state.time, weapon)
    },
    onUpdate(dt) {
      closeGate()
      // The low-held viewmodel announces every beat of the pistol's hands.
      if (!planner.publishers.has('pistol') && camera.children.some(o => o.name === VIEWMODEL)) planner.publishers.add('pistol')
      if (state.time - switchedAt > 0.3) followArsenal()
      engine.update()
      if (!engine.context()) return
      listen()
      probe(dt)
      play(planner.due(state.time + LOOKAHEAD))
    },
    dispose() {
      closeGate()
      off.abort()
      planner.clear()
      engine.dispose()
      gate.mine = null
      if (diagnostics && window.bodycamTrialGunAudio === diagnostics) delete window.bodycamTrialGunAudio
    },
  })
}
