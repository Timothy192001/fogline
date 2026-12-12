// Phone button layout check (plan Step 17): at 360x640 and 430x932, upright and sideways, with the normal
// layout, the mirrored one (stick on the right) and large buttons, no button may overlap another button or the
// health / ammo readouts, and none may leave the screen. --shots saves screenshots to reference/touch/.
// Needs a preview server: npm run build && npx vite preview --port 47330 (or pass --port).
//   node tools/touch-layout.cjs [--port 47330] [--shots]   (--shots: also save the screenshots)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const args = process.argv.slice(2)
const port = args.includes('--port') ? args[args.indexOf('--port') + 1] : 47330
const shots = args.includes('--shots')
const SIZES = [[360, 640], [430, 932]]
const LAYOUTS = [
  { name: 'normal', s: {} },
  { name: 'mirrored', s: { stickRight: true } },
  { name: 'large', s: { buttonSize: 'large' } },
  { name: 'large-mirrored', s: { buttonSize: 'large', stickRight: true } },
  { name: 'large-hud', s: { buttonSize: 'large', hudSize: 'large' } }, // Step 90: the HUD size setting at its biggest
]

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const out = path.join(__dirname, '..', 'reference', 'touch')
  if (shots) fs.mkdirSync(out, { recursive: true })
  let bad = 0
  for (const [w, h] of SIZES) for (const upright of [true, false]) for (const L of LAYOUTS) {
    const vw = upright ? w : h, vh = upright ? h : w
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await ctx.addInitScript((s) => {
      localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: 'low', rain: false, ...s }))
    }, L.s)
    const page = await ctx.newPage()
    await page.goto(`http://localhost:${port}/?mode=hold`, { waitUntil: 'load', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#boot')?.hidden, null, { timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.fogline.ruin.openFree()) // Step 90: Hold the Line shows the compass once the ruin is open
    await page.waitForTimeout(1500)
    const res = await page.evaluate(() => {
      window.fogline.input.showUse(true, 'TAKE') // the context button, as when standing by something
      window.fogline.combat.hud.setStatus(['bleeding', 'rot', 'gassed', 'winded', 'shaken', 'hungry', 'thirsty', 'tired'].map((id) => ({ id, level: 2 }))) // every status icon (Step 72)
      window.fogline.combat.hud.setBuffs(['2×', 'SS', 'RF'].map((short) => ({ short, color: '#888', name: short, f: 0.5 }))) // three drop timers (Step 31)
      const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetParent !== null || cs.position === 'fixed' && cs.display !== 'none' }
      const rect = (el) => el.getBoundingClientRect()
      const items = []
      for (const b of document.querySelectorAll('.touch .tb')) if (vis(b)) items.push({ n: 'btn:' + b.dataset.btn, r: rect(b), btn: true })
      for (const sel of ['.wave', '.hp', '.ammo', '.pay', '.objective', '.buffs', '.status', '.compass']) { const e = document.querySelector(sel); if (e && vis(e) && rect(e).width > 0) items.push({ n: sel, r: rect(e), btn: false }) }
      const stick = document.querySelector('.touch .stick')
      if (stick) items.push({ n: 'stick', r: rect(stick), btn: true })
      const probs = []
      const W = innerWidth, H = innerHeight
      for (const a of items) {
        const r = a.r
        if (a.btn && (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H)) probs.push(`${a.n} off screen`)
      }
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (ox > 1 && oy > 1) probs.push(`${a.n} overlaps ${b.n}`)
      }
      return { probs, n: items.length }
    })
    const tag = `${w}x${h}-${upright ? 'upright' : 'sideways'}-${L.name}`
    if (shots) await page.screenshot({ path: path.join(out, tag + '.jpg'), type: 'jpeg', quality: 70 })
    console.log(`${res.probs.length ? 'FAIL' : 'ok  '} ${tag} (${res.n} items)${res.probs.length ? ': ' + res.probs.join('; ') : ''}`)
    bad += res.probs.length ? 1 : 0
    await ctx.close()
  }
  await browser.close()
  console.log(bad ? `${bad} layouts with problems` : 'all layouts clear')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
