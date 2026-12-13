#!/usr/bin/env node
/**
 * First-minute replay (smash-success-hit roadmap #1, Phase E): a fresh save
 * plays like a first-timer on a phone — buy what it can afford, put bench
 * units on empty line pads, press FIGHT, continue the recap — and records
 * WHEN each first-minute milestone happens, against the Phase C targets:
 *
 *   enemy on screen ≤ 3 s · first merge ≤ 15 s · first battle ≤ 25 s ·
 *   first win with slow-mo · first new-form reveal ≤ 60 s
 *
 *   node scripts/legion/first-minute.mjs <url> [--secs 90] [--shots dir] [--desktop] [--runs 3]
 *
 * The page needs a server you started (check its <title>). Prints one table
 * per run and the medians. Muted Chrome, own profile; nothing is written to
 * the repo.
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')

const args = process.argv.slice(2)
const url = args.find((a) => !a.startsWith('--')) ?? 'http://localhost:5391/'
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SECS = +opt('--secs', 90)
const RUNS = +opt('--runs', 1)
const SHOTS = opt('--shots', null)
const DESKTOP = args.includes('--desktop')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' }
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }

// Milestones are stamped IN the page (performance.now since navigation), by a
// 50 ms poll that starts before the app's first script.
const PROBE = () => {
  const t = (window.__fm = {})
  const first = (k, on) => { if (on && t[k] == null) t[k] = Math.round(performance.now()) }
  setInterval(() => {
    first('scene', !!document.querySelector('.legion-scene'))
    first('shop', !!document.querySelector('[data-drag-src="shop-0"]'))
    first('enemy', !!document.querySelector('.au-side-enemy'))
    first('buy', !!document.querySelector('[data-drag-src^="bench-"] img, [data-drag-src^="bench-"] .unit-token'))
    // a merge raises a unit's rank: two or more rank pips on an own unit
    first('merge', [...document.querySelectorAll('[data-rank-pips]')].some((e) => e.children.length >= 2 && !e.closest('[data-drag-src^="shop-"], .au-side-enemy')))
    first('battle', !!document.querySelector('.bv-top'))
    first('slowmoWin', !!document.querySelector('.bv-slowmo-win'))
    first('recap', !!document.querySelector('.recap-continue'))
    first('reveal', !!document.querySelector('.trf'))
  }, 50)
}

const TARGETS = { enemy: 3000, merge: 15000, battle: 25000, reveal: 60000 }

async function run (browser, n) {
  const ctx = await browser.newContext(DESKTOP ? DESK : PHONE)
  const page = await ctx.newPage()
  await page.addInitScript(PROBE)
  const errs = []
  const t0 = Date.now()
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(url)
  const title = await page.title()
  const center = async (sel) => { const b = await page.locator(sel).first().boundingBox().catch(() => null); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  const tap = async (sel) => { const c = await center(sel); if (!c) return false; if (DESKTOP) await page.mouse.click(c.x, c.y); else await page.touchscreen.tap(c.x, c.y); return true }
  const drag = async (from, to) => {
    const a = await center(from), z = await center(to); if (!a || !z) return false
    await page.mouse.move(a.x, a.y); await page.mouse.down()
    for (let i = 1; i <= 10; i++) { await page.mouse.move(a.x + (z.x - a.x) * i / 10, a.y + (z.y - a.y) * i / 10); await page.waitForTimeout(16) }
    await page.mouse.up(); return true
  }
  await page.waitForSelector('[data-drag-src="shop-0"]', { timeout: 30000 }).catch(() => {})
  let shot = 0
  while (Date.now() - t0 < SECS * 1000) {
    if (await page.$('.recap-continue')) { await page.waitForTimeout(1200); await tap('.recap-continue'); await page.waitForTimeout(900); continue }
    if (await page.$('.bv-top')) { await page.waitForTimeout(400); continue }
    // Shop, as a first-timer does it: buy cards while the gold lasts (the
    // first offer is a matching pair, so this is also the first merge), then
    // put bench units on free pads, then FIGHT.
    const goldNow = () => page.$eval('.hud-gold__num', (e) => +e.textContent.replace(/\D/g, '') || 0).catch(() => 0)
    let bought = false
    // each offered card once, left to right (a bought slot keeps its anchor)
    const slots = await page.$$eval('[data-drag-src^="shop-"]', (els) => els.map((e) => e.getAttribute('data-drag-src')))
    for (const slot of slots) {
      const g0 = await goldNow()
      if (g0 <= 0) break
      await tap(`[data-drag-src="${slot}"]`)
      await page.waitForTimeout(700)
      if ((await goldNow()) < g0) bought = true
    }
    // Merge as the lesson teaches: drag a unit onto its twin (same portrait,
    // same rank pips) on the bench or the line.
    for (let i = 0; i < 4; i++) {
      const pair = await page.evaluate(() => {
        // (an empty line slot holds its painted pad <img>: never a unit)
        const own = [...document.querySelectorAll('[data-drag-src^="bench-"], [data-drop^="line-"]')]
          .map((e) => { const img = e.querySelector('img:not(.lv-pad)'); const pips = e.querySelector('[data-rank-pips]'); return img && { id: e.getAttribute('data-drag-src') || e.getAttribute('data-drop'), key: img.getAttribute('src') + '#' + (pips ? pips.children.length : 1), sel: e.hasAttribute('data-drag-src') ? 'data-drag-src' : 'data-drop' } })
          .filter(Boolean)
        for (let a = 0; a < own.length; a++) for (let b = a + 1; b < own.length; b++) if (own[a].key === own[b].key) return [own[a], own[b]]
        return null
      })
      if (!pair) break
      await drag(`[${pair[0].sel}="${pair[0].id}"]`, `[${pair[1].sel}="${pair[1].id}"]`)
      await page.waitForTimeout(900)
    }
    for (let i = 0; i < 3; i++) {
      const bench = await page.$$eval('[data-drag-src^="bench-"]', (els) => els.filter((e) => e.querySelector('img,svg,.unit-token')).map((e) => e.getAttribute('data-drag-src')))
      const free = await page.$$eval('[data-drop^="line-"]', (els) => els.filter((e) => !e.querySelector('img:not(.lv-pad),.unit-token')).map((e) => e.getAttribute('data-drop')))
      if (!bench[0] || !free[0]) break
      await drag(`[data-drag-src="${bench[0]}"]`, `[data-drop="${free[0]}"]`); await page.waitForTimeout(500)
    }
    if (await page.$('.fight-btn.is-ready')) { await tap('[data-lesson="fight-btn"]'); await page.waitForTimeout(600) } else if (!bought) await page.waitForTimeout(400)
    if (SHOTS && shot < 12) await page.screenshot({ path: `${SHOTS}/fm${n}-${String(shot++).padStart(2, '0')}.png` })
  }
  const fm = await page.evaluate(() => window.__fm)
  await ctx.close()
  return { title, fm, errs }
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
const all = []
for (let n = 1; n <= RUNS; n++) {
  const r = await run(browser, n)
  all.push(r.fm)
  console.log(`run ${n} — ${r.title} (${DESKTOP ? 'desktop 1440×900' : 'phone 390×844'})`)
  for (const k of ['scene', 'shop', 'enemy', 'buy', 'merge', 'battle', 'slowmoWin', 'recap', 'reveal']) {
    const v = r.fm[k], tgt = TARGETS[k]
    // Targets count from the moment the player can act (the shop is up), so a
    // slow boot is reported separately (scene / shop) and never hides in them.
    const rel = v == null || r.fm.shop == null ? null : v - r.fm.shop
    console.log(`  ${k.padEnd(10)} ${v == null ? '—'.padStart(7) : (v / 1000).toFixed(1).padStart(6) + 's'}${rel != null && k !== 'scene' && k !== 'shop' ? `  (+${(rel / 1000).toFixed(1)}s)` : ''}${tgt ? `   target ≤ ${tgt / 1000}s after the shop ${rel != null && rel <= tgt ? 'OK' : 'MISS'}` : ''}`)
  }
  if (r.errs.length) console.log('  page errors:', r.errs.slice(0, 3).join(' | '))
}
if (RUNS > 1) {
  const med = (k) => { const v = all.filter((f) => f[k] != null && f.shop != null).map((f) => f[k] - f.shop).sort((a, b) => a - b); return v.length ? '+' + (v[v.length >> 1] / 1000).toFixed(1) + 's' : '—' }
  console.log('medians:', ['enemy', 'merge', 'battle', 'recap', 'reveal'].map((k) => `${k} ${med(k)}`).join(' · '))
}
await browser.close()
