// Screenshot any page state. node tools/blight/shot.cjs "<query>" <out.png> [desktop|phone|phoneP|small|smallP] [waitMs] [js-to-run-before-shot]
// Needs `npx vite preview --port 47330` (or PORT=...). Software GPU: looks are right, speed is not.
// Waits for window.blightReady (when the page sets it) or waitMs. Prints page errors; exit 1 if any.
const { chromium } = require('playwright')
const SIZES = { desktop: [1280, 720], phone: [844, 390], phoneP: [390, 844], small: [640, 360], smallP: [360, 640], big: [932, 430], bigP: [430, 932] }
async function shot(query, out, size = 'desktop', wait = 4000, js = '', opts = {}) {
  const [w, h] = SIZES[size] || SIZES.desktop
  const b = opts.browser || await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const touch = size !== 'desktop'
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dpr || 1, hasTouch: touch, isMobile: touch })
  if (opts.settings) await p.addInitScript((s) => localStorage.setItem('fogline.settings.v1', JSON.stringify(s)), opts.settings)
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:${process.env.PORT || 47330}/${query}`, { waitUntil: 'load' })
  const t0 = Date.now()
  while (Date.now() - t0 < wait) {
    if (await p.evaluate(() => window.blightReady === true).catch(() => false)) break
    await p.waitForTimeout(200)
  }
  if (opts.after) await p.waitForTimeout(opts.after)
  let res
  if (js) res = await p.evaluate(js)
  if (opts.settle) await p.waitForTimeout(opts.settle)
  await p.screenshot(out.endsWith('.jpg') ? { path: out, type: 'jpeg', quality: 85 } : { path: out })
  if (!opts.browser) await b.close(); else await p.close()
  return { errs, res }
}
module.exports = { shot, SIZES }
if (require.main === module) {
  const [q, out, size, wait, js] = process.argv.slice(2)
  shot(q || '', out || 'shot.png', size, Number(wait) || 4000, js || '').then(({ errs, res }) => {
    if (res !== undefined) console.log(typeof res === 'string' ? res : JSON.stringify(res))
    if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
    console.log('saved', out)
  })
}
