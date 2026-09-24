// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ART_CATALOGUE, ART_KEYS, ART_PATHS } from '@/game/artCatalogue'
import {
  ART_DRAWABLES, buildIndex, headingTarget, promptBody, promptDocs, promptFor, referenceFile, referenceSize, styleRefsOf, targetOf, targetsOf
} from '@/game/artSheet'
import { iconArt } from '@/game/legionIconArt'
import { hasVfxPainter } from '@/game/vfxPainters'
import { FAMILY_ART, FEATURE_ART, LEAGUE_ART } from '@/game/legionArtKeys'
// @ts-expect-error — the Art Desk is a plain .mjs tool, no type declarations.
import { parsePromptDoc, imageSize, attachmentsFor } from '../../scripts/art/art-desk/jobs.mjs'

/**
 * ─── The art manifest is the pipeline's contract ────────────────────────────
 *
 * Three consumers read `src/game/artSheet.ts` and none of them can see each
 * other: the bench (browser) renders references from it, `pnpm art:prompts`
 * (Node) writes the prompt documents from it, and the Art Desk sends the
 * prompt text it PARSES BACK out of those documents to the image model. These
 * cases are what keeps the three describing the same drawables in the same
 * words.
 */

const PUBLIC = resolve(__dirname, '../../public')

describe('the manifest covers the catalogue exactly', () => {
  it('feeds every catalogue key from exactly one drawable', () => {
    const owners = new Map<string, string[]>()
    for (const d of ART_DRAWABLES) for (const k of d.keys) owners.set(k, [...(owners.get(k) ?? []), d.id])
    for (const k of ART_KEYS) expect(owners.get(k), `${k} has no drawable`).toHaveLength(1)
    expect([...owners.keys()].sort()).toEqual([...ART_KEYS].sort())
  })

  it('writes each drawable to the file its keys probe — shared keys share a file, a set writes one per panel', () => {
    for (const d of ART_DRAWABLES) {
      if (d.panels) {
        expect(d.keys).toEqual(d.panels.map((p) => p.key))
        d.panels.forEach((p, i) => expect(`${ART_PATHS[p.key]}.webp`).toBe(targetsOf(d)[i]))
      } else {
        for (const k of d.keys) expect(`${ART_PATHS[k]}.webp`).toBe(targetOf(d))
      }
    }
    const targets = ART_DRAWABLES.flatMap(targetsOf)
    expect(new Set(targets).size, 'two drawables write one file').toBe(targets.length)
  })

  it('groups every key into exactly one status kind', () => {
    const grouped = Object.values(ART_CATALOGUE).flat()
    expect([...grouped].sort()).toEqual([...ART_KEYS].sort())
  })

  it('uses unique reference names the slicer can tell apart', () => {
    const ids = ART_DRAWABLES.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9][a-z0-9-]*$/)
  })
})

describe('the lattice is the contract', () => {
  it('matches the shape of the file that ships, so a re-slice writes the same shape', () => {
    for (const d of ART_DRAWABLES) {
      // A set's files are one PANEL each; everything else is its whole lattice.
      const [w, h] = d.panels ? [d.panel.w, d.panel.h] : [d.panel.w * d.cols, d.panel.h * d.rows]
      for (const target of targetsOf(d)) {
        const file = resolve(PUBLIC, target)
        if (!existsSync(file)) continue
        const size = imageSize(readFileSync(file))
        expect(size, `${target} header unreadable`).toBeTruthy()
        // ±2 px: fighter-7 ships at 254 on a 256 lattice; the bench contain-fits it.
        expect(Math.abs(size.w - w), `${d.id} width (${target})`).toBeLessThanOrEqual(2)
        expect(Math.abs(size.h - h), `${d.id} height (${target})`).toBeLessThanOrEqual(2)
      }
    }
  })

  it('draws every reference on whole pixels: 3×3 for the VFX sheets, one panel per subject for a set', () => {
    for (const d of ART_DRAWABLES) {
      const r = referenceSize(d)
      expect(Number.isInteger(r.w) && Number.isInteger(r.h), d.id).toBe(true)
      if (d.group === 'vfx') {
        expect([d.cols, d.rows, d.panel.w, d.panel.h]).toEqual([3, 3, 128, 128])
      } else if (d.panels) {
        expect(d.cols * d.rows, d.id).toBe(d.panels.length)
        // The output canvas has the lattice's own shape, or the grid is crushed.
        expect(d.output.w / d.output.h, d.id).toBeCloseTo(r.w / r.h, 3)
      } else {
        expect([d.cols, d.rows]).toEqual([1, 1])
      }
    }
  })

  it('gives every new drawable a reference the bench can draw — the game\'s own drawing, never the painting', () => {
    const stage = new Set<string>([...Object.values(LEAGUE_ART), ...Object.values(FAMILY_ART), ...Object.values(FEATURE_ART).map((f) => f!.key)])
    for (const d of ART_DRAWABLES) {
      if (d.panels) {
        expect(d.refFrom, d.id).toBe('drawing')
        for (const p of d.panels) expect(!!iconArt(p.key) || stage.has(p.key), `${d.id}: ${p.key} has no drawing`).toBe(true)
      }
      if (d.doc === 'PROMPTS-LEGIONS-VFX.md' && !d.panels) {
        expect(d.refFrom, d.id).toBe('drawing')
        expect(hasVfxPainter(d.keys[0]!), `${d.id} has no painter`).toBe(true)
      }
      // A fresh fighter is painted FROM its drawing: the bench must keep
      // handing that drawing over after the painting ships.
      if (d.fresh) expect(d.refFrom, d.id).toBe('drawing')
    }
  })

  it('hands the slicer one walk per transparent drawable, scenery for the backdrops', () => {
    const index = buildIndex()
    expect(index.walks).toHaveLength(ART_DRAWABLES.filter((d) => d.bg === 'magenta').length)
    // The two restyled MIW backdrops, plus every backdrop painted from words (legion-*).
    expect(index.scenery.map((s) => s.id).sort())
      .toEqual(['arena-bg', 'arena-scene-bg', ...ART_DRAWABLES.filter((d) => d.backdrop).map((d) => d.id)].sort())
    for (const w of index.walks) {
      expect(w.width).toBe(w.panel.w * w.cols)
      expect(w.height).toBe(w.panel.h * w.rows)
      const set = ART_DRAWABLES.find((d) => d.id === w.id)?.panels
      if (set) {
        // One file per panel; no alias (a panel's key names one icon, never the sheet).
        expect(w.layout).toBe('cells')
        expect(w.targets).toHaveLength(w.frames)
        expect(w.aliases).toEqual([])
      } else {
        expect(w.aliases.length).toBeGreaterThan(0)
        expect(w.layout).toBe(w.frames > 1 ? 'grid' : 'strip')
      }
    }
    // Empty by design: impact sheets fade out, the wings have a gap.
    const nominal = index.walks.filter((w) => w.gridCheck === 'nominal').map((w) => w.id)
    expect(nominal).toContain('prop-revive-wings')
    // Every impact sheet fades out by design — the six shipped ones and Tide's splash.
    const impacts = index.walks.filter((w) => w.id.startsWith('vfx-impact-')).map((w) => w.id)
    expect(impacts).toHaveLength(7)
    expect(nominal).toEqual(expect.arrayContaining(impacts))
  })
})

describe('the prompt documents', () => {
  const docs = promptDocs()

  it('are deterministic — a re-run cannot churn them', () => {
    expect(promptDocs()).toEqual(docs)
  })

  it('parse back into exactly the manifest\'s text — the Art Desk sends what it parses', () => {
    // DESK.md setup step 7: without this, the automated queue could paint from
    // text nobody wrote.
    let blocks = 0
    for (const [name, text] of Object.entries(docs)) {
      const jobs = parsePromptDoc(text, name) as { title: string; refName: string; target: string | null; prompt: string }[]
      const expected = ART_DRAWABLES.filter((d) => d.doc === name)
      expect(jobs, name).toHaveLength(expected.length)
      jobs.forEach((job, i) => {
        const d = expected[i]!
        expect(job.refName).toBe(referenceFile(d))
        expect(job.target).toBe(headingTarget(d))
        expect(job.prompt).toBe(promptBody(promptFor(d)))
        // Multi-attachment: the Attach line the desk reads names exactly the
        // manifest's finish references, in the manifest's order.
        expect((job as { styleRefs: string[] }).styleRefs, d.id).toEqual([...styleRefsOf(d)])
      })
      blocks += jobs.length
    }
    expect(blocks).toBe(ART_DRAWABLES.length)
  })

  it('attach the finish references FIRST and the layout reference LAST', () => {
    const docsText = promptDocs()['PROMPTS-LEGIONS-VFX.md']
    const jobs = parsePromptDoc(docsText, 'PROMPTS-LEGIONS-VFX.md') as { refName: string; styleRefs: string[] }[]
    const withRefs: string[] = []
    for (const job of jobs) {
      const order = attachmentsFor({ ...job, ref: job.refName }) as { kind: string; path: string }[]
      expect(order.at(-1)).toEqual({ kind: 'layout', path: `art-sheets/${job.refName}` })
      expect(order.slice(0, -1).map((a) => a.path)).toEqual(job.styleRefs.map((r) => `public/${r}`))
      if (job.styleRefs.length) withRefs.push(job.refName)
    }
    // Every new effect travels with finish references — the seven 3×3 bursts and
    // the two sprites the game moves (the black-hole vortex, the water
    // projectile). Other sheets in this document (the ground decals) may too,
    // after a flat first return.
    const effects = ART_DRAWABLES.filter((d) => d.doc === 'PROMPTS-LEGIONS-VFX.md' && !d.panels).map(referenceFile)
    expect(effects).toHaveLength(9)
    for (const r of effects) expect(withRefs, r).toContain(r)
  })

  it('name only finish references that ship, square like the sheet they brief', () => {
    for (const d of ART_DRAWABLES) {
      for (const r of styleRefsOf(d)) {
        const file = resolve(PUBLIC, r)
        expect(existsSync(file), `${d.id}: ${r}`).toBe(true)
        // A finish reference is never the painting this drawable produces.
        expect(targetsOf(d), d.id).not.toContain(r)
        if (d.styleRefs) {
          // Gemini leans toward an attachment's shape: a 3×3 sheet's refs stay square.
          const size = imageSize(readFileSync(file))
          expect(size.w, `${d.id}: ${r}`).toBe(size.h)
        }
      }
    }
    for (const w of buildIndex().walks) {
      const d = ART_DRAWABLES.find((x) => x.id === w.id)!
      expect((w as { styleRefs?: string[] }).styleRefs ?? [], w.id).toEqual([...styleRefsOf(d)])
    }
  })

  it('brief a new effect as a PAINTED volume, not a trace of its flat placeholder', () => {
    for (const d of ART_DRAWABLES.filter((x) => x.doc === 'PROMPTS-LEGIONS-VFX.md' && !x.panels)) {
      const p = promptFor(d)
      expect(p, d.id).toContain('READ THE ATTACHED IMAGES')
      expect(p, d.id).toContain('The LAST image is the LAYOUT reference')
      expect(p, d.id).toContain('are NOTATION for where things go')
      expect(p, d.id).toContain('FINISH — every shape becomes a painted VOLUME')
      expect(p, d.id).toContain('The glow lives INSIDE each shape')
      expect(p, d.id).toContain('EXACTLY #FF00FF')
      expect(p, d.id).not.toContain('vector cartoon')
      // A sheet must move between panels; a sprite has no panels (code moves it)
      // and must not be briefed as a fighter (no face, no "other fighters").
      if (d.cols * d.rows > 1) expect(p, d.id).toContain('Hold a thumbnail of panel 1 against a thumbnail of panel 5')
      else {
        expect(p, d.id).not.toMatch(/panel 5|lively expressive cartoon face/)
        expect(p, d.id).toContain('the new one drawn in the LAST attached image')
      }
    }
    // The sets keep their own block: the FX finish never leaks into them.
    for (const d of ART_DRAWABLES.filter((x) => x.panels)) expect(promptFor(d), d.id).not.toContain('painted VOLUME')
  })

  it('paint the black hole as ONE sprite the game spins — its 3×3 loop came back inconsistent', () => {
    // The model repaints every panel (ANIMATE.md): an effect that needs
    // identity from frame to frame is one painting plus code motion. The only
    // 3×3 loop left is the water flight, whose retry came back consistent.
    const hole = ART_DRAWABLES.find((d) => d.keys.includes('vfx-black-hole'))!
    expect([hole.cols, hole.rows]).toEqual([1, 1])
    expect(hasVfxPainter('vfx-black-hole')).toBe(true)
    expect(targetOf(hole)).toBe('images/attacks/black-hole_384x384.webp')
    expect(hole.exact, 'a 384 px file must not be capped to 256').toBe(true)
    const hp = promptFor(hole)
    expect(hp).toContain('ROTATIONALLY BALANCED')
    expect(hp).toContain('NO pink')
    const loops = ART_DRAWABLES.filter((d) => d.doc === 'PROMPTS-LEGIONS-VFX.md' && d.cols * d.rows === 9 && !d.gridCheck)
    expect(loops.map((d) => d.id)).toEqual(['vfx-proj-anim-water'])
  })

  it('never hand a new effect another element\'s effect sheet as a finish reference', () => {
    // A 3×3 sheet of a DIFFERENT element gets its subject copied, not just its
    // finish (the first water splash came back with the ice splitter's shards).
    // The water flight predates the rule and ships as painted.
    const SAME: Record<string, string[]> = {
      'vfx-frost-nova': ['ice-splitter'],
      'vfx-execute': ['shadow-splitter'],
      'sprite-black-hole': ['shadow-splitter']
    }
    for (const d of ART_DRAWABLES.filter((x) => x.doc === 'PROMPTS-LEGIONS-VFX.md' && !x.panels && x.id !== 'vfx-proj-anim-water')) {
      const sheets = styleRefsOf(d).filter((r) => r.includes('/animations/'))
      for (const r of sheets) expect(SAME[d.id]?.some((s) => r.includes(s)), `${d.id}: ${r}`).toBe(true)
      const p = promptFor(d)
      expect(p, d.id).toContain('The finish references are never subjects')
      expect(p, d.id).not.toContain('effect sheets, an icon, a fighter')
    }
  })

  it('fence every block once, with the heading outside the fence', () => {
    for (const text of Object.values(docs)) {
      const lines = text.split('\n')
      const headings = lines.filter((l) => l.startsWith('## ')).length
      const opens = lines.filter((l) => /^`{3,}text$/.test(l)).length
      const closes = lines.filter((l) => /^`{3,}$/.test(l)).length
      expect(opens).toBe(headings)
      expect(closes).toBe(headings)
    }
  })

  it('carry the clauses that decide whether a return is usable', () => {
    for (const d of ART_DRAWABLES) {
      const p = promptFor(d)
      expect(p, d.id).toContain('OUTPUT: one image')
      expect(p, d.id).toContain('BEFORE YOU CALL IT FINISHED')
      if (d.bg === 'opaque') {
        // A backdrop IS the background: a magenta clause would weld chroma into it.
        expect(p, d.id).not.toContain('#FF00FF')
        expect(p, d.id).toContain('IT FILLS THE IMAGE')
      } else {
        expect(p, d.id).toContain('EXACTLY #FF00FF')
        expect(p, d.id).toContain('KEEP ANY GLOW TIGHT')
      }
      if (d.cols * d.rows > 1) {
        expect(p, d.id).toContain('READ THE PANELS')
        expect(p, d.id).toMatch(/Not 1, not \d+, not \d+\./)
        expect(p, d.id).toContain('Do NOT draw the panel edges')
      }
      if (d.panels) {
        // Every panel named, in order, and the set held to one hand.
        d.panels.forEach((panel, i) => expect(p, d.id).toContain(`· Panel ${i + 1} — ${panel.name}:`))
        expect(p, d.id).toContain('ONE SET:')
        expect(p, d.id).toContain('A SUBJECT WITH NO FACE IS NOT AN EXCEPTION')
        expect(p, d.id).toContain('The ink is MEASURED')
        // A painted set must not be briefed as "vector" in the same breath.
        expect(p, d.id).not.toContain('vector cartoon')
      }
    }
  })

  it('quote the measured box once the bench has measured one', () => {
    const d = ART_DRAWABLES.find((x) => x.id === 'unit-fighter-3')!
    const p = promptFor(d, { w: 0.62, h: 0.71, cx: 0.5, cy: 0.52, bottom: 0.87 })
    expect(p).toContain('spans 62% of the canvas\'s width and 71% of its height')
  })

  it('tell the Frost Whirl repaint to fix its grey line, not to keep it (art-style §12)', () => {
    const p = promptFor(ART_DRAWABLES.find((x) => x.id === 'unit-fighter-2')!)
    expect(p).toContain('NOT its line')
    expect(p).not.toContain('the same outline weight')
  })

  it('quote each panel\'s own measured box for a set', () => {
    const d = ART_DRAWABLES.find((x) => x.id === 'legion-hud-icons')!
    const f = { w: 0.7, h: 0.64, cx: 0.5, cy: 0.5, bottom: 0.82 }
    const p = promptFor(d, f, d.panels!.map(() => f))
    expect(p).toContain('· Panel 1 — Heart: ')
    expect(p).toContain('It spans about 70% of its panel\'s width and 64% of its height.')
    // The heading names the folder the set's files land in, without parens.
    expect(p.split('\n')[0]).toMatch(/\(legion-hud-icons\.png → images\/legion\/icons\/\*\.webp ×8\)$/)
  })
})
