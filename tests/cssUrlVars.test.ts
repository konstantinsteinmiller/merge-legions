import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { cssUrl } from '@/utils/function'

/**
 * A relative `url()` inside a CSS custom property resolves against the bundled
 * stylesheet in `assets/`, not the page: on `--base=./` portal builds the image
 * 404s (CrazyGames QA "Missing resource detected: …/assets/images/…"). Such a
 * value goes through `cssUrl()`. A raw `url(${…})` is fine only straight on a
 * `background-image`, or when the address is already absolute.
 */
const SRC = resolve(__dirname, '../src')
const RAW = /url\(["']?\$\{/
const SAFE = /backgroundImage|background-image|document\.baseURI/

/** Raw uses that were checked by hand: file → the line's code. */
const CHECKED: Record<string, string> = {
  'utils/function.ts': 'return `url("${abs.replace(',            // cssUrl itself
  'use/useRuneKit.ts': 'vars[`--rk-${p}`] = `url("${src}")`',   // src is absolute()
  'components/organisms/BattleArena.vue': 'const url = `url(${art})`' // straight on mask-image
}

const rawUses = (code: string): string[] =>
  code.split(/\r?\n/).map((l) => l.trim()).filter((l) => RAW.test(l) && !SAFE.test(l))

const files = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((f) => /\.(vue|ts)$/.test(f))
  .map((f) => join(SRC, f))

describe('images handed to the CSS as custom properties', () => {
  it('cssUrl makes the address absolute', () => {
    expect(cssUrl('./images/x.webp')).toBe(`url("${new URL('./images/x.webp', document.baseURI).href}")`)
    expect(cssUrl('./images/x.webp')).toMatch(/^url\("[a-z]+:\/\//)
  })

  it('the scan catches the bug that shipped (FProgressBar, CrazyGames build 5)', () => {
    expect(rawUses('  return src ? `url("${src}")` : undefined')).toHaveLength(1)
    expect(rawUses('  return src ? cssUrl(src) : undefined')).toHaveLength(0)
  })

  it('no source file writes a raw relative url()', () => {
    expect(files.length).toBeGreaterThan(100)
    const bad = files.flatMap((f) => {
      const rel = relative(SRC, f).replace(/\\/g, '/')
      const ok = CHECKED[rel]
      return rawUses(readFileSync(f, 'utf8')).filter((l) => !ok || !l.startsWith(ok)).map((l) => `${rel}: ${l}`)
    })
    expect(bad, 'use cssUrl() from @/utils/function').toEqual([])
  })
})
