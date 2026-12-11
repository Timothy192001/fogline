// Drops (power-ups, plan Step 31). Rules: rules/drops.ts. A drop is a glowing emblem hovering where the zombie
// fell (a camera-facing sprite: its own painted badge over a soft glow, one draw call each, from a small pool),
// bobbing and pulsing, blinking in its last seconds. Walk into it to take it; the game does what it does.
import * as THREE from 'three'
import { groundAt } from './map.ts'
import { DROPS, DROP_KINDS, dropShow, type DropKind } from './rules/drops.ts'

interface Item { s: THREE.Sprite; kind: DropKind; age: number; on: boolean; y: number }

export class DropItems {
  private items: Item[] = []
  private tex = new Map<DropKind, THREE.Texture>()
  private time = 0
  /** Told when one is taken. */
  onTake?: (k: DropKind, at: THREE.Vector3) => void

  constructor(scene: THREE.Scene) {
    for (const k of DROP_KINDS) this.tex.set(k, badge(DROPS.kinds[k].short, DROPS.kinds[k].color))
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }))
      s.visible = false
      s.scale.setScalar(0.7)
      s.name = 'drop'
      scene.add(s)
      this.items.push({ s, kind: 'resupply', age: 0, on: false, y: 0 })
    }
  }

  /** Put a drop down at (x, z). */
  spawn(k: DropKind, x: number, z: number): void {
    const it = this.items.find((i) => !i.on) ?? this.items.reduce((a, b) => (a.age > b.age ? a : b))
    it.kind = k; it.age = 0; it.on = true
    it.y = groundAt(x, z) + 0.75
    it.s.position.set(x, it.y, z)
    it.s.material.map = this.tex.get(k)!
    it.s.material.needsUpdate = true
    it.s.visible = true
  }

  get active(): number { return this.items.filter((i) => i.on).length }

  update(dt: number, player: THREE.Vector3): void {
    this.time += dt
    for (const it of this.items) {
      if (!it.on) continue
      it.age += dt
      const sh = dropShow(it.age)
      if (sh.gone) { it.on = false; it.s.visible = false; continue }
      it.s.visible = sh.visible
      it.s.position.y = it.y + Math.sin(this.time * 2.4 + it.age) * 0.08
      it.s.scale.setScalar(0.62 + Math.sin(this.time * 5) * 0.06)
      const p = it.s.position
      if (Math.hypot(player.x - p.x, player.z - p.z) < DROPS.reach && Math.abs(player.y + 0.9 - p.y) < 1.6) {
        it.on = false; it.s.visible = false
        this.onTake?.(it.kind, p.clone())
      }
    }
  }

  clear(): void { for (const it of this.items) { it.on = false; it.s.visible = false } }
}

/** A drop's emblem: a ringed medallion with its letters, over a soft glow in its colour. */
function badge(text: string, color: string): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const glow = g.createRadialGradient(64, 64, 10, 64, 64, 64)
  glow.addColorStop(0, color); glow.addColorStop(0.45, color + '88'); glow.addColorStop(1, color + '00')
  g.fillStyle = glow; g.fillRect(0, 0, 128, 128)
  g.beginPath(); g.arc(64, 64, 34, 0, Math.PI * 2); g.fillStyle = '#1e1a14'; g.fill()
  g.lineWidth = 5; g.strokeStyle = color; g.stroke()
  g.beginPath(); g.arc(64, 64, 27, 0, Math.PI * 2); g.lineWidth = 1.5; g.stroke()
  g.fillStyle = '#f2ead2'; g.font = `bold ${text.length > 1 ? 26 : 34}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(text, 64, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
