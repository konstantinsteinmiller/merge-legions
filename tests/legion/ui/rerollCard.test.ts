import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { toRaw } from 'vue'
import { createI18n } from 'vue-i18n'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import en from '@/i18n/locales/en'
import ShopBar from '@/components/legion/ShopBar.vue'
import KitFrame from '@/components/legion/KitFrame.vue'
import useLegionRun from '@/use/useLegionRun'
import { revealFeature, __resetFeatureReveal } from '@/use/useFeatureReveal'
import type { RunState, ShopOffer } from '@/game/legion/types'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const legion = useLegionRun()
const setOffers = (n: number): void => {
  const offers = Array.from({ length: n }, (_, i): ShopOffer =>
    ({ id: 900 + i, kind: 'unit', unit: { family: 'ember', rank: 1 }, cost: 1, frozen: false, sold: false }))
  const cur = toRaw(legion.run.value) as RunState
  legion.__devSetRun!({ ...cur, shop: { ...cur.shop, offers } })
}
const make = (n: number, reroll = true) => {
  setOffers(n)
  return mount(ShopBar, { props: { rows: 3, cols: 2, sized: true, reroll }, global: { plugins: [i18n] } })
}
/** The row's children as rows: `c` a card, `R` the reroll card. */
const rows = (w: ReturnType<typeof make>): string[] =>
  [...w.find('.shop-row').element.children]
    .map((e) => e.classList.contains('shop-break') ? '|' : e.classList.contains('reroll-btn') ? 'R' : e.classList.contains('offer-card') ? 'c' : '')
    .join('').split('|')

describe('the reroll card in the compact console (owner 2026-12-26)', () => {
  beforeEach(() => revealFeature('reroll'))
  afterEach(() => __resetFeatureReveal())

  it('five offers: it stands on the sixth place', () => {
    expect(rows(make(5))).toEqual(['cc', 'cc', 'cR'])
  })
  it('fewer offers: on the next free place, never alone in a longer row', () => {
    expect(rows(make(3))).toEqual(['cc', 'cR'])
    expect(rows(make(4))).toEqual(['cc', 'cc', 'R'])
  })
  it('stays out of the row when the scene puts it elsewhere', () => {
    expect(rows(make(6, false))).toEqual(['cc', 'cc', 'cc'])
  })
  it('keeps the lesson anchor and is no drag source (a tap must reach the button)', () => {
    const b = make(5).find('.reroll-btn')
    expect(b.classes()).toContain('is-card')
    expect(b.attributes('data-lesson')).toBe('reroll-btn')
    expect(b.attributes('data-drag-src')).toBeUndefined()
  })
})

describe('the painted frame over a picture', () => {
  it('is eight plain background pieces round an empty middle', () => {
    const w = mount(KitFrame)
    expect(w.findAll('span').map((s) => s.classes()[0]))
      .toEqual(['kf-tl', 'kf-t', 'kf-tr', 'kf-l', 'kf-c', 'kf-r', 'kf-bl', 'kf-b', 'kf-br'])
  })
  // A bare ::after with only this border-image stayed invisible on the owner's iPhone, twice.
  it('no component draws panel-frame as a border-image again', () => {
    const src = resolve(__dirname, '../../../src')
    const bad = (readdirSync(src, { recursive: true }) as string[])
      .filter((f) => /\.(vue|sass|css|ts)$/.test(f)).map((f) => join(src, f))
      .filter((f) => /border-image[^\n]*--rk-panel-frame/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(src, f))
    expect(bad, 'use KitFrame.vue').toEqual([])
  })
})
