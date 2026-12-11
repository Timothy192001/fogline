// Cast lineup (Step 28): a full-length and a bust picture of every cast member on the Close-up Bench, then one
// contact sheet per role and lineup.jpg (everyone, full length, labelled). node tools/blight/cast-shots.cjs [outDir] [tier]
const fs = require('fs')
const path = require('path')
const { benchShots } = require('./bench-shot.cjs')
const sharp = require(require.resolve('sharp', { paths: [path.join(__dirname)] }))
const outDir = process.argv[2] || 'reference/blight/28'
const tier = process.argv[3] || 'medium'
const src = fs.readFileSync('src/blight/cast.ts', 'utf8')
const cast = [...src.matchAll(/\{ id: '([^']+)', role: '([^']+)', label: '([^']+)' \}/g)].map((m) => ({ id: m[1], role: m[2], label: m[3] }))
const W = 300, H = 480, BW = 300, BH = 300
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const tile = async (file, w, h, label) => {
  const img = await sharp(file).resize(w, h, { fit: 'cover' }).toBuffer()
  const txt = Buffer.from(`<svg width="${w}" height="26"><rect width="100%" height="100%" fill="#111"/><text x="6" y="18" font-family="sans-serif" font-size="14" fill="#ddd">${esc(label)}</text></svg>`)
  return sharp({ create: { width: w, height: h + 26, channels: 3, background: '#111' } })
    .composite([{ input: img, top: 0, left: 0 }, { input: txt, top: h, left: 0 }]).jpeg().toBuffer()
}
const sheet = async (tiles, cols, w, h, out) => {
  const rows = Math.ceil(tiles.length / cols)
  await sharp({ create: { width: cols * w, height: rows * (h + 26), channels: 3, background: '#111' } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * w, top: Math.floor(i / cols) * (h + 26) }))).jpeg({ quality: 85 }).toFile(out)
}
;(async () => {
  const raw = path.join(outDir, 'raw')
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null
  const ids = cast.map((c) => c.id).filter((id) => !only || only.includes(id))
  if (!process.env.SKIP_SHOTS) {
    const r = await benchShots(ids, ['full'], tier, 'studio', raw, [700, 1000], '&clean&zoom=1.12')
    const r2 = await benchShots(ids, ['bust'], tier, 'studio', raw, [700, 700], '&clean')
    r.errs.push(...r2.errs)
    if (r.errs.length) console.error(r.errs.join('\n'))
  }
  const f = (id, v) => path.join(raw, `${id}-${v}-${tier}-studio.jpg`)
  const all = []
  for (const role of ['player', 'watch', 'survivor', 'dead']) {
    const cs = cast.filter((c) => c.role === role && fs.existsSync(f(c.id, 'full')))
    const tiles = []
    for (const c of cs) { tiles.push(await tile(f(c.id, 'full'), W, H, c.label)); all.push(await tile(f(c.id, 'full'), 200, 320, c.label.replace(/^Watch /, ''))) }
    const busts = []
    for (const c of cs) if (fs.existsSync(f(c.id, 'bust'))) busts.push(await tile(f(c.id, 'bust'), BW, BH, c.label))
    if (tiles.length) await sheet(tiles, Math.min(8, tiles.length), W, H, path.join(outDir, `${role}-full.jpg`))
    if (busts.length) await sheet(busts, Math.min(4, busts.length), BW, BH, path.join(outDir, `${role}-bust.jpg`))
  }
  if (all.length) await sheet(all, 8, 200, 320, path.join(outDir, 'lineup.jpg'))
  console.log('wrote', outDir)
})()
