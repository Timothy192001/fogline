// Horde load check: a Horde swarm of `size` from every side, `alive` walking at once; prints triangles, draw calls and
// frame times as they pour in. node tools/genre/horde-check.cjs [port=47330] [alive=450] [size=1500] [touch]
const { chromium } = require('playwright')
const [port = '47330', aliveArg = '450', sizeArg = '1500', touch] = process.argv.slice(2)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await b.newPage({ viewport: { width: 960, height: 540 } })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(`http://127.0.0.1:${port}/?mode=holdfast&play&hour=23`)
  await page.waitForFunction(() => window.genre && window.genre.ready, null, { timeout: 400000 })
  await page.waitForTimeout(2000)
  await page.evaluate(([alive, size]) => {
    const w = genre.app.world
    w.save.difficulty = 'horde'
    w.swarm.h.maxAlive = alive
    w.player.spawn(-25, 50, Math.PI); w.player.pitch = 0.04
    w.swarm.start({ index: 0, day: 15, at: 0, warnAt: 0, sides: ['N', 'E', 'S', 'W'], size, final: false })
  }, [Number(aliveArg), Number(sizeArg)])
  for (let i = 0; i < Number(process.env.STEPS || 5); i++) {
    await page.waitForTimeout(6000)
    const r = await page.evaluate(() => {
      const w = genre.app.world, c = w.swarm.current
      const t0 = performance.now(); let n = 0
      return new Promise((res) => { const f = () => { n++; if (n < 30) requestAnimationFrame(f); else res({ ms: (performance.now() - t0) / 30, walking: c ? [...c.members].filter((d) => d.deadT < 0).length : 0, queue: c ? c.queue : 0, ...genre.stats() }) }; requestAnimationFrame(f) })
    })
    console.log(JSON.stringify(r))
  }
  await page.screenshot({ path: process.env.SHOT || '/tmp/horde.jpg' })
  if (errs.length) console.log('errors', errs.slice(0, 4))
  await b.close()
})()
