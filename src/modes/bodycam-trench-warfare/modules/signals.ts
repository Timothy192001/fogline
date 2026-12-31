// Signal rockets from the day's script ('flare' cues, ../mission.ts): a hiss
// and a climbing spark, then a coloured star hanging under its parachute in
// the overcast, drifting and sinking, with a thread of grey smoke above it.
// Theirs burn red, calling down their guns while they come at us; ours burn
// green-white, lifting our barrage onto their line while we are out in the
// open. By day they signal: they carry no light of their own onto the field
// and never dim it, so the bright overcast grade is left as it is.
import * as THREE from 'three'
import { PITCH } from '../assault.ts'
import { SOUND_EVENT, seeded, type SoundRequest } from '../mission.ts'
import type { TrenchAPI } from '../registry.ts'

export const FLARE = {
  /** Seconds climbing and burning. */
  climb: 1.7,
  burn: 9.5,
  /** Burst height (m) and fall under the parachute (m/s). */
  apex: 46,
  sink: 1.25,
  /** Star colours: theirs, ours. */
  theirs: 0xff5a3c,
  ours: 0xe2ffd8,
} as const

/** Brightness of a star `t` seconds after it burst: flares up, burns, gutters (0..1). */
export function flareLight(t: number): number {
  if (t < 0 || t > FLARE.burn) return 0
  const up = Math.min(1, t / 0.25)
  const out = Math.min(1, (FLARE.burn - t) / 2.2)
  const flicker = 0.9 + 0.06 * Math.sin(t * 23) + 0.04 * Math.sin(t * 57 + 1.3)
  return up * out * out * flicker
}

const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.12, 'rgba(255,250,235,0.85)')
  r.addColorStop(0.4, 'rgba(220,230,220,0.18)')
  r.addColorStop(1, 'rgba(200,210,200,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Rocket { glow: THREE.Sprite; trail: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; sway: number }

export function registerTrenchModule(api: TrenchAPI) {
  const { scene } = api
  const rand = seeded(1917)
  const glowMap = glowTexture()
  const trailMat = new THREE.MeshBasicMaterial({ color: 0x9a9c97, transparent: true, opacity: 0, depthWrite: false, fog: true })
  const trailGeo = new THREE.CylinderGeometry(0.25, 0.5, 1, 8, 1, true).translate(0, -0.5, 0)
  const materials: THREE.SpriteMaterial[] = []
  const root = new THREE.Group()
  root.name = 'Signal rockets'
  // Two pooled stars: rarely is more than one up at once.
  const rockets: Rocket[] = [0, 1].map(() => {
    // Plain blending: a saturated star reads against bright cloud, where an additive one washes out.
    const mat = new THREE.SpriteMaterial({ map: glowMap, color: FLARE.theirs, depthWrite: false, fog: false, transparent: true, toneMapped: false })
    materials.push(mat)
    const glow = new THREE.Sprite(mat)
    glow.visible = false
    const trail = new THREE.Mesh(trailGeo, trailMat)
    trail.visible = false
    root.add(glow, trail)
    return { glow, trail, from: new THREE.Vector3(), to: new THREE.Vector3(), t: Infinity, sway: 0 }
  })
  let next = 0

  api.register({
    order: 45,
    onInit() { scene.add(root) },
    onUpdate(dt, s) {
      root.visible = !s.dark
      for (const cue of s.mission.cues) {
        if (cue.kind !== 'flare') continue
        const f = rockets[next++ % rockets.length]
        f.from.set(cue.x, cue.ours ? 2.4 : 2.2, cue.z)
        // Fired up and out over no-man's-land, toward the middle of it.
        f.to.set(-PITCH / 2 + (rand() - 0.5) * 12, FLARE.apex + rand() * 10, cue.z + (rand() - 0.5) * 8)
        f.t = -FLARE.climb
        f.sway = rand() * 6
        materials[rockets.indexOf(f)].color.setHex(cue.ours ? FLARE.ours : FLARE.theirs)
        sound({ name: 'flare_up', at: [cue.x, 2, cue.z], volume: cue.ours ? 0.7 : 0.45, ref: 12, ambience: true })
      }
      let smoke = 0
      for (const f of rockets) {
        if (!Number.isFinite(f.t)) continue
        f.t += dt
        const { glow, trail } = f
        if (f.t < 0) {
          // Climbing on a thin arc of sparks.
          const k = 1 + f.t / FLARE.climb
          glow.position.lerpVectors(f.from, f.to, k).y = f.from.y + (f.to.y - f.from.y) * (1 - (1 - k) ** 2)
          glow.visible = true
          glow.scale.setScalar(0.7)
          trail.visible = false
          continue
        }
        if (f.t > FLARE.burn) {
          f.t = Infinity
          glow.visible = trail.visible = false
          continue
        }
        const k = flareLight(f.t)
        const y = f.to.y - FLARE.sink * f.t
        glow.position.set(f.to.x + Math.sin(f.t * 0.9 + f.sway) * 1.6, y, f.to.z + Math.cos(f.t * 0.7 + f.sway) * 1.1)
        glow.scale.setScalar(1.6 + 2.2 * k)
        glow.visible = k > 0.01
        // The smoke it leaves hanging above it.
        trail.visible = true
        trail.position.copy(glow.position)
        trail.position.y += 0.3
        trail.scale.set(1 + f.t * 0.12, Math.min(12, 2 + f.t * 1.6), 1 + f.t * 0.12)
        smoke = Math.max(smoke, 0.3 * Math.min(1, f.t) * Math.min(1, (FLARE.burn + 3 - f.t) / 4))
      }
      trailMat.opacity = smoke
    },
    dispose() {
      root.removeFromParent()
      for (const m of materials) m.dispose()
      trailMat.dispose()
      trailGeo.dispose()
      glowMap.dispose()
    },
  })
}
