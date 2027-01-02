import * as T from 'three'
import { generator } from '../../asylum.ts'
import { signs, windows, type Card } from './model.ts'

// The top half holds eight enamel signs. Frosted glass, the projected bars
// and the two lobes of sconce light share the bottom half.
function atlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const g = canvas.getContext('2d')!
  const rng = generator(329)
  signs.forEach((title, i) => {
    const x = (i % 2) * 256, y = Math.floor(i / 2) * 64
    g.fillStyle = i === 4 || i === 7 ? '#842f1b' : '#21332d'
    g.fillRect(x, y, 256, 64)
    g.strokeStyle = g.fillStyle = '#e1d1aa'
    g.lineWidth = 2
    g.strokeRect(x + 6, y + 6, 244, 52)
    g.textAlign = 'center'
    g.font = 'bold 32px sans-serif'
    g.fillText(title, x + 128, y + 44, 216)
    for (const dx of [13, 243]) g.fillRect(x + dx, y + 30, 4, 4)
  })
  const sky = g.createLinearGradient(0, 256, 0, 512)
  sky.addColorStop(0, '#64788a')
  sky.addColorStop(0.63, '#37485b')
  sky.addColorStop(1, '#131b24')
  g.fillStyle = sky
  g.fillRect(0, 256, 128, 256)
  // Out-of-focus branch silhouettes behind the dirty panes.
  function branch(x: number, y: number, angle: number, size: number) {
    const u = x + Math.sin(angle) * size, v = y - Math.cos(angle) * size
    g.lineWidth = size * 0.09
    g.strokeStyle = '#0e151b94'
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    g.stroke()
    if (size > 14) {
      branch(u, v, angle - rng(), size * 0.69)
      branch(u, v, angle + rng(), size * 0.73)
    }
  }
  g.save()
  g.beginPath()
  g.rect(0, 256, 128, 256)
  g.clip()
  branch(120, 517, -0.36, 88)
  branch(-9, 478, 0.5, 64)
  for (let i = 0; i < 340; i++) {
    g.fillStyle = rng() < 0.5 ? '#dbe7ec11' : '#11182021'
    g.fillRect(rng() * 128, 256 + rng() * 256, 0.6 + rng() * 3, rng() * 76)
  }
  g.restore()
  const pixels = g.getImageData(0, 0, 512, 512)
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const i = 4 * (512 * y + x)
    if (y < 256 || x < 128) {
      const dirt = (rng() - 0.56) * 31 - (rng() > 0.956 ? 52 : 0)
      for (let k = 0; k < 3; k++) pixels.data[i + k] += dirt
      continue
    }
    const v = (y - 384) / 124
    if (x < 256) {
      const u = (x - 192) / 49 + 0.19 * v
      const bars = Math.min(Math.abs(Math.cos(u * 5 * Math.PI)) * 1.7, 1)
      const transom = Math.min(1, Math.abs(Math.sin(v * 6.28)) * 3)
      const edge = Math.max(0, Math.min(1, (1 - Math.max(Math.abs(u), Math.abs(v))) * 9))
      pixels.data.set([115, 143, 176, 86 * edge * bars * transom * (0.83 + rng() * 0.3)], i)
    } else {
      const u = (x - 384) / 125
      const r = Math.hypot(u, v)
      const falloff = Math.max(1 - r, 0) ** 2
      const penumbra = Math.max(0, Math.min(1, (v * 0.38 - Math.abs(u)) / (0.05 + 0.28 * Math.abs(v))))
      const shadow = 1 - 0.74 * penumbra
      pixels.data.set([255, 201, 115, 198 * falloff * shadow * (0.87 + rng() * 0.26)], i)
    }
  }
  g.putImageData(pixels, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function surfaces(cards: Card[], material: T.Material) {
  const position: number[] = [], uv: number[] = [], indices: number[] = []
  for (const { cell, at, yaw, flat, width, height } of cards) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const left = cell < 8 ? (cell % 2) * 256 : (cell - 8) * 128
    const top = cell < 8 ? Math.floor(cell / 2) * 64 : 256
    const w = cell === 8 || cell === 9 ? 128 : 256, h = cell < 8 ? 64 : 256
    const first = position.length / 3
    for (const j of [0, 1]) for (const i of [0, 1]) {
      const x = (i - 0.5) * width, y = (j - 0.5) * height, z = flat ? -y : 0
      position.push(at[0] + x * c + z * s, at[1] + (flat ? 0 : y), at[2] - x * s + z * c)
      uv.push((left + 2 + (w - 4) * i) / 512, 1 - (top + 2 + (h - 4) * (1 - j)) / 512)
    }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, material)
  mesh.userData.bodycamNoCollide = true
  mesh.name = 'Ward inlay'
  return mesh
}

export function wardEffects(cards: Card[], low: boolean) {
  const map = atlas()
  const enamel = new T.MeshStandardMaterial({ map, roughness: 0.54, emissiveMap: map, emissive: 0x363636 })
  const panes = new T.MeshBasicMaterial({ map })
  const pools = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
  const meshes = [
    surfaces(cards.filter(c => c.cell < 8), enamel),
    surfaces(cards.filter(c => c.cell === 8), panes),
    surfaces(cards.filter(c => c.cell > 8), pools),
  ]
  const random = generator(771)
  const points = new T.BufferGeometry()
  const cloud: number[] = []
  for (const [x, z, yaw] of windows) {
    for (let i = 0; i < (low ? 28 : 63); i++) {
      const w = random() * 1.78 - 0.89, d = random() * 2.25 + 0.17
      cloud.push(x + w * Math.cos(yaw) + d * Math.sin(yaw), 0.28 + random() * 2.28, z - w * Math.sin(yaw) + d * Math.cos(yaw))
    }
  }
  points.setAttribute('position', new T.Float32BufferAttribute(cloud, 3))
  const motes = new T.PointsMaterial({ size: 0.012, color: 0x9cb8cd, transparent: true, opacity: 0.19, depthWrite: false })
  const dust = new T.Points(points, motes)
  dust.userData.bodycamNoCollide = true
  dust.name = 'Ward dust'
  return {
    objects: [...meshes, dust],
    drift(time: number) {
      dust.position.set(Math.sin(time * 0.32) * 0.09, Math.cos(time * 0.43) * 0.12, Math.sin(time * 0.26) * 0.08)
    },
    dispose() {
      map.dispose()
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.material.dispose() }
      points.dispose()
      motes.dispose()
    },
  }
}
