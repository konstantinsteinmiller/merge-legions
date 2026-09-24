// The evolution lines (docs/evolution-bible.md): 8 families × exactly 5
// drawn designs, every drawing well-formed SVG with ids owned by its uid.

import { describe, expect, it } from 'vitest'
import { FAMILY_ORDER } from '@/game/legion/families'
import { EVOLUTION, EVOLUTION_STAGES, LINEAGES, drawEvolution } from '@/game/legion/evolution/designs'
import { f, face, pen, type EyeKind, type Mood, type Mouth } from '@/game/legion/evolution/kit'

const SVG_NS = 'http://www.w3.org/2000/svg'
const parse = (markup: string): Document =>
  new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}" viewBox="0 0 100 100">${markup}</svg>`, 'image/svg+xml')
const idsOf = (doc: Document): string[] => [...doc.querySelectorAll('[id]')].map((el) => el.id)
const refsOf = (markup: string): string[] => [...markup.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]!)

const ALL = FAMILY_ORDER.flatMap((family) => EVOLUTION[family].map((design, i) => ({ family, stage: i + 1, design })))

describe('the registry', () => {
  it('has all 8 families, each with exactly 5 designs', () => {
    expect(Object.keys(EVOLUTION).sort()).toEqual([...FAMILY_ORDER].sort())
    expect(EVOLUTION_STAGES).toBe(5)
    for (const family of FAMILY_ORDER) {
      expect(EVOLUTION[family], family).toHaveLength(5)
      expect(LINEAGES[family].family).toBe(family)
      expect(LINEAGES[family].stages).toBe(EVOLUTION[family])
    }
    expect(ALL).toHaveLength(40)
  })

  it('names every design once, and gives each a painter blurb and its family invariants', () => {
    const names = ALL.map((a) => a.design.name)
    expect(new Set(names).size, 'names are unique across all 40').toBe(40)
    for (const { family, stage, design } of ALL) {
      expect(design.name.trim().length, `${family}-${stage}`).toBeGreaterThan(2)
      expect(design.blurb.length, `${family}-${stage} blurb`).toBeGreaterThan(80)
    }
    for (const family of FAMILY_ORDER) {
      const L = LINEAGES[family]
      for (const k of ['concept', 'core', 'eyes', 'signature'] as const) expect(L[k].length, `${family}.${k}`).toBeGreaterThan(20)
    }
  })

  it('marks Ember and Frost as the reference lines', () => {
    expect(LINEAGES.ember.quality).toBe('reference')
    expect(LINEAGES.frost.quality).toBe('reference')
  })

  it('drawEvolution clamps the stage into 1..5', () => {
    expect(drawEvolution('ember', 0, 'q')).toBe(EVOLUTION.ember[0].draw('q'))
    expect(drawEvolution('ember', 9, 'q')).toBe(EVOLUTION.ember[4].draw('q'))
  })
})

describe('every drawing', () => {
  it.each(ALL.map((a) => [`${a.family}-${a.stage} ${a.design.name}`, a] as const))('%s is well-formed SVG', (_label, { design }) => {
    const markup = design.draw('uq')
    expect(markup.length).toBeGreaterThan(200)
    expect(markup).not.toMatch(/NaN|undefined|Infinity|null|\[object/)
    expect(markup, 'no text in creature art (it gets mirrored)').not.toMatch(/<text\b/)
    const doc = parse(markup)
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.documentElement.namespaceURI).toBe(SVG_NS)
    expect(doc.documentElement.childElementCount).toBeGreaterThan(3)
  })

  it.each(ALL.map((a) => [`${a.family}-${a.stage}`, a] as const))('%s: its ids start with the uid, are unique and every url(#…) resolves', (_label, { design }) => {
    const markup = design.draw('uq7')
    const ids = idsOf(parse(markup))
    expect(new Set(ids).size, 'no duplicate id inside one drawing').toBe(ids.length)
    for (const id of ids) expect(id.startsWith('uq7-'), id).toBe(true)
    for (const ref of refsOf(markup)) expect(ids, `dangling url(#${ref})`).toContain(ref)
  })

  it('never shares an id between two instances (unique ids per uid)', () => {
    for (const { family, stage, design } of ALL) {
      const a = idsOf(parse(design.draw('alpha')))
      const b = new Set(idsOf(parse(design.draw('beta'))))
      for (const id of a) expect(b.has(id), `${family}-${stage} ${id}`).toBe(false)
    }
    // …and a whole page of them never collides either.
    const page = ALL.flatMap(({ family, stage, design }) => idsOf(parse(design.draw(`p-${family}-${stage}`))))
    expect(new Set(page).size).toBe(page.length)
  })

  it('is deterministic: the same uid draws the same markup', () => {
    for (const { design } of ALL) expect(design.draw('d1')).toBe(design.draw('d1'))
  })

  it('gets more ornate up the line (stage 5 carries more parts than stage 1)', () => {
    for (const family of FAMILY_ORDER) {
      const count = (i: number): number => parse(EVOLUTION[family][i]!.draw('c')).querySelectorAll('*').length
      expect(count(4), family).toBeGreaterThan(count(0))
    }
  })
})

describe('the kit', () => {
  it('sanitises the uid into the ids and prints numbers compactly without masking NaN', () => {
    const p = pen('a b/c"d')
    expect(p.id('x')).toBe('abcd-x0')
    expect(f(1.23456)).toBe('1.23')
    expect(f(-0.0001)).toBe('0')
    expect(f(Number.NaN)).toBe('NaN')
  })

  it('draws every face combination without NaN (the family agents will try them all)', () => {
    const eyes: EyeKind[] = ['round', 'glow', 'cyclops']
    const moods: Mood[] = ['cute', 'bold', 'fierce', 'fury', 'regal', 'smug']
    const mouths: Mouth[] = ['smile', 'cat', 'o', 'smirk', 'fang', 'grin', 'fangs', 'snarl', 'roar', 'none']
    for (const eye of eyes) for (const mood of moods) for (const mouth of mouths) {
      const p = pen('fc')
      const m = p.done(face(p, { x: 52, y: 50, s: 1.1, eye, mood, mouth, pupil: eye === 'cyclops' ? 'star' : 'slit', socket: '#222', blush: '#f99' }))
      expect(m, `${eye}/${mood}/${mouth}`).not.toMatch(/NaN|undefined/)
      expect(parse(m).querySelector('parsererror'), `${eye}/${mood}/${mouth}`).toBeNull()
    }
  })
})
