// WW moves check: opens Blighthold and Holdfast, drives the player through walk / run / crouch / prone / crawl / jump,
// records the clips the player's body and the dead actually play, counts page errors, and saves pictures.
//   node tools/ww-moves/check.cjs [baseUrl=http://localhost:47331] [outDir=reference/ww_moves] [extra query]
// (npm run dev -- --port 47331, or a preview server; system Chrome via FOGLINE_CHROME if Playwright's isn't there)
const { chromium } = require('playwright')
const fs = require('fs')
const base = process.argv[2] || 'http://localhost:47331'
const out = process.argv[3] || 'reference/ww_moves'
const extra = process.argv[4] || ''
fs.mkdirSync(out, { recursive: true })
const MODES = [
  { id: 'blight', q: '?mode=blight&play&tier=medium', ready: 'window.blight && window.blight.world && window.blight.world.ready',
    app: 'window.blight', world: 'window.blight.world', hero: 'window.blight.world.hero', dead: 'window.blight.world.dead.map(d => d.body)' },
  { id: 'holdfast', q: '?mode=holdfast&play&debug', spawn: true, ready: 'window.genre && window.genre.app && window.genre.app.world && window.genre.app.world.player',
    app: 'window.genre.app', world: 'window.genre.app.world', hero: 'window.genre.app.world.survivor', dead: 'window.genre.app.world.fight.view.slots.filter(s => s.d).map(s => s.body)' },
]
;(async () => {
  const b = await chromium.launch({ executablePath: process.env.FOGLINE_CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  let bad = 0
  for (const m of MODES) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
    const errs = []
    p.on('pageerror', (e) => errs.push(String(e)))
    p.on('console', (x) => { if (x.type() === 'error') errs.push(x.text()); if (/WW moves/.test(x.text())) errs.push('warn: ' + x.text()) })
    await p.goto(`${base}/${m.q}${extra}`)
    await p.waitForFunction(m.ready, null, { timeout: 180000 })
    await p.waitForTimeout(3000)
    // a sampler: every 100 ms note the player's and the dead's clips
    await p.evaluate(`(() => { window.__ww = { hero: new Set(), dead: new Set() }; setInterval(() => { try { const h = ${m.hero}; if (h && h.body) window.__ww.hero.add(h.body.current); for (const d of ${m.dead}) window.__ww.dead.add(d.current) } catch (e) {} }, 100); const a = ${m.app}; if (a.input) a.input.forceLive = true })()`)
    const key = (k, on) => p.evaluate(`${m.app}.input.holdKey(${JSON.stringify(k)}, ${on})`)
    const steps = [
      ['idle', [], 1500], ['walk', ['KeyW'], 2500], ['run', ['KeyW', 'ShiftLeft'], 2500], ['stop', [], 1200],
      ['crouch', ['KeyC'], 300], ['crouched', [], 1500], ['crouchwalk', ['KeyW'], 2000], ['stand', ['KeyC'], 300], ['standing', [], 1200],
      ['prone', ['KeyZ'], 300], ['proned', [], 2500], ['crawl', ['KeyW'], 2500], ['up', ['KeyZ'], 300], ['upped', [], 2500],
      ['jump', ['KeyW', 'Space'], 250], ['jumped', ['KeyW'], 1500], ['end', [], 1500],
    ]
    for (const [name, keys, ms] of steps) {
      for (const k of keys) await key(k, true)
      if (['crouch', 'stand', 'prone', 'up', 'jump'].includes(name)) {
        // posture keys work on the key-down edge: a real key press
        const edge = keys.filter((k) => k !== 'KeyW')
        for (const k of edge) { await key(k, false); await p.keyboard.down(k); await p.waitForTimeout(80); await p.keyboard.up(k) }
        await p.waitForTimeout(ms); for (const k of keys) await key(k, false); continue
      }
      await p.waitForTimeout(ms)
      if (name === 'crouchwalk' || name === 'crawl' || name === 'walk' || name === 'run') await p.screenshot({ path: `${out}/${m.id}-${name}.jpg`, type: 'jpeg', quality: 82 })
      for (const k of keys) await key(k, false)
    }
    // Holdfast: put one of each kind of dead in front of you (?debug keys 1-9)
    if (m.spawn) for (const d of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']) { await p.keyboard.press(d); await p.waitForTimeout(150) }
    await p.waitForTimeout(8000)
    await p.screenshot({ path: `${out}/${m.id}-dead.jpg`, type: 'jpeg', quality: 82 })
    const info = await p.evaluate(`(() => { const h = ${m.hero}; return { hero: !!h, mover: !!(h && h.mover), clips: h && h.c ? h.c.clips.size : 0 } })()`)
    const seen = await p.evaluate('({ hero: [...window.__ww.hero], dead: [...window.__ww.dead] })')
    console.log(JSON.stringify({ mode: m.id, ...info, seen, errors: errs }))
    if (errs.length || !info.mover) bad++
    await p.close()
  }
  await b.close()
  process.exit(bad ? 1 : 0)
})()
