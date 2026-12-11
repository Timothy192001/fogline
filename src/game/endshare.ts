// Share the end card as a picture (plan Step 88.3). The card's words (rules/endcard.ts) are drawn onto a 2D canvas
// in the game's dark-paper look, made into a PNG, then handed to the phone's share sheet (navigator.share with a
// file) where the browser can share files, or saved as a download everywhere else.
import { ENDCARD, fileName, shareText, wrap, type EndCard } from './rules/endcard.ts'

/** Tim: the picture's size and colours. */
export const SHARE_LOOK = {
  width: 1080, pad: 84,
  paper: '#171610', paperEdge: '#0b0b08', speck: 'rgba(233, 228, 214, 0.035)', specks: 2600,
  ink: '#e9e4d6', dim: 'rgba(233, 228, 214, 0.62)', accent: '#b9a56a', note: '#d9c48a', rule: 'rgba(185, 165, 106, 0.35)',
  serif: 'Georgia, "Times New Roman", serif',
  titleSize: 64, headSize: 50, noteSize: 30, epitaphSize: 34, rowSize: 32, rowGap: 52, footSize: 24,
}

/** Draw the card; returns the canvas (its height fits the card). */
export function drawCard(card: EndCard, date = new Date()): HTMLCanvasElement {
  const L = SHARE_LOOK, W = L.width, inner = W - L.pad * 2
  const cv = document.createElement('canvas')
  const g = cv.getContext('2d')!
  const font = (size: number, style = '') => `${style} ${size}px ${L.serif}`.trim()
  g.font = font(L.noteSize); const note = card.note ? wrap(card.note, inner, (s) => g.measureText(s).width) : []
  g.font = font(L.epitaphSize, 'italic'); const epi = card.epitaph ? wrap(`“${card.epitaph}”`, inner - 40, (s) => g.measureText(s).width) : []
  // each row: the label on the left, the value on the right (a long value wraps under it, right-aligned)
  g.font = font(L.rowSize)
  const rows = card.rows.map((r) => {
    const lw = g.measureText(r.label).width + 40
    g.font = font(L.rowSize, 'bold'); const v = wrap(r.value, Math.max(inner * 0.45, inner - lw), (s) => g.measureText(s).width); g.font = font(L.rowSize)
    return { ...r, v }
  })
  const H = Math.ceil(L.pad + L.titleSize + 30 + L.headSize + 24 + note.length * (L.noteSize + 12) + (epi.length ? 28 + epi.length * (L.epitaphSize + 14) : 0) + 50
    + rows.reduce((a, r) => a + L.rowGap + (r.v.length - 1) * (L.rowSize + 10), 0) + 40 + L.footSize + L.pad)
  cv.width = W; cv.height = H
  // paper: dark, specked, darker at the edges
  g.fillStyle = L.paper; g.fillRect(0, 0, W, H)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  g.fillStyle = L.speck
  for (let i = 0; i < L.specks; i++) g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2.5, 1 + rnd() * 2.5)
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75)
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, L.paperEdge)
  g.fillStyle = vg; g.fillRect(0, 0, W, H)
  g.strokeStyle = L.rule; g.lineWidth = 2; g.strokeRect(28, 28, W - 56, H - 56); g.lineWidth = 1; g.strokeRect(38, 38, W - 76, H - 76)
  // title, headline, note, epitaph
  let y = L.pad + L.titleSize
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  g.fillStyle = L.accent; g.font = font(L.titleSize, 'bold')
  g.fillText(card.title.toUpperCase().split('').join(String.fromCharCode(8202)), W / 2, y)
  y += 30 + L.headSize
  g.fillStyle = L.ink; g.font = font(L.headSize); g.fillText(card.headline, W / 2, y)
  y += 24
  g.fillStyle = L.note; g.font = font(L.noteSize)
  for (const l of note) { y += L.noteSize + 12; g.fillText(l, W / 2, y) }
  if (epi.length) {
    y += 28; g.fillStyle = L.dim; g.font = font(L.epitaphSize, 'italic')
    for (const l of epi) { y += L.epitaphSize + 14; g.fillText(l, W / 2, y) }
  }
  y += 30
  g.strokeStyle = L.rule; g.beginPath(); g.moveTo(L.pad, y); g.lineTo(W - L.pad, y); g.stroke()
  y += 20
  // the rows, with a dotted leader between label and number
  for (const r of rows) {
    y += L.rowGap
    g.textAlign = 'left'; g.font = font(L.rowSize)
    let x = L.pad
    if (r.medal) { ribbon(g, x, y - L.rowSize * 0.8, L.rowSize * 0.55, L.rowSize * 0.95); x += L.rowSize * 0.85 }
    g.fillStyle = L.dim; g.fillText(r.label, x, y)
    const lx = x + g.measureText(r.label).width + 14
    g.font = font(L.rowSize, 'bold')
    const vx = W - L.pad - g.measureText(r.v[0]!).width - 14
    if (vx > lx) { g.fillStyle = L.rule; for (let d = lx; d < vx; d += 12) g.fillRect(d, y - 4, 3, 3) }
    g.textAlign = 'right'; g.fillStyle = L.ink
    r.v.forEach((l, i) => g.fillText(l, W - L.pad, y + i * (L.rowSize + 10)))
    y += (r.v.length - 1) * (L.rowSize + 10)
  }
  // foot: the game's name and the date
  g.textAlign = 'center'; g.fillStyle = L.accent; g.font = font(L.footSize)
  const d = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  g.fillText(`FOGLINE  ·  ${card.mode === 'stand' ? 'Last Stand' : 'Hold the Line'}  ·  ${d}`, W / 2, H - L.pad + 10)
  return cv
}

/** The little medal ribbon the HUD shows (style.css .medal), drawn. */
function ribbon(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const bands: [number, number, string][] = [[0, 0.3, '#7a2a2a'], [0.3, 0.4, '#d8c890'], [0.4, 0.6, '#2a3a6a'], [0.6, 0.7, '#d8c890'], [0.7, 1, '#7a2a2a']]
  for (const [a, b, c] of bands) { g.fillStyle = c; g.fillRect(x + a * w, y, (b - a) * w, h * 0.42) }
  g.fillStyle = '#c89a4a'; g.beginPath(); g.arc(x + w / 2, y + h * 0.7, w * 0.36, 0, Math.PI * 2); g.fill()
}

/** Make the PNG and share it (phones) or save it (everywhere else). Says what happened. */
export async function shareCard(card: EndCard): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  try {
    const now = new Date()
    const cv = drawCard(card, now)
    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'))
    if (!blob) return 'failed'
    const name = fileName(card, { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() })
    const file = new File([blob], name, { type: 'image/png' })
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: ENDCARD.shareTitle, text: shareText(card) }); return 'shared' } catch (e) {
        if ((e as Error)?.name === 'AbortError') return 'cancelled' // closed the share sheet
      } // any other refusal: save it instead
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = name; a.style.display = 'none'
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    return 'saved'
  } catch { return 'failed' }
}
