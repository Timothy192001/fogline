import type { Object3D, Scene, Vector3 } from 'three'
import { band, level, seeded, type ThroatCue } from './foley.ts'

interface WaterMap { data: Uint8Array; width: number }

// Sample the actual floor texture at the boot. Match tileSurface's two
// scales, linear filtering and repeat wrapping, even at negative world Z.
export function waterUnderfoot({ data, width }: WaterMap, x: number, z: number) {
  function sample(u: number, v: number, channel: number) {
    const a = (u - Math.floor(u)) * width - 0.5, b = (v - Math.floor(v)) * width - 0.5
    const i = Math.floor(a), j = Math.floor(b)
    const left = (i + width) % width, right = (i + 1) % width
    function row(y: number) {
      const start = y * width * 4 + channel
      return data[start + 4 * left] * (1 - (a - i)) + data[start + 4 * right] * (a - i)
    }
    return (row((j + width) % width) * (1 - (b - j)) + row((j + 1) % width) * (b - j)) / 255
  }
  const depth = sample(x * 0.13 + 0.41, z * 0.13 + 0.41, 2) + 0.1 * (sample(x * 1.3, z * 1.3, 1) - 0.5)
  const t = Math.max(0, Math.min(1, (depth - 0.57) / 0.11))
  return t * t * (3 - 2 * t)
}

const SPLASH = {
  drag: { volume: 0.19, rate: 0.72 },
  step: { volume: 0.29, rate: 0.92 },
  run: { volume: 0.51, rate: 1.12 },
}

/** A distance-based step cue can arrive mid-stride. Give the boot up to
 * 100 ms to land, consuming the cue on first contact, wet or dry. */
export class WetStep {
  private feet: { bone: Object3D; sole: number }[] = []
  private pending?: keyof typeof SPLASH
  private age = 0

  constructor(root: Object3D) {
    for (const name of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) {
      const bone = root.getObjectByName(name)
      // Ankle joints sit about 10 cm higher than the balls of the feet.
      if (bone) this.feet.push({ bone, sole: name.startsWith('foot') ? 0.1 : 0 })
    }
  }

  update(dt: number, cue: ThroatCue | undefined, entry: { root: Object3D; alive: boolean },
    scene: Scene, at: Vector3, playAt: (at: Vector3, sound: string, mix: { volume: number; rate: number; echo: number }) => void) {
    if (cue === 'step' || cue === 'drag' || cue === 'run') {
      this.pending = cue
      this.age = 0
    } else if (!this.pending) return
    else this.age += dt

    const { root, alive } = entry
    const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
    const map = hall?.userData.waterMap
    if (!map || !alive || !root.visible || this.age > 0.1) {
      this.pending = undefined
      return
    }

    let gap = Infinity, x = 0, z = 0
    for (const { bone, sole } of this.feet) {
      bone.getWorldPosition(at)
      const height = at.y - root.position.y - sole
      if (height < gap) {
        gap = height
        x = at.x
        z = at.z
      }
    }
    if (gap > 0.035) return
    const { volume, rate } = SPLASH[this.pending]
    this.pending = undefined
    const water = waterUnderfoot(map, x, z)
    if (water < 0.15) return
    playAt(at.set(x, root.position.y + 0.02, z), 'zombieSplash', { volume: volume * water, rate, echo: 0.38 })
  }
}

/** The boot already supplies the thud. A short wash of water breaks up
 * into individual drops, stretched out for a dragging foot. */
export function zombieSplash(sr: number, seed: number) {
  const random = seeded(seed), data = new Float32Array(Math.ceil(sr * 0.26))
  const rush = band(random, sr, 280, 2600), spray = band(random, sr, 1900, 7300)
  for (let i = 0; i < data.length; i++) {
    const t = i / sr
    data[i] = Math.min(1, t / 0.004) * (rush() * Math.exp(-t / 0.037) + 0.36 * spray() * Math.exp(-t / 0.021))
  }
  for (let n = 0; n < 24; n++) {
    const start = Math.floor(sr * (0.016 + 0.18 * random() ** 1.7))
    const hz = 510 + 2300 * random(), gain = 0.07 + 0.14 * random()
    for (let i = 0; i < sr * 0.05; i++) {
      const t = i / sr
      data[start + i] += gain * Math.sin(2 * Math.PI * hz * t * (1 + 7 * t)) * Math.exp(-t / 0.007)
    }
  }
  return level(data, 0.74)
}
