import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

/**
 * The intro's Skip: the kit's painted button with a Space keycap (desktop), and
 * the Space key itself skips the whole cutscene — not just one beat.
 */
vi.mock('@/use/useSound', () => ({ default: () => ({ playSound: vi.fn() }) }))

import { introPhase } from '@/use/useIntro'
import IntroOverlay from '@/components/legion/IntroOverlay.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

afterEach(() => {
  vi.useRealTimers()
  introPhase.value = 'done'
  document.body.innerHTML = ''
})

const mountPlaying = () => {
  introPhase.value = 'playing'
  return mount(IntroOverlay, { global: { plugins: [i18n] }, attachTo: document.body })
}

describe('intro skip', () => {
  it('shows the painted Skip button with the Space keycap', async () => {
    const w = mountPlaying()
    await nextTick()
    const btn = w.find('.intro__skip .f-button')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain(en.legionIntro.skip)
    expect(w.find('.intro__skip .intro__key svg').exists()).toBe(true)
    w.unmount()
  })

  it('Space skips the whole intro; Enter only steps a beat', async () => {
    vi.useFakeTimers()
    const w = mountPlaying()
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    vi.advanceTimersByTime(800)
    expect(introPhase.value).toBe('playing')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))
    vi.advanceTimersByTime(800)
    expect(introPhase.value).toBe('done')
    w.unmount()
  })

  it('a click on Skip ends it too', async () => {
    vi.useFakeTimers()
    const w = mountPlaying()
    await nextTick()
    await w.find('.intro__skip .f-button').trigger('click')
    vi.advanceTimersByTime(800)
    expect(introPhase.value).toBe('done')
    w.unmount()
  })
})
