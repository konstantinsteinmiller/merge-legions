<script setup lang="ts">
/**
 * The Armory guide (`useGuides`): four short sentences, each pointing at the
 * part of the Armory it is about — a card (what the Armory is for), its gem
 * button (how it is paid), its free-route bar (that waiting works too), the
 * war-chest badge (where the treasure comes from). A spotlight hole over the
 * part, the rest dimmed; a tap anywhere or the button moves on.
 *
 * Mounted inside `ArmoryModal`, shown over it (teleported, above the modal).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconWarChest from '@/components/icons/IconWarChest.vue'
import useSounds from '@/use/useSound'

const props = defineProps<{ root: HTMLElement | null }>()
const emit = defineEmits<{ (e: 'done'): void }>()

const { t } = useI18n()
const { playSound } = useSounds()

interface Step { key: 'unlock' | 'pay' | 'free' | 'earn'; sel: string; gem: boolean }
const ALL: Step[] = [
  { key: 'unlock', sel: '.arm-card', gem: false },
  { key: 'pay', sel: '.arm-btn', gem: true },
  { key: 'free', sel: '.arm-card__free', gem: false },
  { key: 'earn', sel: '[data-guide="wallet"]', gem: true }
]
// Only the steps whose part is on screen in this Armory (every card owned →
// no free bar, no buy button).
const steps = ref<Step[]>([])
const index = ref(0)
const step = computed(() => steps.value[index.value] ?? null)
const hole = ref<{ x: number; y: number; w: number; h: number } | null>(null)
const vh = ref(typeof window !== 'undefined' ? window.innerHeight : 800)

const target = (s: Step): HTMLElement | null => props.root?.querySelector<HTMLElement>(s.sel) ?? null

const measure = (): void => {
  vh.value = window.innerHeight
  const s = step.value
  const el = s ? target(s) : null
  if (!el) { hole.value = null; return }
  const r = el.getBoundingClientRect()
  const pad = 6
  hole.value = { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 }
}

const show = async (): Promise<void> => {
  const s = step.value
  const el = s ? target(s) : null
  el?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  await nextTick()
  measure()
}

const next = (): void => {
  playSound('ui-tap', 0.03)
  if (index.value >= steps.value.length - 1) {
    emit('done')
    return
  }
  index.value++
  void show()
}

const holeStyle = computed(() => {
  const h = hole.value
  if (!h) return { display: 'none' }
  return { left: `${h.x}px`, top: `${h.y}px`, width: `${h.w}px`, height: `${h.h}px` }
})
/** The sentence sits under the spotlight, or above it when the part is low. */
const cardStyle = computed<Record<string, string>>(() => {
  const h = hole.value
  if (!h) return { top: '50%', translate: '-50% -50%' }
  const below = h.y + h.h + 12
  if (below + 170 < vh.value) return { top: `${below}px`, translate: '-50% 0' }
  return { top: `${Math.max(8, h.y - 12)}px`, translate: '-50% -100%' }
})

let ro: ResizeObserver | null = null
onMounted(() => {
  steps.value = ALL.filter((s) => target(s))
  if (!steps.value.length) { emit('done'); return }
  void show()
  window.addEventListener('resize', measure)
  props.root?.closest('.overflow-y-auto, [class*="scroll"]')?.addEventListener('scroll', measure, { passive: true })
  if (props.root && 'ResizeObserver' in window) {
    ro = new ResizeObserver(measure)
    ro.observe(props.root)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  props.root?.closest('.overflow-y-auto, [class*="scroll"]')?.removeEventListener('scroll', measure)
  ro?.disconnect()
})
</script>

<template lang="pug">
  Teleport(to="body")
    div.arm-guide(v-if="step" role="dialog" :aria-label="t('legionMeta.armory.guide.aria')" @click="next")
      div.arm-guide__hole(:style="holeStyle")
      div.arm-guide__veil(v-if="!hole")
      Transition(name="arm-guide-card" mode="out-in")
        div.arm-guide__card(:key="step.key" :style="cardStyle" @click.stop)
          p.arm-guide__text.game-text
            IconWarChest.arm-guide__gem(v-if="step.gem")
            span {{ t(`legionMeta.armory.guide.${step.key}`) }}
          div.arm-guide__foot
            span.arm-guide__dots(aria-hidden="true")
              i(v-for="(s, i) in steps" :key="s.key" :class="{ 'is-on': i === index }")
            button.arm-guide__btn.game-text(type="button" @click.stop="next")
              | {{ index >= steps.length - 1 ? t('legionMeta.armory.guide.done') : t('legionMeta.armory.guide.next') }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.arm-guide
  position: fixed
  inset: 0
  z-index: 60
  cursor: pointer

// The spotlight: one box whose huge shadow is the dimmed screen (no extra
// layers, nothing animated but its position).
.arm-guide__hole
  position: absolute
  border-radius: 0.8rem
  box-shadow: 0 0 0 200vmax rgba(5, 8, 16, 0.66), inset 0 0 0 0.14rem var(--rk-gold, #ffd23a), 0 0 0.9rem 0.15rem rgba(255, 200, 80, 0.55)
  transition: left 0.28s cubic-bezier(0.3, 1.2, 0.5, 1), top 0.28s cubic-bezier(0.3, 1.2, 0.5, 1), width 0.28s ease, height 0.28s ease
  pointer-events: none
.arm-guide__veil
  position: absolute
  inset: 0
  background: rgba(5, 8, 16, 0.66)

.arm-guide__card
  position: absolute
  left: 50%
  width: min(22rem, calc(100vw - 1.5rem))
  translate: -50% 0
  padding: 0.75rem 0.9rem 0.65rem
  +rk-panel
  cursor: default
  display: flex
  flex-direction: column
  gap: 0.55rem

.arm-guide__text
  margin: 0
  display: flex
  align-items: center
  gap: 0.55rem
  font-size: clamp(0.85rem, 3.4vw, 1rem)
  line-height: 1.3
  color: #f4ead2

.arm-guide__gem
  flex: none
  width: 2rem
  height: 2rem

.arm-guide__foot
  display: flex
  align-items: center
  justify-content: space-between
  gap: 0.6rem

.arm-guide__dots
  display: flex
  gap: 0.3rem
  i
    width: 0.45rem
    height: 0.45rem
    border-radius: 50%
    background: rgba(224, 164, 86, 0.35)
    &.is-on
      background: var(--rk-gold, #ffd23a)

.arm-guide__btn
  min-height: 44px
  padding: 0.3rem 1.2rem 0.4rem
  cursor: pointer
  +rk-candy(0.7rem)
  border-image: var(--rk-btn-primary) 26% 19% fill / 0.5em 1em stretch
  background: var(--rk-btn-primary-clear, var(--rk-grad-gold))
  +rk-display(0.85rem)
  color: #fff8e0
  text-shadow: rk-outline(0.08em, #6a2e04), 0 0.1em 0 #4a1e02
  +rk-press
  +rk-focus

.arm-guide-card-enter-active, .arm-guide-card-leave-active
  transition: opacity 0.18s ease, scale 0.18s ease
.arm-guide-card-enter-from, .arm-guide-card-leave-to
  opacity: 0
  scale: 0.94

@media (prefers-reduced-motion: reduce)
  .arm-guide__hole
    transition: none
</style>
