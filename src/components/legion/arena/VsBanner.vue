<script setup lang="ts">
/**
 * The "vs" moment of the intro: VS slams in, the opponent's card slides out
 * of the portal side — their banner portrait, name and trophies (bosses: the
 * boss's name and a BOSS tag instead of trophies). Ghosts wear crimson, bots
 * the corrupted violet, bosses red.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'
import type { ArenaOpponent } from '@/components/legion/arena/arenaTypes'
import { bossArt, WALKER_ART } from '@/components/legion/arena/arenaLook'

const props = defineProps<{ opponent: ArenaOpponent }>()
const { t } = useI18n()

const tone = computed(() => {
  if (props.opponent.boss || props.opponent.source === 'boss') return 'boss'
  return props.opponent.source === 'ghost' ? 'ghost' : 'bot'
})
const portrait = computed(() => {
  const b = props.opponent.banner
  if (!b) return null
  if (b.kind === 'fighter') return { tier: b.tier, art: null as string | null }
  if (b.kind === 'boss') return { tier: 0, art: artSrc(bossArt(b.boss)) }
  return { tier: 0, art: artSrc(WALKER_ART[b.walker]) }
})
const trophies = computed(() => Math.max(0, Math.round(props.opponent.trophies)))
const trophyArt = shippedSrc(SHIPPED_ICON.trophy)
</script>

<template lang="pug">
  div.vs(:class="'vs-' + tone" role="status" aria-live="polite")
    div.vs-slash
    span.vs-word.game-text {{ t('legionArena.vs') }}
    div.vs-card
      div.vs-portrait(v-if="portrait")
        IngredientUnit.vs-fighter(v-if="portrait.tier" :tier="portrait.tier" :still="true" :bare="true")
        img(v-else-if="portrait.art" :src="portrait.art" alt="" draggable="false")
      div.vs-text
        span.vs-name.game-text {{ opponent.name }}
        span.vs-boss-tag(v-if="tone === 'boss'") {{ t('legionArena.boss') }}
        span.vs-trophies(v-else :aria-label="t('legionArena.trophies', { n: trophies })")
          img(v-if="trophyArt" :src="trophyArt" alt="" draggable="false")
          svg(v-else viewBox="0 0 24 24" aria-hidden="true")
            path(d="M7 3h10v2h3v3a4.5 4.5 0 0 1-4.1 4.5A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1a5 5 0 0 1-2.9-3.4A4.5 4.5 0 0 1 4 8V5h3V3zm0 4H6v1a2.5 2.5 0 0 0 1.3 2.2A5 5 0 0 1 7 9V7zm10 0v2c0 .4 0 .8-.1 1.2A2.5 2.5 0 0 0 18 8V7h-1z" fill="#ffd23c" stroke="#5a3a00" stroke-width="0.8")
          span.game-text {{ trophies }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.vs
  position: absolute
  left: 50%
  // below the army HP bars and their portraits (the bars sit at --bv-top), so
  // the VS card never covers them
  top: max(22%, calc(var(--bv-top, clamp(40px, 10.5cqh, 60px)) + clamp(34px, 10cqmin, 56px)))
  display: flex
  align-items: center
  gap: clamp(6px, 2cqw, 14px)
  transform: translateX(-50%)
  pointer-events: none
  --tone: #b04bff
  --tone-deep: #3a0f6a
.vs-ghost
  --tone: #ff3b5c
  --tone-deep: #5a0718
.vs-boss
  --tone: #ff4a2a
  --tone-deep: #5a0a04

.vs-slash
  position: absolute
  left: -20%
  right: -20%
  top: 50%
  height: 62%
  transform: translateY(-50%) skewX(-18deg)
  background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--tone-deep) 85%, transparent) 18%, color-mix(in srgb, var(--tone-deep) 85%, transparent) 82%, transparent 100%)
  box-shadow: 0 0 24px color-mix(in srgb, var(--tone) 50%, transparent)
  animation: vs-slash 0.35s cubic-bezier(0.2, 0.9, 0.3, 1) both
  z-index: -1

.vs-word
  font-weight: 900
  font-style: italic
  font-size: clamp(22px, 9cqmin, 54px)
  line-height: 1
  color: #fff4c8
  text-shadow: 2px 2px 0 #000, -1px -1px 0 #000, 0 0 14px var(--tone), 0 0 26px #ffb13b
  animation: vs-slam 0.42s cubic-bezier(0.2, 1.5, 0.4, 1) both
  letter-spacing: -0.04em

.vs-card
  display: flex
  align-items: center
  gap: clamp(4px, 1.4cqw, 10px)
  padding: clamp(3px, 1cqmin, 8px) clamp(8px, 2.4cqw, 16px) clamp(3px, 1cqmin, 8px) clamp(3px, 1cqmin, 6px)
  border-radius: 9999px
  // the kit's slate plate in bronze; the side's tone as wash and glow
  background: radial-gradient(120% 140% at 0% 50%, color-mix(in srgb, var(--tone) 34%, transparent), transparent 70%), linear-gradient(180deg, #2a3a52 0%, #141d2c 100%)
  border: 2px solid var(--rk-bronze)
  box-shadow: inset 0 0 0 1px var(--rk-bronze-deep), 0 0 0 1px var(--rk-ink), 0 0 16px color-mix(in srgb, var(--tone) 50%, transparent), 0 4px 0 rgba(3, 6, 12, 0.5)
  animation: vs-card 0.45s 0.1s cubic-bezier(0.2, 1.3, 0.4, 1) both
  max-width: 62cqw

.vs-portrait
  flex: none
  width: clamp(26px, 10cqmin, 52px)
  height: clamp(26px, 10cqmin, 52px)
  border-radius: 50%
  background: radial-gradient(circle, color-mix(in srgb, var(--tone) 45%, transparent) 0%, transparent 70%)
  transform: scaleX(-1)
  img
    width: 100%
    height: 100%
    object-fit: contain
.vs-bot .vs-portrait
  filter: url(#lg-corrupt) drop-shadow(0 0 3px rgba(140, 60, 255, 0.9))

.vs-text
  display: flex
  flex-direction: column
  align-items: flex-start
  min-width: 0
.vs-name
  font-weight: 900
  font-size: clamp(11px, 4cqmin, 20px)
  line-height: 1.1
  color: #fff
  white-space: nowrap
  overflow: hidden
  text-overflow: ellipsis
  max-width: 44cqw
.vs-trophies
  display: inline-flex
  align-items: center
  gap: 3px
  font-weight: 900
  font-size: clamp(10px, 3.3cqmin, 16px)
  color: #ffe9a0
  svg, img
    width: 1.1em
    height: 1.1em
  img
    object-fit: contain
.vs-boss-tag
  margin-top: 1px
  padding: 0 0.45em
  border-radius: 9999px
  background: var(--rk-grad-threat)
  border: 1px solid var(--rk-bronze)
  font-weight: 900
  font-size: clamp(8px, 2.6cqmin, 13px)
  letter-spacing: 0.08em
  color: #fff

@keyframes vs-slam
  0%
    transform: scale(3) rotate(-8deg)
    opacity: 0
  60%
    transform: scale(0.9) rotate(2deg)
    opacity: 1
  100%
    transform: scale(1) rotate(0deg)
@keyframes vs-card
  0%
    transform: translateX(40%)
    opacity: 0
  100%
    transform: translateX(0)
    opacity: 1
@keyframes vs-slash
  0%
    transform: translateY(-50%) skewX(-18deg) scaleX(0)
  100%
    transform: translateY(-50%) skewX(-18deg) scaleX(1)

@media (prefers-reduced-motion: reduce)
  .vs-word, .vs-card, .vs-slash
    animation-duration: 0.01s
</style>
