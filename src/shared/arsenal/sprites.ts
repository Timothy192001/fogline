import * as THREE from 'three'
// ---------------------------------------------------------------- flash, smoke, brass

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, size: number) => void) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  draw(g, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Muzzle flash seen from behind: a white-hot core, a yellow bloom and four to
 * six ragged petals. One texture per variant; rotated and scaled per shot. */
export function flashTextures(): THREE.Texture[] {
  const out: THREE.Texture[] = []
  for (let v = 0; v < 3; v++) {
    let s = 17 + v * 101
    const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
    out.push(canvasTexture(128, (g, n) => {
      const c = n / 2
      g.globalCompositeOperation = 'lighter'
      const petals = 4 + Math.floor(rand() * 3)
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2 + rand() * 0.6
        const len = c * (0.55 + rand() * 0.42), w = 0.17 + rand() * 0.15
        g.save()
        g.translate(c, c)
        g.rotate(a)
        const grad = g.createLinearGradient(0, 0, len, 0)
        grad.addColorStop(0, 'rgba(255,236,170,0.95)')
        grad.addColorStop(0.45, 'rgba(255,170,60,0.55)')
        grad.addColorStop(1, 'rgba(255,90,20,0)')
        g.fillStyle = grad
        g.beginPath()
        g.moveTo(0, -len * w * 0.35)
        g.quadraticCurveTo(len * 0.5, -len * w, len, 0)
        g.quadraticCurveTo(len * 0.5, len * w, 0, len * w * 0.35)
        g.fill()
        g.restore()
      }
      const core = g.createRadialGradient(c, c, 0, c, c, c * 0.5)
      core.addColorStop(0, 'rgba(255,255,245,1)')
      core.addColorStop(0.25, 'rgba(255,240,190,0.95)')
      core.addColorStop(0.6, 'rgba(255,170,70,0.35)')
      core.addColorStop(1, 'rgba(255,120,40,0)')
      g.fillStyle = core
      g.fillRect(0, 0, n, n)
    }))
  }
  return out
}

/** Side flame: a tapered tongue along +Y. */
export function flameTexture(): THREE.Texture {
  return canvasTexture(64, (g, n) => {
    const grad = g.createLinearGradient(0, n, 0, 0)
    grad.addColorStop(0, 'rgba(255,245,210,1)')
    grad.addColorStop(0.35, 'rgba(255,190,80,0.7)')
    grad.addColorStop(1, 'rgba(255,90,20,0)')
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(n * 0.5 - n * 0.22, n)
    g.quadraticCurveTo(n * 0.5 - n * 0.3, n * 0.4, n * 0.5, 0)
    g.quadraticCurveTo(n * 0.5 + n * 0.3, n * 0.4, n * 0.5 + n * 0.22, n)
    g.fill()
  })
}

export function smokeTexture(): THREE.Texture {
  return canvasTexture(64, (g, n) => {
    let s = 5
    const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
    for (let i = 0; i < 14; i++) {
      const x = n * (0.3 + rand() * 0.4), y = n * (0.3 + rand() * 0.4), r = n * (0.12 + rand() * 0.2)
      const grad = g.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, 'rgba(200,198,190,0.22)')
      grad.addColorStop(1, 'rgba(200,198,190,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, n, n)
    }
  })
}
/** Soft round glow for the flash's bloom on the lens. */
export function haloTexture(): THREE.Texture {
  return canvasTexture(64, (g, n) => {
    const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
    grad.addColorStop(0, 'rgba(255,214,150,0.9)')
    grad.addColorStop(0.3, 'rgba(255,170,90,0.35)')
    grad.addColorStop(1, 'rgba(255,140,60,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, n, n)
  })
}
