// Close-up Bench pictures. node tools/blight/bench-shot.cjs <item|all> <view|all> <tier> [light] [outDir] [extra query]
// Saves <outDir>/<item>-<view>-<tier>-<light>.png (default outDir reference/blight/bench).
const { chromium } = require('playwright')
const fs = require('fs')
const { serve } = require('./serve.cjs')
const VIEWS = ['full', 'bust', 'hand', 'nails', 'eye', 'mouth', 'fabric', 'edge']
async function benchShots(items, views, tier = 'medium', light = 'studio', outDir = 'reference/blight/bench', size = [1280, 720], extra = '') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(outDir, { recursive: true })
  const saved = [], errs = []
  for (const item of items) for (const view of views) {
    const p = await b.newPage({ viewport: { width: size[0], height: size[1] } })
    p.on('pageerror', (e) => errs.push(String(e)))
    await p.goto(`http://localhost:${srv.port}/?mode=blight&bench=${item}&view=${view}&tier=${tier}&light=${light}${extra}`)
    await p.waitForFunction(() => window.blightReady === true, null, { timeout: 120000 })
    const got = await p.evaluate(() => window.blight.bench.view)
    await p.waitForTimeout(600)
    const out = `${outDir}/${item}-${view}-${tier}-${light}.jpg`
    if (got === view || view === 'full') { await p.screenshot({ path: out, type: 'jpeg', quality: 85 }); saved.push(out) }
    await p.close()
  }
  await b.close(); srv.stop()
  return { saved, errs }
}
module.exports = { benchShots, VIEWS }
if (require.main === module) {
  const [item, view, tier, light, outDir, extra] = process.argv.slice(2)
  const items = item === 'all' ? ['person', 'dead', 'sword', 'shield', 'cloth'] : [item || 'person']
  benchShots(items, view === 'all' || !view ? VIEWS : [view], tier || 'medium', light || 'studio', outDir, undefined, extra || '').then(({ saved, errs }) => {
    console.log(saved.join('\n'))
    if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
  })
}
