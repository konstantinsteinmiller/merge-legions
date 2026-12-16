import { describe, expect, it } from 'vitest'
import { softHyphenate } from '@/use/useFitText'

// Shop-card names that v-fit-text puts on two lines must break at a syllable
// with a visible hyphen (owner 2026-12-16: "Scheiterhaufenr / itter").
const show = (s: string) => s.replace(/\u00AD/g, '-')

describe('softHyphenate', () => {
  it('marks syllable joints in long compounds', () => {
    expect(show(softHyphenate('Scheiterhaufenritter'))).toBe('Schei-ter-hau-fen-rit-ter')
    expect(show(softHyphenate('Umhangbeschwörer'))).toContain('Umhang-be')
    expect(show(softHyphenate('Повелитель'))).toBe('Пове-ли-тель')
  })
  it('never changes the visible text', () => {
    for (const n of ['Scheiterhaufenritter', 'Schwarzes-Loch-Titan', 'Magma Mote', '炎の守護者', 'Strażnik Płomienia'])
      expect(softHyphenate(n).replace(/\u00AD/g, '')).toBe(n)
  })
  it('leaves short words, sound clusters and scripts without vowels alone', () => {
    expect(softHyphenate('Magma Mote')).toBe('Magma Mote')
    expect(softHyphenate('炎の守護者ドラゴン王')).toBe('炎の守護者ドラゴン王')
    expect(show(softHyphenate('Feuerschwinge'))).not.toMatch(/s-ch|c-h/)
  })
})
