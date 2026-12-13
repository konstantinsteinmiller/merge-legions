import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import FModal from '@/components/molecules/FModal.vue'

/**
 * Esc closes the TOPMOST open modal, the same close a backdrop click does:
 * keyboard players were stuck in every window (the Options modal has no X).
 * A handler that already took the key (preventDefault) is left alone.
 */

vi.mock('@/use/useSound', () => ({ default: () => ({ playSound: vi.fn() }) }))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const mounted: VueWrapper[] = []
const open = (props: Record<string, unknown> = {}): VueWrapper => {
  const w = mount(FModal, { props: { modelValue: true, title: 'T', ...props }, global: { plugins: [i18n] }, attachTo: document.body })
  mounted.push(w)
  return w
}
const esc = (init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init })
  window.dispatchEvent(e)
  return e
}

afterEach(() => { while (mounted.length) mounted.pop()!.unmount() })

describe('FModal — Esc', () => {
  it('closes an open modal, even one without an X button', () => {
    const w = open({ isClosable: false })
    esc()
    expect(w.emitted('update:modelValue')).toEqual([[false]])
  })

  it('closes only the topmost of two open modals', () => {
    const below = open()
    const top = open()
    esc()
    expect(top.emitted('update:modelValue')).toEqual([[false]])
    expect(below.emitted('update:modelValue')).toBeUndefined()
  })

  it('leaves a key another handler already took', () => {
    const w = open()
    const onKey = (e: KeyboardEvent): void => e.preventDefault()
    window.addEventListener('keydown', onKey, { capture: true })
    esc()
    window.removeEventListener('keydown', onKey, { capture: true })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('does nothing once the modal is closed', async () => {
    const w = open()
    await w.setProps({ modelValue: false })
    esc()
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
})
