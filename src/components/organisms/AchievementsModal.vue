<script setup lang="ts">
/**
 * Achievements (Merge Legions) — lifetime milestones off the legion event bus
 * (`useAchievements`). Claimable rows float to the top; a claim flies its
 * war-chest gold into the wallet badge at the top of the modal.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import useAchievements, { claimableFirst, type AchievementView } from '@/use/useAchievements'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { LEAGUES } from '@/game/legion/leagues'
import useSounds from '@/use/useSound'

const props = withDefaults(defineProps<{
  modelValue: boolean
  /** Merge Legions: this wallet is the WAR CHEST — the chest badge, violet
   *  gems flying into it, the chest on every reward (never the round-gold
   *  coin; art-style §4). The dormant MIW screens keep the coin. */
  warChest?: boolean
}>(), { warChest: false })
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'coins-awarded', sourceEl: HTMLElement): void
}>()

const { t } = useI18n()
const { playSound } = useSounds()
const { list, claim } = useAchievements()
const walletRef = ref<InstanceType<typeof CoinBadge> | null>(null)

// ─── Claimable first ─────────────────────────────────────────────────────────
// Anything claimable is hoisted to the top; everything else keeps its authored
// order, so the moment a row is claimed it drops back to exactly where it
// belongs. The `<TransitionGroup>` move animates the travel.
const ordered = computed(() => claimableFirst(list.value))

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

/** League achievements read their target as a league name, not "0 / 3". */
const progressLabel = (a: AchievementView): string => {
  if (a.metric === 'league') {
    const cur = LEAGUES[Math.min(a.current, LEAGUES.length - 1)]!
    return t(`legionMeta.leagues.${cur.id}`)
  }
  return t('achievements.progress', { c: Math.min(a.current, a.target), t: a.target })
}

const onClaim = (id: string, event: MouseEvent): void => {
  const el = event.currentTarget as HTMLElement
  const reward = claim(id)
  if (reward > 0) {
    emit('coins-awarded', el)
    playSound('reward-continue', 0.045)
    const target = walletRef.value?.rootEl
    if (target) spawnCoinExplosion({ sourceEl: el, targetEl: target, count: Math.min(24, 8 + Math.round(reward / 25)), variant: props.warChest ? 'warChest' : 'coin' })
  } else {
    playSound('ui-deny', 0.025)
  }
}
</script>

<template lang="pug">
  FModal(v-model="isOpen" :title="t('achievements.title')")
    div.flex.flex-col.gap-2.p-2
      div.flex.items-center.justify-between.gap-2
        p.text-left.text-white.game-text.opacity-80(class="text-xs sm:text-sm") {{ t('legionMeta.achievementsSubtitle') }}
        CoinBadge(ref="walletRef" :variant="warChest ? 'chest' : 'coin'")
      TransitionGroup(name="ach" tag="div" class="flex flex-col gap-2")
        div.ach-row.flex.items-center.gap-3.rounded-xl.border-2.p-2.text-left(
          v-for="a in ordered"
          :key="a.id"
          class="bg-black/30"
          :class="a.claimable ? 'border-yellow-300 ach-claimable' : (a.claimed ? 'border-emerald-400/50' : 'border-white/15')"
        )
          div.shrink-0.flex.items-center.justify-center.rounded-lg.border-2(
            class="w-10 h-10 bg-gradient-to-b from-[#ffcd00] to-[#f7a000] border-[#0f1a30]"
            :class="a.complete ? '' : 'opacity-40 grayscale'"
          )
            svg(viewBox="0 0 24 24" class="w-6 h-6" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true")
              path(d="M7 4 h10 v3 a5 5 0 0 1 -10 0 Z")
              path(d="M7 5 H4 v1 a3 3 0 0 0 3 3")
              path(d="M17 5 h3 v1 a3 3 0 0 1 -3 3")
              path(d="M12 12 v4")
              path(d="M9 20 h6 l-1 -4 h-4 Z")
          div.flex-1.min-w-0
            div.font-black.game-text.text-white(class="text-sm sm:text-base") {{ t('legionMeta.achievements.' + a.id + '.name') }}
            div.text-white.game-text.opacity-70.leading-tight(class="text-[10px] sm:text-xs") {{ t('legionMeta.achievements.' + a.id + '.desc') }}
            div.mt-1.relative.h-2.rounded-full.overflow-hidden.border(class="bg-black/40 border-white/20")
              div.h-full.bg-gradient-to-r.from-yellow-300.to-amber-500.transition-all(
                :style="{ width: Math.min(100, (a.current / a.target) * 100) + '%' }"
              )
            div.text-white.game-text.opacity-60(class="text-[9px] sm:text-[10px] mt-0.5") {{ progressLabel(a) }}
          div.shrink-0.flex.flex-col.items-end.gap-1
            div.text-center.text-emerald-300.font-black.game-text(v-if="a.claimed" class="text-[10px] sm:text-xs") {{ t('achievements.claimed') }}
            button.cursor-pointer.transition-transform.flex.items-center.justify-center.gap-1.rounded-lg.border-2.px-3(
              v-else-if="a.claimable"
              class="py-1.5 min-h-[44px] active:scale-95 hover:scale-[103%] bg-gradient-to-b from-[#ffcd00] to-[#f7a000] border-[#0f1a30]"
              @click="onClaim(a.id, $event)"
            )
              IconWarChest(v-if="warChest" class="w-5 h-5")
              IconCoin(v-else class="w-4 h-4 text-yellow-100")
              span.font-black.game-text.text-white(class="text-xs") +{{ a.reward }}
            div.flex.items-center.gap-1.opacity-70(v-else)
              IconWarChest(v-if="warChest" class="w-5 h-5")
              IconCoin(v-else class="w-4 h-4 text-yellow-300")
              span.font-black.game-text.text-yellow-100(class="text-xs") +{{ a.reward }}
</template>

<style scoped lang="sass">
.ach-row
  transition: border-color 0.15s ease, box-shadow 0.15s ease

.ach-claimable
  box-shadow: 0 0 10px rgba(255, 210, 60, 0.35)

// FLIP move for the claimable-first reordering (hoist on complete, slide back
// down on claim). Declared after `.ach-row` so it owns `transition` while the
// row is travelling.
.ach-move
  transition: transform 0.42s cubic-bezier(0.33, 1.06, 0.58, 1)

@media (prefers-reduced-motion: reduce)
  .ach-move
    transition: none
</style>
