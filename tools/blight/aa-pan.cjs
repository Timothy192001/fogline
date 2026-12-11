// Anti-aliasing check (Step 21): a slow pan across the Bench's mail and hair cards, 10 frames per setting.
// Shimmer = mean change between neighbouring frames in the card area (a slow pan moves the picture very little,
// so most of the change is aliasing crawl). node tools/blight/aa-pan.cjs [outDir]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
const { execFileSync } = require('child_process')
const RUNS = [['low', 'none'], ['medium', ''], ['high', ''], ['ultra', ''], ['ref', '']] // ref: Ultra drawn at 3x and scaled down (the ideal)
async function main(outDir = 'reference/blight/21') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(`${outDir}/frames`, { recursive: true })
  const errs = []
  for (const [tier, aa] of RUNS) {
    const p = await b.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })
    p.on('pageerror', (e) => errs.push(String(e)))
    await p.goto(`http://localhost:${srv.port}/?mode=blight&bench=cards&view=full&tier=${tier === 'ref' ? 'ultra' : tier}&light=studio${aa ? `&aa=${aa}` : ''}`)
    await p.waitForFunction(() => window.blightReady === true, null, { timeout: 120000 })
    await p.evaluate((ref) => window.blight.stage.renderer.setPixelRatio(ref ? 3 : 1), tier === 'ref')
    await p.waitForTimeout(500)
    for (let i = 0; i < 10; i++) {
      await p.evaluate(() => { window.blight.bench.yaw += 0.0015 })
      await p.waitForTimeout(250)
      await p.screenshot({ path: `${outDir}/frames/${tier}-${i}.png`, clip: { x: 200, y: 110, width: 560, height: 320 } })
    }
    await p.close()
  }
  await b.close(); srv.stop()
  console.log(execFileSync('python3', ['-c', `
from PIL import Image
import numpy as np, json
load = lambda t: np.stack([np.asarray(Image.open('${outDir}/frames/%s-%d.png' % (t, i)).convert('L'), dtype=np.float32) for i in range(10)])
ref = load('ref')
out = {}
for t in ['low', 'medium', 'high', 'ultra']:
    fr = load(t)
    err = fr - ref
    # crawl: how much the error against the ideal picture changes from frame to frame (0 = perfectly stable)
    out[t] = { 'crawl': round(float(np.abs(np.diff(err, axis=0)).mean()), 3), 'error': round(float(np.abs(err).mean()), 2) }
    Image.open('${outDir}/frames/%s-5.png' % t).convert('RGB').save('${outDir}/cards-%s.jpg' % t, quality=90)
print(json.dumps(out))
`]).toString())
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
}
main(...process.argv.slice(2))
