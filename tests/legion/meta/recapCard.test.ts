import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import { FAMILIES } from '@/game/legion/families'
import { ensureLine, playRound, result } from './helpers'

/**
 * The recap card opens in ONE piece (owner 2026-12-29: it jittered while it built itself up): it is mounted while the
 * battle still ends, inert and silent, and opening it changes no content — so nothing can shift.
 */
vi.mock('@/game/legion/tuning', () => ({ tunePower: () => 1 }))
const played = vi.hoisted(() => [] as string[])
vi.mock('@/use/useSound', () => ({ default: () => ({ playSound: (n: string) => { played.push(n) }, playLoop: vi.fn(), playRandomVariant: vi.fn() }) }))
vi.mock('@/use/useReward', async () => {
  const { computed: c } = await import('vue')
  const api = () => ({ buffsCostCoins: false, rewardAvailable: c(() => true), canRedeem: () => true, redeem: async () => true })
  return { formatCost: (n: number) => String(n), useReward: api, default: api }
})

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const opts = { global: { plugins: [i18n] }, attachTo: document.body }

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  document.body.innerHTML = ''
  played.length = 0
})

const setup = async () => {
  const api = (await import('@/use/useLegionRun')).default()
  const { default: RecapCard } = await import('@/components/legion/RecapCard.vue')
  return { api, RecapCard }
}
/** The card's content without its two state marks and the random idle phases of the drawn units. */
const inner = (html: string): string => html.replace(/--bob-delay: ?[^;"]*/g, '')

describe('RecapCard', () => {
  for (const outcome of ['win', 'loss', 'draw'] as const) {
    it(`${outcome}: built early, inert and silent; opening changes nothing inside`, async () => {
      const { api, RecapCard } = await setup()
      await playRound(api, 'win')
      await playRound(api, 'loss')
      ensureLine(api)
      await api.fight()
      api.prepareRecap({ ...result(outcome), mvp: { player: { uid: 1, look: { kind: 'fighter', tier: FAMILIES.ember.forms[0] }, damage: 1234 }, enemy: null } } as never)
      const w = mount(RecapCard, { ...opts, props: { open: false } })
      await flushPromises()
      expect(w.classes()).not.toContain('is-open')
      expect(w.attributes('inert')).toBeDefined()
      expect(played).toEqual([])
      await w.find('.recap-continue').trigger('click')
      expect(api.phase.value).toBe('battle') // a waiting card does nothing
      expect(w.text()).toContain('1234') // the final number, no count-up
      const before = inner(w.find('.recap-shell').html())

      api.finishBattle({ ...result(outcome), mvp: { player: { uid: 1, look: { kind: 'fighter', tier: FAMILIES.ember.forms[0] }, damage: 1234 }, enemy: null } } as never)
      await w.setProps({ open: true })
      await flushPromises()
      expect(w.classes()).toContain('is-open')
      expect(w.attributes('inert')).toBeUndefined()
      expect(played).toEqual([`recap-${outcome}`])
      expect(inner(w.find('.recap-shell').html())).toBe(before)

      await w.find('.recap-continue').trigger('click')
      expect(api.phase.value).toBe('shop')
      w.unmount()
    })
  }

  it('the last heart: the Second Chance row is in the card before it opens', async () => {
    const { api, RecapCard } = await setup()
    let guard = 0
    while (api.lives.value > 1 && guard++ < 30) await playRound(api, 'loss')
    ensureLine(api)
    let last = await api.fight()
    // a boss round takes no heart: play on to the round that takes the last one
    while (last && api.prepareRecap(result('loss')) && api.recapRun.value.lives > 0 && guard++ < 40) {
      api.finishBattle(result('loss')); api.closeRecap(); ensureLine(api)
      last = await api.fight()
    }
    const w = mount(RecapCard, { ...opts, props: { open: false } })
    await flushPromises()
    expect(api.lives.value).toBe(1)
    expect(w.find('.second-chance').exists()).toBe(true)
    w.unmount()
  })

  it('opens at once when it is mounted open (a reload in the recap)', async () => {
    const { api, RecapCard } = await setup()
    await playRound(api, 'win')
    ensureLine(api)
    await api.fight()
    api.finishBattle(result('win'))
    const w = mount(RecapCard, opts)
    await flushPromises()
    expect(w.classes()).toContain('is-open')
    expect(played).toEqual(['recap-win'])
    w.unmount()
  })
})
