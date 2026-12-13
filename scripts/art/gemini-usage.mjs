#!/usr/bin/env node
/**
 * Read the Gemini account's usage meter (gemini.google.com/usage) in the Art
 * Desk's own signed-in window, so a paint run can check its allowance first.
 *   node scripts/art/gemini-usage.mjs   → "88 % genutzt · Wird um 3:12 zurückgesetzt"
 */
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const { loadConfig } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'config.mjs')).href)
const { Gemini } = await import(pathToFileURL(join(ROOT, 'scripts', 'art', 'art-desk', 'gemini.mjs')).href)
const g = loadConfig(ROOT).gemini
const desk = new Gemini({ root: ROOT, profileDir: g.profileDir, url: g.url, chrome: g.chrome, chromeArgs: g.chromeArgs })
const page = await desk.page()
await page.goto('https://gemini.google.com/usage', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(5000)
const text = await page.evaluate(() => document.body.innerText)
const pct = /(\d{1,3})\s*%\s*(genutzt|used)/i.exec(text)
const reset = /(Wird um [^\n]+zurückgesetzt|Resets? (at|on) [^\n]+)/i.exec(text)
console.log(pct ? `${pct[1]} % used` : 'usage % not found', '·', reset ? reset[0] : 'reset time not found')
if (!pct) console.log(text.slice(0, 600))
await desk.detach()
