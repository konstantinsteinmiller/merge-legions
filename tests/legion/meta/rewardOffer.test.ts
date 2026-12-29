import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

/** The "×2" payout offer beside Claim (owner 2026-12-29), and the entrance rule that hid the speed switch. */

const load = async (coin: boolean, coins = 500) => {
  vi.resetModules()
  const canRedeem = (cost: number): boolean => !coin || coins >= cost
  const useReward = () => ({ buffsCostCoins: coin, rewardAvailable: computed(() => true), canRedeem, coins: ref(coins) })
  vi.doMock('@/use/useReward', () => ({ default: useReward, useReward, formatCost: (n: number) => String(n) }))
  return (await import('@/components/legion/meta/RewardButton.vue')).default
}
afterEach(() => { vi.doUnmock('@/use/useReward') })

const props = { label: '2× Gold', cost: 110, mark: '×2' }

describe('RewardButton: the ×2 offer', () => {
  it('costs gems: the mark, then the price; the label stays its name', async () => {
    const w = mount(await load(true), { props })
    const b = w.get('button')
    expect(b.classes()).toEqual(expect.arrayContaining(['reward-btn--offer', 'is-paid']))
    expect(b.get('.reward-btn__mark').text()).toBe('×2')
    expect(b.get('.reward-btn__price').text()).toBe('110')
    expect(b.find('.reward-btn__label').exists()).toBe(false)
    expect(b.attributes('aria-label')).toBe('2× Gold')
    await b.trigger('click')
    expect(w.emitted('redeem')).toHaveLength(1)
  })

  it('too expensive: shown greyed, and a tap does nothing', async () => {
    const w = mount(await load(true, 20), { props })
    expect(w.get('button').classes()).toContain('is-poor')
    await w.get('button').trigger('click')
    expect(w.emitted('redeem')).toBeUndefined()
  })

  it('a video: no price, the gem says what doubles', async () => {
    const w = mount(await load(false), { props })
    expect(w.get('button').classes()).not.toContain('is-paid')
    expect(w.find('.reward-btn__price').exists()).toBe(false)
    expect(w.find('.reward-btn__gem').exists()).toBe(true)
  })

  it('without a mark it is the button it was', async () => {
    const w = mount(await load(true), { props: { label: 'Free', cost: 12 } })
    expect(w.get('button').classes()).not.toContain('reward-btn--offer')
    expect(w.get('.reward-btn__label').text()).toBe('Free')
  })
})

describe('weak devices in a battle', () => {
  it('hold ambient animations, but never the entrance of a control (it starts at scale 0)', () => {
    const src = readFileSync(resolve(__dirname, '../../../src/views/LegionScene.vue'), 'utf8').replace(/\r\n/g, '\n')
    const rule = src.slice(src.indexOf('\n.legion-scene.is-lowfx\n'))
    const paused = rule.indexOf('animation-play-state: paused !important')
    const pop = rule.search(/\.reveal-pop\n\s+animation-play-state: running, paused, paused !important/)
    expect(paused).toBeGreaterThan(0)
    // same specificity: the exception only wins by coming after
    expect(pop).toBeGreaterThan(paused)
  })
})
