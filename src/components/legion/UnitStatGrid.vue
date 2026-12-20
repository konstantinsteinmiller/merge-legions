<script setup lang="ts">
/**
 * A unit's combat numbers as a small icon grid (owner 2026-12-20: "tapping a
 * unit should show its stats — attack, defense, attack speed and life — and the
 * codex too"). Used by the scene's info tip (tap / long-press a unit) and by the
 * codex detail. The numbers come from `unitStatLines` (stats.ts), so the tip, the
 * codex and the battle sim can never disagree.
 */
import { useI18n } from 'vue-i18n'
import type { TipStat } from '@/use/useLegionFx'
import { artSrc } from '@/use/useArtOverrides'
import { runeIconSrc } from '@/use/useRuneKit'

defineProps<{ stats: readonly TipStat[]; compact?: boolean }>()
const { t } = useI18n()
// The painted icons (ui-todo 2026-12-20): the recap's heart / sword / shield,
// the speed toggle's bolt, and kit 25's bow. The SVGs below stay as the fallback.
const icons: Record<TipStat['key'], string | null> = {
  hp: artSrc('icon-heart'),
  atk: artSrc('icon-sword'),
  def: artSrc('icon-shield'),
  spd: runeIconSrc('speed'),
  range: runeIconSrc('stat-range')
}
</script>

<template lang="pug">
  dl.usg(:class="{ 'is-compact': compact }")
    div.usg-row(v-for="s in stats" :key="s.key" :class="'usg-row--' + s.key")
      dt.usg-label
        img.usg-icon(v-if="icons[s.key]" :src="icons[s.key] ?? undefined" alt="" draggable="false")
        svg.usg-icon(v-else viewBox="0 0 24 24" aria-hidden="true")
          path(v-if="s.key === 'hp'" d="M12 20.5 4.2 12.9A4.8 4.8 0 0 1 11 6.1l1 1 1-1a4.8 4.8 0 0 1 6.8 6.8Z" fill="#ff5a6a" stroke="#3a0a10" stroke-width="1.4" stroke-linejoin="round")
          g(v-else-if="s.key === 'atk'" stroke="#2a1a05" stroke-width="1.3" stroke-linejoin="round")
            path(d="M14.5 3.5h6v6L10 20l-2.5.5L8 18Z" fill="#e8edf5")
            path(d="m5 14 5 5-2 2-1.5-1.5L4 22l-2-2 2.5-2.5L3 16Z" fill="#c9923a")
          path(v-else-if="s.key === 'def'" d="M12 2.8 19.5 5.6v5.6c0 4.6-3.1 8.4-7.5 10-4.4-1.6-7.5-5.4-7.5-10V5.6Z" fill="#8fb4d8" stroke="#10243a" stroke-width="1.4" stroke-linejoin="round")
          path(v-else-if="s.key === 'spd'" d="M13.5 2.5 5 13.5h6l-1.5 8 8.5-11h-6Z" fill="#ffd23a" stroke="#3a2a00" stroke-width="1.4" stroke-linejoin="round")
          g(v-else stroke="#0f2a1a" stroke-width="1.4" stroke-linecap="round" fill="none")
            path(d="M4 20 20 4" stroke="#9be08a" stroke-width="2.2")
            path(d="M14.5 4H20v5.5" stroke="#9be08a" stroke-width="2.2")
        span {{ t('legion.stats.' + s.key) }}
      dd.usg-value.game-text {{ s.value }}
</template>

<style scoped lang="sass">
.usg
  display: grid
  grid-template-columns: repeat(2, minmax(0, 1fr))
  gap: 3px 10px
  margin: 4px 0 0
.usg-row
  display: flex
  align-items: center
  justify-content: space-between
  gap: 6px
  min-width: 0
.usg-label
  display: flex
  align-items: center
  gap: 3px
  min-width: 0
  font-size: 11px
  line-height: 1.1
  opacity: 0.85
  span
    overflow: hidden
    text-overflow: ellipsis
    white-space: nowrap
.usg-icon
  flex: none
  width: 15px
  height: 15px
  object-fit: contain
.usg-value
  margin: 0
  font-size: 13px
  font-weight: 900
  line-height: 1
  color: #fff3c4
  white-space: nowrap
.is-compact
  gap: 2px 8px
  .usg-label
    font-size: 10px
  .usg-value
    font-size: 12px
</style>
