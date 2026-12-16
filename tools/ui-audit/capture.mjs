import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { saveFixture } from '../preview-video/scenarios/_drive.mjs'
const require = createRequire(new URL('../../package.json', import.meta.url))
const { chromium } = require('playwright-core')
const DIR = new URL('./out/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'); const TOOL = new URL('./', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const OUT = DIR + 'shots/'
mkdirSync(OUT, { recursive: true })
const CENSUS = readFileSync(TOOL + 'census.js', 'utf8')
const GAME_URL = process.env.UI_AUDIT_URL || 'http://[::1]:5317/'
const only = process.argv[2]
const states = []
const browser = await chromium.launch({ channel: 'chrome', headless: true })

const SHOP = { round: 5, wins: 3, lives: 2, gold: 14, relics: ['meteor', 'heal'],
  bench: [['ember', 1], ['ember', 1], ['frost', 2], null, ['stone', 1], null, null, null],
  line: [['stone', 2], ['ember', 2], ['frost', 1], null, null],
  offers: [{ unit: ['ember', 1] }, { unit: ['sky', 1], frozen: true }, { unit: ['void', 2] }, { relic: 'warcry' }] }

async function open(view, save = saveFixture(), waitSeam = true) {
  const ctx = await browser.newContext({ ...view, locale: 'en-US' })
  const page = await ctx.newPage()
  await page.addInitScript(`localStorage.clear();${save ? `localStorage.setItem('merge-legions_state', ${JSON.stringify(JSON.stringify(save))})` : ''}`)
  await page.addInitScript(CENSUS)
  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' })
  if (waitSeam) await page.waitForFunction(() => !!window.__video && window.__video.ready(), undefined, { timeout: 90000 })
  return { ctx, page }
}
async function snap(page, id, label, view) {
  await page.waitForTimeout(150)
  await page.screenshot({ path: OUT + id + '.png' })
  const items = await page.evaluate(() => window.__census())
  states.push({ id, label, view, items })
  console.log(id, items.length)
}
const PHONE = { name: 'phone', viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { name: 'desktop', viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }
const stage = (page, p) => page.evaluate((p) => window.__video.stage(p), p)
const phaseIs = (page, ph, t = 30000) => page.waitForFunction((ph) => window.__video.state().phase === ph, ph, { timeout: t })

for (const V of [PHONE, DESK]) {
  if (only && only !== 'main') break
  const { name, ...view } = V
  const { ctx, page } = await open(view)
  await stage(page, SHOP); await page.waitForTimeout(2500)
  await snap(page, `${name}-shop`, 'Shop phase (round 5, boss preview)', name)
  if (name === 'phone') {
    // meta modals
    const n = await page.locator('.meta-btn').count()
    for (let i = 0; i < n; i++) {
      await page.locator('.meta-btn').nth(i).click({ force: true }); await page.waitForTimeout(1200)
      const t = await page.evaluate(() => document.querySelector('[role="dialog"] h2, .f-modal__title, [class*="title"]')?.textContent?.trim()?.slice(0, 30) || '')
      await snap(page, `phone-meta-${i}`, `Meta menu #${i + 1} ${t}`, name)
      await page.keyboard.press('Escape'); await page.waitForTimeout(400)
      const still = await page.locator('[role="dialog"]').count()
      if (still) { const c = page.locator('[role="dialog"] button[aria-label]').first(); if (await c.count()) await c.click({ force: true }).catch(() => {}); await page.waitForTimeout(500) }
    }
    await page.locator('.hud-gear').click({ force: true }); await page.waitForTimeout(1000)
    await snap(page, 'phone-options', 'Options modal', name)
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    const c = page.locator('[role="dialog"] button[aria-label]').first(); if (await c.count()) await c.click({ force: true }).catch(() => {})
    await page.waitForTimeout(500)
    // merge -> tier reveal
    await stage(page, { ...SHOP, bench: [['sky', 2], ['sky', 2], null, null, null, null, null, null] }); await page.waitForTimeout(800)
    await page.evaluate(() => window.__video.drag('bench-0', 'bench-1', 500)); await page.waitForTimeout(1600)
    await snap(page, 'phone-reveal', 'Merge: new-form reveal', name)
    await page.waitForTimeout(3000); await page.mouse.click(200, 450); await page.waitForTimeout(1500)
  }
  // battle
  await stage(page, { ...SHOP, round: 4 }); await page.waitForTimeout(800)
  await page.evaluate(() => window.__video.fight({ name: 'Grimtusk', units: [['wild', 2], ['tide', 1], ['void', 1]], power: 0.8 }))
  await page.waitForTimeout(700); await snap(page, `${name}-vs`, 'VS banner', name)
  await page.waitForTimeout(2600); await snap(page, `${name}-battle`, 'Battle in progress', name)
  await phaseIs(page, 'recap', 60000).catch(() => {})
  await page.waitForTimeout(300); await snap(page, `${name}-result`, 'Result banner / recap (win)', name)
  await page.waitForTimeout(2500); await snap(page, `${name}-recap`, 'Recap card (win)', name)
  await page.evaluate(() => window.__video.closeRecap()); await page.waitForTimeout(1200)
  // loss on last life -> run end
  await stage(page, { ...SHOP, round: 6, lives: 1, wins: 4 }); await page.waitForTimeout(800)
  await page.evaluate(() => window.__video.fight({ name: 'Ironjaw', units: [['stone', 4], ['stone', 4], ['ember', 4]], power: 6 }))
  await phaseIs(page, 'recap', 60000).catch(() => {})
  await page.waitForTimeout(2800); await snap(page, `${name}-recap-loss`, 'Recap card (loss, last life)', name)
  await page.evaluate(() => window.__video.closeRecap()); await page.waitForTimeout(2500)
  await snap(page, `${name}-runend-1`, 'Run end (loss) — moment', name)
  await page.waitForTimeout(3500); await snap(page, `${name}-runend-2`, 'Run end (loss) — panel', name)
  await ctx.close()
}

if (!only || only === 'win') {
  const { name, ...view } = PHONE
  const { ctx, page } = await open(view)
  await stage(page, { ...SHOP, round: 12, wins: 9, lives: 2 }); await page.waitForTimeout(800)
  await page.evaluate(() => window.__video.fight({ name: 'Weakling', units: [['sky', 1]], power: 0.1 }))
  await phaseIs(page, 'recap', 60000).catch(() => {})
  await page.waitForTimeout(2500); await snap(page, 'phone-recap-crown', 'Recap (10th win)', 'phone')
  await page.evaluate(() => window.__video.closeRecap()); await page.waitForTimeout(2500)
  await snap(page, 'phone-crown-1', 'Run end (crowned) — moment', 'phone')
  await page.waitForTimeout(3500); await snap(page, 'phone-crown-2', 'Run end (crowned) — panel', 'phone')
  await ctx.close()
}

if (!only || only === 'first') {
  const { name, ...view } = PHONE
  const { ctx, page } = await open(view, null, false)
  await page.waitForTimeout(1200); await snap(page, 'phone-loader', 'Loading screen', 'phone')
  await page.waitForFunction(() => !!window.__video && window.__video.ready(), undefined, { timeout: 90000 })
  await page.waitForTimeout(3500); await snap(page, 'phone-first-1', 'First-time player: first screen (lesson)', 'phone')
  await page.evaluate(() => window.__video.tap('shop-0')); await page.waitForTimeout(2500)
  await snap(page, 'phone-first-2', 'First-time player: after first buy', 'phone')
  await ctx.close()
}

await browser.close()
writeFileSync(DIR + `census-${only || 'all'}.json`, JSON.stringify(states, null, 1))
