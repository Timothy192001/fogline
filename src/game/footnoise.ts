// Noise from moving (plan Step 12): footsteps, landings and ladders tell the dead where you are.
// Radii in NOISE.move (events.ts). ?debug draws the current noise as a faint ring under the player.
import * as THREE from 'three'
import type { FpsPlayer } from '../engine/fps.ts'
import { bus, NOISE, at } from './events.ts'

export class FootNoise {
  private t = 0
  private wasGrounded = true
  /** The last noise made (for the debug ring). */
  radius = 0
  /** Weather (Step 57): rain hides footsteps (x0.6). */
  mul = 1
  kind = ''
  private ring: THREE.Mesh | null = null
  private ringK = 0

  constructor(private player: FpsPlayer, scene: THREE.Scene | null) {
    if (scene) {
      this.ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xbfe0a0, transparent: true, opacity: 0.35, depthWrite: false, fog: false }))
      this.ring.visible = false
      scene.add(this.ring)
    }
  }

  private emit(kind: string): void {
    const [r0, loudness] = NOISE.move[kind]
    const radius = r0 * this.mul
    this.radius = radius
    this.kind = kind
    this.ringK = 1
    bus.emit('noise', { at: at(this.player.pos), radius, loudness, source: kind })
  }

  /** A vault: as loud as a landing. */
  vaulted(): void { this.emit('land') }

  update(dt: number): void {
    const p = this.player
    const g = p.move.grounded
    if (g && !this.wasGrounded) this.emit('land')
    this.wasGrounded = g
    this.t -= dt
    if (this.t <= 0) {
      const kind = p.climbing && p.speed > 0.2 ? 'ladder' : !g || p.speed < 0.4 ? '' : p.sprinting ? 'sprint' : p.crouching ? 'crouch' : 'walk'
      if (kind) { this.emit(kind); this.t = NOISE.stepEvery } else this.t = 0.1
    }
    if (this.ring) {
      this.ringK = Math.max(0, this.ringK - dt * 1.5)
      this.ring.visible = this.ringK > 0
      this.ring.position.set(p.pos.x, p.pos.y + 0.05, p.pos.z)
      this.ring.scale.setScalar(Math.max(0.1, this.radius))
      ;(this.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 * this.ringK
    }
  }
}
