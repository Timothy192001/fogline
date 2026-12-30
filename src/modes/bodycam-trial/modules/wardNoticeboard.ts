import * as THREE from 'three'
import { generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { wardAttachment } from '../wardGenerator.ts'
import { ATLAS, BOARD, FORMS, buildWardNoticeboard } from '../wardNoticeboard.ts'

type Ink = CanvasRenderingContext2D

function backing(ctx: Ink, random: () => number) {
  const { x, y, width, height } = ATLAS.backing
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width / BOARD.width, height / BOARD.height)
  const felt = ctx.createRadialGradient(520, 365, 60, 565, 410, 630)
  felt.addColorStop(0, '#39332a')
  felt.addColorStop(1, '#201d18')
  ctx.fillStyle = felt
  ctx.fillRect(-20, -30, 1170, 880)
  // Scars left by old tacks, with a little lip of displaced fibre.
  for (let i = 0; i < 125; i++) {
    const px = 70 + random() * 990, py = 68 + random() * 660
    ctx.fillStyle = '#786647'
    ctx.fillRect(px, py + 2, 3, 3)
    ctx.fillStyle = '#16140f'
    ctx.fillRect(px, py, 3, 4)
  }
  ctx.shadowBlur = 13
  ctx.shadowColor = '#080601'
  ctx.strokeStyle = '#0c0803'
  ctx.lineWidth = BOARD.rim * 2
  ctx.strokeRect(0, 0, BOARD.width, BOARD.height)
  // Contact occlusion survives low resolution shadow maps. The lifted tip
  // leaves a wider soft patch under the dynamic shadow of the curled paper.
  for (const f of FORMS) {
    ctx.save()
    ctx.translate(f.x, f.y)
    ctx.rotate(f.angle)
    ctx.fillStyle = '#100c08'
    ctx.shadowBlur = 6
    if (f.curl) {
      ctx.fillRect(3, 5, f.width - 55, f.height)
      ctx.fillRect(f.width - 54, 5, 57, f.height - 55)
      const x = f.width - 32, y = f.height - 32
      const shade = ctx.createRadialGradient(x, y, 15, x, y, 65)
      shade.addColorStop(0, '#090603df')
      shade.addColorStop(1, '#09060300')
      ctx.shadowBlur = 0
      ctx.fillStyle = shade
      ctx.fillRect(x - 65, y - 65, 130, 130)
    } else ctx.fillRect(3, 5, f.width, f.height)
    ctx.restore()
  }
  ctx.restore()
}

function ledger(ctx: Ink, i: number, random: () => number) {
  const page = ATLAS.page(i)
  ctx.save()
  ctx.translate(page.x, page.y)
  const paper = ctx.createRadialGradient(145, 150, 15, 150, 195, 245)
  paper.addColorStop(0, ['#a5936d', '#b9aa86', '#aa9c7b'][i])
  paper.addColorStop(0.75, ['#938260', '#a59975', '#a39370'][i])
  paper.addColorStop(1, '#80613e')
  ctx.fillStyle = paper
  ctx.fillRect(-20, -20, 340, 420)
  ctx.fillStyle = '#3227198c'
  ctx.font = 'bold 16px serif'
  ctx.fillText(['LINEN RETURN', 'NIGHT REGISTER', 'WARD ROUNDS'][i], 21, 48)
  ctx.font = '11px monospace'
  ctx.fillText(['No. 038', 'No. 126', 'No. 042'][i], 227, 48)
  ctx.fillRect(20, 55, 260, 2)
  const headings = [['Date', 'Item', 'In', 'Out'], ['Bed', 'Time', 'Temp', 'Pulse'], ['Hour', 'Remarks', 'Initial']][i]
  const columns = [[20, 88, 189, 235, 278], [20, 71, 147, 212, 278], [20, 80, 179, 278]][i]
  headings.forEach((label, j) => ctx.fillText(label, columns[j] + 6, 84))
  const rows = [10, 13, 8][i], step = 240 / rows
  ctx.fillStyle = '#3b312564'
  for (const x of columns) ctx.fillRect(x, 68, 3, 264)
  for (let row = -1; row <= rows; row++) {
    const y = row < 0 ? 68 : 92 + row * step
    ctx.fillStyle = row <= 0 ? '#30251864' : '#4e38294a'
    ctx.fillRect(20, y, 260, row <= 0 ? 2.6 : 1.8)
    if (row < 0 || row >= rows - 2 || random() < 0.21) continue
    // Broken strokes of a running hand, thinning towards the end of a line.
    ctx.strokeStyle = '#332d2752'
    ctx.lineWidth = 1.6
    for (let c = 1; c < columns.length; c++) {
      if (random() < 0.23) continue
      const start = columns[c - 1] + 6, line = y + step - 6
      const end = start + (columns[c] - start - 6) * (0.35 + 0.6 * random())
      ctx.beginPath()
      ctx.moveTo(start, line)
      for (let x = start; x < end; x += 6) {
        ctx.quadraticCurveTo(x + 8, line - 20 * random(), x + 5, line + 3 - random() * 6)
      }
      ctx.stroke()
    }
  }
  // Tea-coloured foxing, faint fold and pin depressions.
  ctx.fillStyle = '#54290928'
  for (let j = 0; j < 85; j++) {
    ctx.beginPath()
    ctx.arc(random() * 300, random() * 380, 0.6 + random() ** 5 * 6, 0, 2 * Math.PI)
    ctx.fill()
  }
  const fold = 171 + i * 20
  ctx.fillRect(0, fold, 300, 4)
  ctx.fillStyle = '#fff5ce25'
  ctx.fillRect(0, fold - 2, 300, 2)
  for (const u of FORMS[i].pins) {
    ctx.fillStyle = '#311e0ed9'
    ctx.beginPath()
    ctx.arc(u * page.width, 0.045 * page.height + 2, 11, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.restore()
}

function makeAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = ATLAS.size
  const ctx = canvas.getContext('2d')!
  const random = generator(0x517)
  backing(ctx, random)
  FORMS.forEach((_, i) => ledger(ctx, i, random))

  ctx.fillStyle = '#503522'
  ctx.fillRect(0, 940, 1024, 84)
  for (let i = 0; i < 480; i++) {
    const x = random() * 1150 - 200, y = 940 + random() * 84
    ctx.strokeStyle = random() < 0.65 ? '#20120d50' : '#b190633b'
    ctx.lineWidth = 0.5 + random() * 2
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + 50, y + 6 * random(), x + 135 * random() + 86, y - 1)
    ctx.stroke()
  }

  // Mottled damp across the stock and backing at two scales, then fine
  // fibres. Bake once so mip filtering also removes the grain in the distance.
  const noise = document.createElement('canvas')
  noise.width = noise.height = 64
  const grain = noise.getContext('2d')!
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      grain.fillStyle = random() < 0.5 ? '#401d00' : '#ffe6bb'
      grain.fillRect(x, y, 1, 1)
    }
  }
  ctx.globalCompositeOperation = 'overlay'
  for (const [size, opacity] of [[4096, 0.17], [1024, 0.12], [64, 0.22]]) {
    ctx.globalAlpha = opacity
    ctx.fillStyle = ctx.createPattern(noise, 'repeat')!
    ctx.save()
    ctx.scale(size / 64, size / 64)
    ctx.fillRect(0, 0, 64 * ATLAS.size / size, 64 * ATLAS.size / size)
    ctx.restore()
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#856036'
  ctx.fillRect(963, 955, 50, 58)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function mount(hall: THREE.Object3D) {
  const batch = buildWardNoticeboard()
  const geometry = new THREE.BufferGeometry()
  for (const key of ['position', 'uv', 'color'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(batch[key], key === 'uv' ? 2 : 3))
  }
  geometry.setIndex(batch.index)
  geometry.computeVertexNormals()
  const map = makeAtlas()
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide })
  material.onBeforeCompile = shader => {
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = vMapUv.y > 0.08 ? 0.94 : (vMapUv.x > 0.94 ? 0.36 : 0.59);
      `)
  }
  const board = new THREE.Mesh(geometry, material)
  board.name = 'Ward noticeboard'
  board.castShadow = board.receiveShadow = true
  hall.add(board)
  return () => {
    board.removeFromParent()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const attach = wardAttachment(mount)
  const sync = () => attach(scene.children)
  register({
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  })
}
