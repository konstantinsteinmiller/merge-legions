import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { saveFixture } from '../preview-video/scenarios/_drive.mjs'
const require = createRequire(new URL('../../package.json', import.meta.url))
const { chromium } = require('playwright-core')
const DIR = new URL('./out/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'); const TOOL = new URL('./', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const OUT = DIR + 'shots/'
mkdirSync(OUT, { recursive: true })
const CENSUS = readFileSync(TOOL + 'census.js', 'utf8')
const states = []
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const PHONE = { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const SHOP = { round: 5, wins: 3, lives: 2, gold: 14, relics: ['meteor', 'heal'],
  bench: [['ember', 1], ['ember', 1], ['frost', 2], null, ['stone', 1], null, null, null],
  line: [['stone', 2], ['ember', 2], ['frost', 1], null, null],
  offers: [{ unit: ['ember', 1] }, { unit: ['sky', 1], frozen: true }, { unit: ['void', 2] }, { relic: 'warcry' }] }
async function open(save) {
  const ctx = await browser.newContext({ ...PHONE, locale: 'en-US' })
  const page = await ctx.newPage()
  await page.addInitScript(`localStorage.clear();localStorage.setItem('merge-legions_state', ${JSON.stringify(JSON.stringify(save))})`)
  await page.addInitScript(CENSUS)
  await page.goto((process.env.UI_AUDIT_URL || 'http://[::1]:5317/'), { waitUntil: 'domcontentloaded' })
  return { ctx, page }
}
async function snap(page, id, label) {
  await page.waitForTimeout(150)
  await page.screenshot({ path: OUT + id + '.png' })
  states.push({ id, label, view: 'phone', items: await page.evaluate(() => window.__census()) })
  console.log(id)
}
const seam = (page) => page.waitForFunction(() => !!window.__video && window.__video.ready(), undefined, { timeout: 90000 })
// 1) loader + garrison report
{
  const now = Date.now()
  const { ctx, page } = await open(saveFixture({ legion_garrison: { v: 1, line: [{ family: 'stone', rank: 2 }, { family: 'ember', rank: 2 }], relics: [], trophies: 60, power: 40, round: 5, day: '2026-12-15', setAt: now - 9e7, lastSeenAt: now - 9e7, lastReportAt: 0, pending: { defended: 3, won: 2, gold: 35, source: 'sim', awayMs: 9e7, at: now - 1000 } } }))
  await page.waitForTimeout(500); await snap(page, 'phone-loader', 'Loading screen')
  await seam(page); await page.waitForTimeout(4000); await snap(page, 'phone-garrison', 'Garrison report (returning player)')
  await ctx.close()
}
// 2) veteran without lessons: tips/lesson visuals
{
  const s = saveFixture(); s.legion_lessons = []
  const { ctx, page } = await open(s)
  await seam(page); await page.waitForTimeout(2500); await snap(page, 'phone-lesson-1', 'Lessons on (veteran save, no lessons learned)')
  await page.evaluate((p) => window.__video.stage(p), { ...SHOP, bench: [['ember', 1], ['ember', 1], null, null, null, null, null, null] }); await page.waitForTimeout(3000)
  await snap(page, 'phone-lesson-2', 'Lesson: merge hint')
  await page.locator('.league-badge').first().click({ force: true }).catch(() => {}); await page.waitForTimeout(800)
  await snap(page, 'phone-league-tip', 'League badge tooltip')
  await ctx.close()
}
// 3) drag held -> sell zone; intro
{
  const { ctx, page } = await open(saveFixture())
  await seam(page); await page.evaluate((p) => window.__video.stage(p), SHOP); await page.waitForTimeout(1500)
  const b = await page.locator('[data-drag-src="bench-2"]').boundingBox()
  await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    const ev = (t, X, Y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: X, clientY: Y, pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: 1 }))
    ev('pointerdown', x, y)
    for (let i = 1; i <= 8; i++) window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y + i * 25, pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: 1 }))
  }, { x: b.x + b.width / 2, y: b.y + b.height / 2 })
  await page.waitForTimeout(700); await snap(page, 'phone-drag', 'Dragging a unit (sell zone, drop targets)')
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 })))
  await page.waitForTimeout(800)
  await page.locator('.hud-gear').click({ force: true }); await page.waitForTimeout(900)
  const w = page.getByText('Watch intro'); if (await w.count()) { await w.first().click({ force: true }); await page.waitForTimeout(1500); await snap(page, 'phone-intro-1', 'Intro story (start)'); await page.waitForTimeout(5000); await snap(page, 'phone-intro-2', 'Intro story (later)') }
  await ctx.close()
}
await browser.close()
writeFileSync(DIR + 'census-extra.json', JSON.stringify(states, null, 1))
