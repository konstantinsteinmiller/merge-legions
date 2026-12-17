import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

/**
 * ─── The arena rank tag ─────────────────────────────────────────────────────
 *
 * Three states — a number, a slot-holding "…", or nothing — plus the one rule a
 * stale board made necessary: the "of N" is never smaller than the player's own
 * rank ("#3 of 2" was seen live, a player ranked against a board that did not
 * count them yet).
 */

const lb = vi.hoisted(() => ({ rank: { value: 0 }, total: { value: 0 }, failed: { value: false }, list: false, open: { calls: 0 } }))

vi.mock('@/use/useLeaderboard', async () => {
  const { ref } = await import('vue')
  lb.rank = ref(0)
  lb.total = ref(0)
  lb.failed = ref(false)
  return {
    leaderboardEnabled: true,
    leaderboardFailed: computed(() => lb.failed.value),
    playerTotal: computed(() => lb.total.value),
    rankFor: () => lb.rank.value,
    // read per mount (`<script setup>`), so a test can switch the build between a baked and a live board
    get leaderboardListEnabled() { return lb.list },
    openLeaderboard: () => { lb.open.calls++ }
  }
})

import RankBadge from '@/components/atoms/RankBadge.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const render = (score: number) => mount(RankBadge, { props: { score }, global: { plugins: [i18n] } })
/** The tag's two lines, joined with a space (they are stacked, not inline). */
const text = (w: ReturnType<typeof render>): string =>
  ['.rank-badge__rank', '.rank-badge__of']
    .map((sel) => (w.find(sel).exists() ? w.find(sel).text().trim() : ''))
    .filter(Boolean)
    .join(' ')

beforeEach(() => {
  lb.rank.value = 0
  lb.total.value = 0
  lb.failed.value = false
  lb.list = false
  lb.open.calls = 0
})

describe('the rank tag', () => {
  it('shows the placing and the population', async () => {
    lb.rank.value = 183
    lb.total.value = 891
    const w = render(37)
    await nextTick()
    expect(text(w)).toBe('#183 of 891')
    expect(w.find('.rank-badge').attributes('aria-label')).toBe('Leaderboard rank 183 of 891')
  })

  it('never claims fewer players than the rank it shows', async () => {
    // A board that has not counted this player yet: two players above, total 2.
    lb.rank.value = 3
    lb.total.value = 2
    const w = render(12)
    await nextTick()
    expect(text(w)).toBe('#3 of 3')
  })

  it('groups big numbers', async () => {
    lb.rank.value = 11481
    lb.total.value = 15876
    const w = render(5)
    await nextTick()
    expect(text(w)).toBe('#11,481 of 15,876')
  })

  it('holds the slot with "…" while the first answer is on its way', async () => {
    const w = render(12)
    await nextTick()
    expect(text(w)).toBe('…')
    expect(w.find('.rank-badge').attributes('aria-hidden')).toBe('true')
  })

  it('renders nothing once the fetch failed with no board to fall back on', async () => {
    lb.failed.value = true
    const w = render(12)
    await nextTick()
    expect(w.find('.rank-badge').exists()).toBe(false)
  })

  it('renders nothing for a player who has cleared no wave', async () => {
    lb.rank.value = 99
    lb.total.value = 500
    const w = render(0)
    await nextTick()
    expect(w.find('.rank-badge').exists()).toBe(false)
  })
})

/**
 * ─── The HUD chip, and the glow on ranking up ───────────────────────────────
 *
 * The chip is the whole leaderboard in the HUD — no modal behind it — so a
 * better placing has to be SEEN: a glow and a small rising chevron when the
 * rank number drops, and nothing when it slips or merely arrives.
 */
describe('the HUD chip', () => {
  const chip = (score: number) =>
    mount(RankBadge, { props: { score, variant: 'chip' }, global: { plugins: [i18n] } })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number)
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one pill: the rank over its population', async () => {
    lb.rank.value = 1130
    lb.total.value = 2345
    const w = chip(40)
    await nextTick()
    expect(w.find('.rank-badge--chip').exists()).toBe(true)
    expect(w.find('.rank-badge__text .rank-badge__rank').text()).toBe('#1,130')
    expect(w.find('.rank-badge__text .rank-badge__of').text()).toBe('of 2,345')
    expect(w.find('.rank-badge').attributes('aria-label')).toBe('Leaderboard rank 1,130 of 2,345')
  })

  it('takes the tucked (hanging) shape only as a chip', async () => {
    lb.rank.value = 12
    lb.total.value = 90
    const tucked = mount(RankBadge, { props: { score: 5, variant: 'chip', tucked: true }, global: { plugins: [i18n] } })
    const tag = mount(RankBadge, { props: { score: 5, variant: 'tag', tucked: true }, global: { plugins: [i18n] } })
    await nextTick()
    expect(tucked.find('.rank-badge').classes()).toContain('rank-badge--tucked')
    expect(tag.find('.rank-badge').classes()).not.toContain('rank-badge--tucked')
  })

  it('glows when the placing improves, then settles', async () => {
    lb.rank.value = 200
    lb.total.value = 900
    const w = chip(30)
    await nextTick()
    expect(w.find('.rank-badge--glint').exists()).toBe(false)

    lb.rank.value = 150
    await nextTick()
    await vi.advanceTimersByTimeAsync(1)
    expect(w.find('.rank-badge--glint').exists()).toBe(true)
    expect(w.find('.rank-badge__up').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(1200)
    expect(w.find('.rank-badge--glint').exists()).toBe(false)
    expect(w.find('.rank-badge__up').exists()).toBe(false)
  })

  it('does not glow when the placing slips, or when the first rank arrives', async () => {
    const w = chip(30)
    await nextTick()
    // "…" → first answer: an arrival, not an improvement.
    lb.rank.value = 400
    lb.total.value = 900
    await nextTick()
    await vi.advanceTimersByTimeAsync(1)
    expect(w.find('.rank-badge--glint').exists()).toBe(false)
    // Others overtook the player.
    lb.rank.value = 420
    await nextTick()
    await vi.advanceTimersByTimeAsync(1)
    expect(w.find('.rank-badge--glint').exists()).toBe(false)
  })
})

// 2026-12-17: on a build with a LIVE board the badge opens the top-100 modal; a baked board (Poki, Yandex) has no
// list to show, so there it stays a label that taps fall through.
describe('the badge as the way into the board', () => {
  it('is a button that opens the board on a live-board build', async () => {
    lb.list = true
    lb.rank.value = 43
    lb.total.value = 269
    const w = render(6)
    await nextTick()
    const badge = w.find('.rank-badge')
    expect(badge.attributes('role')).toBe('button')
    expect(badge.attributes('tabindex')).toBe('0')
    expect(badge.attributes('aria-label')).toBe('Leaderboard rank 43 of 269. Open the leaderboard')
    await badge.trigger('click')
    await badge.trigger('keydown', { key: 'Enter' })
    expect(lb.open.calls).toBe(2)
  })

  it('stays a label on a baked-board build', async () => {
    lb.rank.value = 43
    lb.total.value = 269
    const w = render(6)
    await nextTick()
    const badge = w.find('.rank-badge')
    expect(badge.attributes('role')).toBe('img')
    expect(badge.attributes('tabindex')).toBeUndefined()
    expect(badge.attributes('data-opens')).toBeUndefined()
    await badge.trigger('click')
    expect(lb.open.calls).toBe(0)
  })
})
