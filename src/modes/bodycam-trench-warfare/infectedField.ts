import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Gore } from '../../engine/settings.ts'
import { BAYS, random } from './line.ts'
import { TRENCH } from './layout.ts'

// Pixel rectangles on a single sheet. Keep faces, cloth and the rough-sawn
// backs on the same material so even the distant markers cost one draw.
type Panel = readonly [number, number, number, number]
const board = (i: number): Panel => [0, i * 128, 512, 128]
const turn = (i: number): Panel => [512, i * 128, 256, 128]
const timber: Panel = [0, 896, 512, 128]
const backing: Panel = [512, 896, 256, 128]
const warning: Panel = [768, 0, 256, 448]
const rag: Panel = [768, 448, 256, 384]
const signal: Panel = [768, 832, 256, 192]

function paint(lite: boolean, gore: Gore) {
  const rand = random(3371)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = lite ? 512 : 1024
  const c = canvas.getContext('2d')!
  const scale = canvas.width / 1024
  c.scale(scale, scale)
  function panel([x, y, w, h]: Panel, color: string, draw: () => void) {
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.rect(0, 0, w, h)
    c.clip()
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    draw()
    // Weathered edges, pale scrapes and dark fibres breaking up the paint.
    for (let k = 0; k < 640; k++) {
      c.fillStyle = k % 3 ? '#1c120e56' : '#ebd2ac3a'
      const v = k % 2 ? h * rand() : (rand() < 0.5 ? 0 : h) + (rand() - 0.5) * 32
      c.fillRect(w * rand() - 20, v, 1 + rand() ** 3 * 65, 1 + rand() ** 5 * 4)
    }
    c.strokeStyle = '#130e0b91'
    c.lineWidth = 12
    c.strokeRect(0, 0, w, h)
    c.restore()
  }
  function arrow(x: number, dir: number) {
    c.save()
    c.translate(x, 64)
    c.scale(dir, 1)
    c.fillStyle = '#efbb53'
    c.fill(new Path2D('M-60 -11H10L-8 -44 60 0 -8 44 10 11H-60Z'))
    c.restore()
  }
  function bolts(width: number) {
    for (const x of [26, width - 26]) for (const y of [32, 96]) {
      for (const [r, color] of [[10, '#2c190aa3'], [6, '#181713'], [3, '#a39476']] as const) {
        c.fillStyle = color
        c.beginPath()
        c.arc(x, y + r * 0.4 - 4, r, 0, 2 * Math.PI)
        c.fill()
      }
    }
  }
  panel(timber, '#5b4931', () => {})
  panel(backing, '#2d2015', () => {})
  BAYS.forEach((_, i) => {
    const end = i === BAYS.length - 1
    panel(board(i), '#2d3029', () => {
      c.fillStyle = '#eee1bd'
      c.font = 'bold 94px sans-serif'
      c.fillText('BAY 0' + (i + 1), end ? 101 : 56, 98, 274)
      if (!end) arrow(405, 1)
      c.fillStyle = '#2f3028cc'
      c.fillRect(45, 63, 290, 4)
      bolts(512)
    })
    if (!end) panel(turn(i), '#33352d', () => { arrow(128, -1); bolts(256) })
  })

  // Salvaged sacking marked by a palm dragging down it. Leave gaps between
  // the pads of the fingers, and let only a few streaks reach the torn hem.
  for (const cloth of [warning, rag]) {
    panel(cloth, cloth === warning ? '#c6b28a' : '#9b8d70', () => {
      c.fillStyle = '#40341f30'
      for (let x = 0; x < 256; x += 3) c.fillRect(x, 0, 1, 448)
      if (cloth === warning) {
        c.fillStyle = '#331915'
        c.font = '900 86px sans-serif'
        c.fillText('KEEP', 22, 101, 212)
        c.fillText('OUT', 28, 179, 200)
      }
      c.translate(130, cloth === warning ? 311 : 177)
      c.rotate(cloth === warning ? -0.23 : 0.36)
      c.fillStyle = gore === 'full' ? '#60140fd6' : '#342617c2'
      for (const [x, y, w, h] of [[-9, 5, 36, 33], [17, 28, 18, 25], [-25, 30, 13, 19],
        [-46, -24, 11, 26], [-24, -50, 9, 37], [-2, -61, 9, 41], [19, -57, 9, 40], [37, -38, 8, 28]]) {
        c.beginPath()
        c.ellipse(x, y, w, h, x * 0.008, 0, 2 * Math.PI)
        c.fill()
        for (let k = 0; k < 13; k++) {
          c.globalAlpha = 0.15 + 0.45 * rand()
          c.fillRect(x + (rand() - 0.5) * w * 2, y, 1 + rand() * 4, rand() ** 3 * 214)
        }
        c.globalAlpha = 1
      }
      for (let i = 0; i < 210; i++) c.fillRect(rand() * 240 - 120, rand() * 300 - 113, 1 + rand() ** 3 * 5, 1 + rand() ** 6 * 26)
    })
  }
  panel(signal, '#207451', () => {
    c.fillStyle = '#ebe3b8'
    c.fillRect(0, 76, 256, 40)
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = lite ? 2 : 4
  return map
}

export function createInfectedField(scene: THREE.Scene, lite: boolean, gore: Gore = 'off') {
  const rand = random(881)
  const fixed: THREE.BufferGeometry[] = [], flags: THREE.BufferGeometry[] = []
  const map = paint(lite, gore)
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.94, side: THREE.DoubleSide })

  function face(g: THREE.BufferGeometry, panel: Panel, front = panel) {
    const uv = g.attributes.uv
    // Inset the UVs so mip filtering cannot pull in the adjacent stencil.
    for (let i = 0; i < uv.count; i++) {
      const [x, y, w, h] = g.attributes.normal.getZ(i) === 1 ? front : panel
      uv.setXY(i, (x + 5 + uv.getX(i) * (w - 10)) / 1024, 1 - (y + 5 + (1 - uv.getY(i)) * (h - 10)) / 1024)
    }
    return g
  }
  function plank(p: Panel, x: number, y: number, z: number, width: number) {
    const tilt = (rand() - 0.5) * 0.085
    const h = width * p[3] / p[2]
    const g = face(new THREE.BoxGeometry(width, h, 0.035), timber, p)
    // Nails go through to short battens buried in the sacks or pole revetment.
    for (const side of [-1, 1]) {
      const dx = side * width * (0.5 - 26 / p[2])
      fixed.push(face(new THREE.BoxGeometry(0.071, h + 0.08, 0.21), timber)
        .translate(x + dx, y + tilt * dx, z - 0.124))
    }
    fixed.push(g.rotateZ(tilt).translate(x, y, z))
  }
  function cloth(p: Panel, width: number, height: number) {
    const g = new THREE.PlaneGeometry(width, height, lite ? 12 : 24, lite ? 4 : 8)
    const { position: v, uv } = g.attributes
    for (let i = 0; i < v.count; i++) {
      const u = uv.getX(i), t = 1 - uv.getY(i)
      const tear = t === 1 ? height * 0.19 * rand() ** 3 : 0
      v.setXYZ(i, v.getX(i) + 0.022 * t * t, -height * t + tear - 0.018 * Math.sin(Math.PI * u),
        0.016 * t * Math.sin(21 * u + t) + 0.024 * t * t)
    }
    g.computeVertexNormals()
    return face(g, p)
  }

  for (const [i, z] of BAYS.entries()) {
    const end = z - 8
    // The full-quality traverses are faced in deep sandbags, low in poles.
    const front = end + (lite ? 0.083 : 0.231)
    // A dark lining behind the sacks stops daylight showing between courses.
    if (!lite) fixed.push(face(new THREE.BoxGeometry(1.87, 2.04, 0.26), backing).translate(-0.04, 0.94, end - 0.035))
    plank(board(i), 0, 1.77, front, 1.22)
    flags.push(cloth(signal, 0.35, 0.24).translate(0.08, 1.64, front + 0.01))
    if (i < BAYS.length - 1) plank(turn(i), 1.89, 1.56, end - 5.8 + 0.085, 0.62)
  }
  // A warning hung on the first firing step. What is left of two more
  // hangs further down the line, clear of the ladders and firing ports.
  for (const i of [0, 3, 5]) {
    const z = BAYS[i] - (i ? 2.3 : 0.46)
    const y = TRENCH.stepHeight + 1.06
    fixed.push(face(new THREE.BoxGeometry(0.055, 1.17, 0.06), timber).translate(-0.64, y - 0.51, z),
      face(new THREE.BoxGeometry(0.57, 0.058, 0.042), timber).translate(-0.64, y - 0.02, z + 0.047),
      cloth(i ? rag : warning, 0.49, 0.87).translate(-0.64, y, z + 0.072))
  }

  function batch(parts: THREE.BufferGeometry[], name: string) {
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, material)
    for (const part of parts) part.dispose()
    mesh.name = name
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const signs = batch(fixed, 'Fire bay markers')
  const perFlag = flags[0].index!.count
  const pennants = batch(flags, 'Secured bays')
  pennants.geometry.setDrawRange(0, 0)
  signs.castShadow = true
  // The repeating assault's section numbering is misleading on this route.
  const old = scene.getObjectsByProperty('name', 'Section board').filter(o => o.visible)
  for (const sign of old) sign.visible = false
  return {
    update(secured: number) { pennants.geometry.setDrawRange(0, perFlag * secured) },
    dispose() {
      for (const sign of old) sign.visible = true
      scene.remove(signs, pennants)
      signs.geometry.dispose()
      pennants.geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
