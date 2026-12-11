// One Blighthold session in Thornwick: everything made here is tracked and freed by dispose().
import * as THREE from 'three'
import { Tracker } from './memory.ts'
import type { BlightApp } from './app.ts'

export class World {
  readonly tracker = new Tracker()
  readonly root = new THREE.Group()
  time = 0
  constructor(readonly app: BlightApp) {
    this.root.name = 'thornwick'
    this.tracker.add(app.stage.scene, this.root)
    this.build()
  }

  /** Placeholder until Step 10: a ground and a few blocks with a made texture. */
  protected build(): void {
    const t = this.tracker
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d')!
    for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(30, 15%, ${15 + Math.random() * 15}%)`; g.fillRect(Math.random() * 256, Math.random() * 256, 12, 12) }
    const tex = t.track(new THREE.CanvasTexture(c))
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(20, 20)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.root.add(ground)
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), new THREE.MeshStandardMaterial({ color: 0x55504a }))
      b.position.set(Math.cos(i) * 15, 1.5, Math.sin(i) * 15)
      b.castShadow = true
      this.root.add(b)
    }
    t.track(this.root)
  }

  update(dt: number): void { this.time += dt }

  /** The app changed tier: systems that hold tier-sized things rebuild them here. */
  setTier(_t: string): void { /* filled in as systems arrive */ }

  dispose(): void { this.tracker.dispose() }
}
