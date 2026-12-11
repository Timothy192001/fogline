// Field Tonics on their posts (plan Step 29). Rules and numbers: rules/tonics.ts. Each post is a timber post with
// a small open-fronted crate of bottles in the tonic's colour, a painted name board, and a bulb on top that
// lights when the generator runs. The board is rolled per game (which tonic stands on which post). Drinking:
// the gun drops, the bottle comes up (viewmodel.drink), a cork pop, a gulp and a sharp breath.
import * as THREE from 'three'
import { bake } from './pickups.ts'
import { groundAt } from './map.ts'
import { TONICS, TonicSet, rollPosts, type TonicId, type TonicPost } from './rules/tonics.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

const FACE: Record<TonicPost['facing'], number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }

export class TonicPosts {
  readonly set = new TonicSet()
  readonly rolled: TonicId[] = rollPosts(Math.random)
  readonly posts: { def: TonicPost; id: TonicId; at: THREE.Vector3; board: THREE.MeshStandardMaterial; bulb: THREE.MeshBasicMaterial; root: THREE.Object3D }[] = []
  private lit = false

  constructor(scene: THREE.Scene, private audio: Audio) {
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.9 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a140e, roughness: 1 })
    const tin = new THREE.MeshStandardMaterial({ color: 0x2e302a, roughness: 0.6, metalness: 0.5 })
    TONICS.posts.forEach((def, i) => {
      const id = this.rolled[i]
      const T = TONICS.list[id]
      const root = new THREE.Group()
      const body = new THREE.Group()
      const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); body.add(o); return o
      }
      box(0.1, 1.75, 0.1, wood, 0, 0.875, -0.12) // the post
      // the crate: back, sides, top, bottom, a shelf; open to the front
      box(0.5, 0.42, 0.02, dark, 0, 1.12, -0.06)
      for (const sx of [-1, 1]) box(0.02, 0.42, 0.26, wood, sx * 0.25, 1.12, 0.06)
      for (const y of [0.9, 1.34]) box(0.52, 0.02, 0.28, wood, 0, y, 0.06)
      box(0.48, 0.015, 0.24, wood, 0, 1.12, 0.06)
      // bottles on both shelves, in the tonic's colour
      const glass = new THREE.MeshStandardMaterial({ color: T.color, roughness: 0.2, metalness: 0.1 })
      const label = new THREE.MeshStandardMaterial({ color: 0xd8ceb0, roughness: 0.9 })
      for (const [y, n] of [[0.91, 4], [1.13, 3]] as [number, number][]) {
        for (let k = 0; k < n; k++) {
          const x = -0.18 + k * (0.36 / (n - 1))
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.12, 8), glass); b.position.set(x, y + 0.07, 0.08); body.add(b)
          const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.022, 0.05, 6), glass); nk.position.set(x, y + 0.155, 0.08); body.add(nk)
          const l = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.002), label); l.position.set(x, y + 0.065, 0.111); body.add(l)
        }
      }
      // the lamp's tin shade on an arm over the board
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.07, 10, 1, true), tin); shade.position.set(0, 1.82, 0.08); body.add(shade)
      box(0.02, 0.02, 0.22, tin, 0, 1.86, -0.02)
      bake(body, true)
      root.add(body)
      // the name board (its own mesh: it glows a little once there's power)
      const boardMat = new THREE.MeshStandardMaterial({ map: boardTexture(T.name, T.cost, T.color), roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0 })
      boardMat.emissiveMap = boardMat.map
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.17, 0.02), boardMat)
      board.position.set(0, 1.5, 0.02)
      root.add(board)
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0x1a1812 })
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), bulbMat)
      bulb.position.set(0, 1.77, 0.08)
      root.add(bulb)
      root.position.set(def.x, groundAt(def.x, def.z), def.z)
      root.rotation.y = FACE[def.facing]
      root.name = `tonic-${id}`
      scene.add(root)
      this.posts.push({ def, id, at: root.position.clone(), board: boardMat, bulb: bulbMat, root })
    })
  }

  /** `powered()`: is the generator running? `open(area)`: is that area open? `drunk(id)`: the game applies it. */
  register(interact: Interact, spend: (cost: number, why: string) => boolean, powered: () => boolean, open: (area: string) => boolean, drink: (id: TonicId) => void): void {
    for (const p of this.posts) {
      const T = TONICS.list[p.id]
      interact.add({
        id: `tonic-${p.id}`, at: p.at.clone().setY(p.at.y + 1.1), radius: 1.4, button: 'DRINK',
        inReach: (q) => Math.hypot(q.x - p.at.x, q.z - p.at.z) < 1.4 && Math.abs(q.y - p.at.y) < 1,
        enabled: () => open(p.def.area) && !this.set.have.has(p.id),
        label: () => powered() ? `drink ${T.name}: ${T.blurb}` : `${T.name}: no power`,
        cost: () => powered() ? T.cost : 0,
        use: () => {
          const r = this.set.buy(p.id, (c) => spend(c, `tonic ${p.id}`), powered())
          if (r === 'nopower') return 'No power: start the generator'
          if (r === 'poor') { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${T.cost} needed` }
          if (r !== 'drunk') return
          this.audio.play('cork', { volume: 0.9, group: 'effects' })
          setTimeout(() => this.audio.play('gulp', { volume: 0.8, group: 'effects' }), 450)
          setTimeout(() => this.audio.play('breath', { volume: 0.9, group: 'effects', rate: 1.15 }), 1250)
          drink(p.id)
          return `${T.name}: ${T.blurb}`
        },
      })
    }
  }

  /** Light the boards and bulbs once there's power. */
  update(powered: boolean): void {
    if (powered === this.lit) return
    this.lit = powered
    for (const p of this.posts) {
      p.board.emissiveIntensity = powered ? 0.35 : 0
      p.bulb.color.set(powered ? 0xffd890 : 0x1a1812)
    }
  }
}

/** A painted board: the tonic's name in its colour on dark-stained wood, the price under it. */
function boardTexture(name: string, cost: number, color: string): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 80
  const g = c.getContext('2d')!
  g.fillStyle = '#2a2018'; g.fillRect(0, 0, 256, 80)
  g.strokeStyle = color; g.lineWidth = 4; g.strokeRect(6, 6, 244, 68)
  g.fillStyle = '#e6dcc0'; g.textAlign = 'center'
  g.font = 'bold 30px serif'; g.fillText(name.toUpperCase(), 128, 42)
  g.fillStyle = color; g.font = 'bold 20px sans-serif'; g.fillText(`${cost} PAY`, 128, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
