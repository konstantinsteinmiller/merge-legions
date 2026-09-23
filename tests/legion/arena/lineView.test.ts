import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import LineView from '@/components/legion/arena/LineView.vue'
import { dragActive, dragUnit, dragFrom, hoverDrop, hoverIntent, resetDragState } from '@/use/useLegionDragState'
import type { LegionUnit } from '@/game/legion/types'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const line: (LegionUnit | null)[] = [
  { uid: 1, family: 'ember', rank: 2 },
  null,
  { uid: 2, family: 'frost', rank: 1 },
  null,
  null
]
const make = () => mount(LineView, { props: { line }, global: { plugins: [i18n] } })
const slot = (w: ReturnType<typeof make>, i: number) => w.find(`[data-drop="line-${i}"]`)

afterEach(() => resetDragState())

describe('LineView — the §3.3 DOM anchors', () => {
  it('renders five drop targets with lesson and reveal anchors; drag sources only where a unit stands', () => {
    const w = make()
    for (let i = 0; i < 5; i++) {
      const s = slot(w, i)
      expect(s.exists()).toBe(true)
      expect(s.attributes('data-lesson')).toBe(`line-${i}`)
      expect(s.attributes('data-reveal-key')).toBe(`line-${i}`)
      expect(s.attributes('data-drag-src')).toBe(line[i] ? `line-${i}` : undefined)
      expect(s.attributes('aria-label')).toBeTruthy()
    }
    // Empty slots show a sigil, occupied ones the unit.
    expect(slot(w, 1).find('.lv-sigil').exists()).toBe(true)
    expect(slot(w, 0).find('.au').exists()).toBe(true)
  })

  it('never handles pointer events itself (the scene owns input)', () => {
    const w = make()
    const html = w.html()
    expect(html).not.toMatch(/@pointer|onPointer/)
    expect(Object.keys(slot(w, 0).attributes()).some((a) => a.startsWith('on'))).toBe(false)
  })

  it('lights targets from useLegionDragState: merge gold, place family, swap arrows, invalid nothing', async () => {
    const w = make()
    dragActive.value = true
    dragUnit.value = { family: 'ember', rank: 2 }
    dragFrom.value = 'bench-3'
    await nextTick()
    // Candidates while carrying: the twin glows gold, empty slots in the family colour.
    expect(slot(w, 0).classes()).toContain('hl-cand-merge')
    expect(slot(w, 1).classes()).toContain('hl-cand-place')
    expect(slot(w, 2).classes()).not.toContain('hl-cand-merge')

    hoverDrop.value = 'line-0'
    hoverIntent.value = 'merge'
    await nextTick()
    expect(slot(w, 0).classes()).toContain('hl-merge')

    hoverDrop.value = 'line-1'
    hoverIntent.value = 'place'
    await nextTick()
    expect(slot(w, 1).classes()).toContain('hl-place')

    hoverDrop.value = 'line-2'
    hoverIntent.value = 'swap'
    await nextTick()
    expect(slot(w, 2).classes()).toContain('hl-swap')
    expect(slot(w, 2).find('.lv-swap').exists()).toBe(true)

    hoverIntent.value = 'invalid'
    await nextTick()
    const cls = slot(w, 2).classes()
    expect(cls.some((c) => c.startsWith('hl-') && !c.startsWith('hl-cand'))).toBe(false)
  })

  it('ghosts the unit being carried away', async () => {
    const w = make()
    dragActive.value = true
    dragUnit.value = { family: 'ember', rank: 2 }
    dragFrom.value = 'line-0'
    await nextTick()
    expect(slot(w, 0).classes()).toContain('is-drag-src')
  })
})
