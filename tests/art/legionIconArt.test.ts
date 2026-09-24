// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { COPIED_ICON_KEYS, ICON_ART_KEYS, iconArt, iconSvg } from '@/game/legionIconArt'
import { ART_KEYS } from '@/game/artCatalogue'

/**
 * ─── A reference is only as good as its copy of the drawing ─────────────────
 *
 * The Legions icons that live INLINE in component templates (the HUD heart,
 * the recap's sword, the result banner's crown …) reach the art bench through
 * `legionIconArt.ts`, a verbatim copy of their geometry. A painting registers
 * against that copy — so if the component's drawing is redrawn and the copy is
 * not, the painter is handed yesterday's icon and the slot quietly ships a
 * painting of a shape the game no longer draws. Every path of every copy must
 * still be in the component it names.
 */

const ROOT = resolve(__dirname, '../..')
const pathsOf = (body: string): string[] => [...body.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]!)

describe('the inline icons the bench copies', () => {
  it('draw only keys the catalogue knows', () => {
    for (const k of ICON_ART_KEYS) expect(ART_KEYS, k).toContain(k)
  })

  it('still match the component each one is copied from, path for path', () => {
    for (const key of COPIED_ICON_KEYS) {
      const art = iconArt(key)!
      const source = readFileSync(resolve(ROOT, art.source), 'utf-8')
      const paths = pathsOf(art.body)
      expect(paths.length, `${key} copies no path`).toBeGreaterThan(0)
      for (const d of paths) expect(source.includes(d), `${key}: "${d.slice(0, 40)}…" is no longer in ${art.source}`).toBe(true)
    }
  })

  it('are standalone SVG documents with every colour inline', () => {
    for (const key of ICON_ART_KEYS) {
      const svg = iconSvg(key, 512)!
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"'), key).toBe(true)
      // No stylesheet survives serialisation: no classes, no currentColor.
      expect(svg, key).not.toMatch(/class="|currentColor/)
    }
  })
})
