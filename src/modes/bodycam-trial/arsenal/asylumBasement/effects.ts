import * as T from 'three'
import { decayNoise } from '../../asylum.ts'
import { leak, lamps } from './structure.ts'

function mistMap() {
  const side = 64, data = decayNoise(side)
  for (let i = 0; i < side * side; i++) {
    const x = (i % side + .5) / side * 2 - 1, y = (Math.floor(i / side) + .5) / side * 2 - 1
    data[4 * i + 3] = Math.round(data[4 * i] * Math.max(0, 1 - x * x - y * y) ** 2)
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = 255
  }
  const map = new T.DataTexture(data, side, side)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function effects({ reducedMotion }: { reducedMotion: boolean }) {
  const group = new T.Group()
  const map = mistMap()
  const haze = (color: number, opacity: number) => new T.SpriteMaterial({
    map, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false,
  })
  const amber = haze(0xffb561, .32), frost = haze(0xb2dded, .19)
  lamps.forEach((pos, i) => {
    const cold = i === 3 || i === 4
    const sprite = new T.Sprite(cold ? frost : amber)
    sprite.position.set(...pos)
    sprite.scale.set(cold ? 2 : 1.09, cold ? .73 : 1.09, 1)
    group.add(sprite)
  })
  const steam = Array.from({ length: 5 }, () => {
    const sprite = new T.Sprite(haze(0xd6dad9, 0))
    group.add(sprite)
    return sprite
  })
  const liquid = new T.MeshStandardMaterial({ color: 0x7d8d8a, roughness: .1, emissive: 0x141918 })
  const drop = new T.Mesh(new T.SphereGeometry(.012, 6, 4), liquid)
  group.add(drop)
  const fall = Math.sqrt(2 * leak.y / 9.81)
  const period = 1.12
  return {
    group,
    update(time: number) {
      const t = reducedMotion ? .38 : time
      for (let i = 0; i < steam.length; i++) {
        const puff = steam[i], age = (t * .41 + i / steam.length) % 1
        const size = .18 + age * 1.27
        puff.scale.set(size, size * 1.18, 1)
        puff.position.set(4.98 - age * .72, 1.22 + age * 1.48, 7.22 + Math.sin(i * 7 + age * 4) * age * .39)
        puff.material.rotation = i + age * .67
        puff.material.opacity = .23 * Math.sin(age * Math.PI)
      }
      const elapsed = t % period
      drop.visible = elapsed < fall
      drop.position.set(leak.x, leak.y - 4.905 * elapsed * elapsed, leak.z)
      drop.scale.y = 1.4 + elapsed * 5
      return reducedMotion ? 1 : ((elapsed + period - fall) % period) / period
    },
    dispose() {
      for (const puff of steam) puff.material.dispose()
      amber.dispose()
      frost.dispose()
      drop.geometry.dispose()
      liquid.dispose()
      map.dispose()
    },
  }
}
