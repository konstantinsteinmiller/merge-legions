<script lang="ts">
// Esc closes the TOPMOST open modal — the same close a backdrop click does
// (every FModal closes on its backdrop, closable or not). One window listener
// for all of them; a handler that already took the key (the intro's skip, a
// dropdown) calls preventDefault and is left alone.
const escStack: Array<() => void> = []
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !escStack.length) return
    e.preventDefault()
    escStack[escStack.length - 1]?.()
  })
}
</script>

<script setup lang="ts">
import { watch, onMounted, onUnmounted } from 'vue'
import FTabs, { type TabOption } from '@/components/atoms/FTabs.vue'
import { useI18n } from 'vue-i18n'
import { isMobileLandscape } from '@/use/useUser'
import { runeKitSrc } from '@/use/useRuneKit'
import useSounds from '@/use/useSound'
import { acquireModalOpen } from '@/use/useModalState'

interface Props {
  modelValue: boolean | any
  title?: string
  isClosable?: boolean
  tabs?: TabOption[]
  activeTab?: string | number
  /** Report this modal to the CrazyGames gameplay lifecycle (gameplayStop on
   *  open, gameplayStart on close). Set false for modals that open on their
   *  own during boot — the sim pause below is unconditional either way. */
  firesGameplayLifecycle?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  isClosable: true,
  firesGameplayLifecycle: true,
  tabs: () => []
})

const emit = defineEmits(['update:modelValue', 'update:activeTab'])

// Root is a <Teleport>, so class/style passed by parents can't auto-inherit
// and Vue warns about extraneous attrs. Opt out of auto-inherit and forward
// $attrs explicitly onto the actual modal container below.
defineOptions({ inheritAttrs: false })

// Single audio cue every time the modal flips from closed → open.
// Living in FModal means every consumer (Upgrades, Achievements, Daily,
// Options, etc.) inherits it for free without each one wiring its own
// playSound call.
const { playSound } = useSounds()
const { t } = useI18n()
const closeArt = runeKitSrc('btn-close')

// Signal "a modal is open" so the sim freezes and — unless the consumer opted
// out via `firesGameplayLifecycle` — the CrazyGames gameplay-lifecycle driver
// fires `gameplayStop()` on open and `gameplayStart()` on close. Centralised
// here so every FModal consumer participates without wiring it per-modal.
// Refcounted release; held once per open and dropped on close or unmount.
let releaseModalOpen: (() => void) | null = null
const onEscape = (): void => { close() }
const markOpen = (): void => {
  if (!releaseModalOpen) {
    releaseModalOpen = acquireModalOpen({ firesGameplayLifecycle: props.firesGameplayLifecycle })
    escStack.push(onEscape)
  }
}
const markClosed = (): void => {
  if (releaseModalOpen) {
    const i = escStack.lastIndexOf(onEscape)
    if (i >= 0) escStack.splice(i, 1)
  }
  releaseModalOpen?.(); releaseModalOpen = null
}

watch(() => props.modelValue, (open, prev) => {
  if (open && !prev) playSound('modal-open', 0.04)
  if (open) markOpen()
  else markClosed()
})

// Catch a modal that mounts already-open, and always release on teardown so a
// modal destroyed while open can't strand the gameplay-stopped state.
onMounted(() => { if (props.modelValue) markOpen() })
onUnmounted(() => markClosed())

const close = () => {
  emit('update:modelValue', false)
}

const handleTabChange = (val: string | number) => {
  emit('update:activeTab', val)
}
</script>

<template lang="pug">
  //- Teleport to body so the modal's `position: fixed` isn't trapped by
  //- any ancestor `transform` (e.g. the scaled bottom-row button stacks),
  //- which would otherwise promote the stack to a containing block and
  //- pin the modal inside it.
  Teleport(to="body")
    Transition(
      name="pop"
      appear
      enter-active-class="transition-all duration-[400ms] ease-[cubic-bezier(0.18,0.89,0.32,1.28)]"
      leave-active-class="transition-all duration-[200ms] ease-[cubic-bezier(0.6,-0.28,0.735,0.045)]"
      enter-from-class="opacity-0 scale-50 translate-y-12"
      leave-to-class="opacity-0 scale-50 translate-y-12"
    )
      div(
        v-if="modelValue"
        v-bind="$attrs"
        class="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
        :class="{ 'fmodal-landscape': isMobileLandscape }"
        :style="{\
          paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))',\
          paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',\
          paddingLeft: 'calc(1rem + env(safe-area-inset-left, 0px))',\
          paddingRight: 'calc(1rem + env(safe-area-inset-right, 0px))'\
        }"
      )
        //- Backdrop
        div(class="fm-scrim absolute inset-0" @click="close")

        //- Modal Container — a flex column capped at the available viewport
        //- height so the inner content scrolls instead of pushing the
        //- header off-screen or clipping the bottom edge.
        div(class="model-container relative w-full max-w-2xl flex flex-col max-h-full")

          //- Header (Title or Tabs). Lives IN the layout flow (not absolute),
          //- so the ribbon / tab bar can never sit above the modal-overlay
          //- top edge — its top is always inside the viewport. The negative
          //- bottom margin lets the ribbon visually overlap the frame top
          //- without consuming layout space below it.
          div(
            v-if="(tabs && tabs.length > 1) || title"
            class="modal-header flex justify-center shrink-0 relative z-20"
            :class="{ 'scale-80 origin-bottom': isMobileLandscape }"
            @click="close"
          )
            //- One tab is no choice: the window shows its title plaque instead.
            FTabs(
              v-if="tabs && tabs.length > 1"
              :model-value="activeTab"
              @update:model-value="handleTabChange"
              @click.stop
              :options="tabs"
              class="mx-auto w-max !px-0"
            )
            div(
              v-else-if="title"
              class="ribbon-header fm-plaque"
              @click.stop
            )
              span(class="fm-plaque__text") {{ title }}

          //- The Main Frame — fills the remaining vertical space inside the
          //- container. `min-h-0` lets the inner overflow-y-auto actually
          //- scroll instead of expanding the frame to fit its content.
          div(class="relative flex-1 min-h-0 flex flex-col")
            div(class="modal-frame fm-window relative flex-1 min-h-0 flex flex-col")

              //- Close — the painted round slate gem with its bronze cross
              //- (or the drawn one), overhanging the frame's top-right corner.
              button(
                v-if="isClosable"
                type="button"
                class="fm-close"
                :aria-label="t('close')"
                @click="close"
              )
                img(v-if="closeArt" :src="closeArt" alt="" draggable="false")
                svg(v-else xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true")
                  path(stroke-linecap="round" stroke-linejoin="round" stroke-width="4" d="M6 18L18 6M6 6l12 12")

              //- Scrollable content. The top padding clears the ribbon's
              //- overlap (the bottom of the ribbon sits ~0.75-1rem inside
              //- the frame); right padding keeps content clear of the X
              //- close button.
              div(class="modal-content-slot fm-scroll flex-1 min-h-0 text-white text-center pt-6 sm:pt-7 pb-2 px-2 sm:px-4 md:pt-8 md:px-5")
                slot

              //- Footer — sits at the bottom, doesn't scroll with content.
              //- Empty footer collapses out of layout.
              div(class="modal-footer-slot shrink-0 flex justify-center gap-4 pb-2")
                slot(name="footer")
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.pop-enter-active
  animation: bounce-in 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)

.pop-leave-active
  animation: bounce-in 0.2s cubic-bezier(0.34, 1.56, 0.64, 1) reverse

@keyframes bounce-in
  0%
    transform: scale(0.5)
    opacity: 0
  100%
    transform: scale(1)
    opacity: 1

// No backdrop-filter over the live arena (re-sampled every frame): a scrim.
.fm-scrim
  background: var(--rk-scrim)

// ─── The window ────────────────────────────────────────────────────────────
.fm-window
  +rk-window

.fm-scroll
  +rk-scroll

// ─── Title plaque: the painted wide plaque with gem end caps ──────────────
.fm-plaque
  position: relative
  max-width: min(92vw, 30rem)
  min-width: min(70vw, 15rem)
  height: clamp(2.7rem, 7.5vmin, 3.6rem)
  padding: 0 clamp(1.6rem, 5vmin, 2.4rem)
  display: flex
  align-items: center
  justify-content: center
  +rk-art(title-plaque, 26% 13%, 0.8em 1.7em)
  border-radius: var(--rk-r-md)
  background: var(--rk-title-plaque-clear, var(--rk-grad-panel))
  box-shadow: var(--rk-title-plaque-clear, var(--rk-rim), var(--rk-depth-2))
  font-size: clamp(0.9rem, 2.6vmin, 1.15rem)
  // the painted face is the plaque's inside: pull the text across the rim
  > .fm-plaque__text
    margin: 0 -1.2em
    +rk-display-gold(clamp(1.15rem, 3.6vmin, 1.7rem))
    white-space: nowrap
    overflow: hidden
    text-overflow: ellipsis
    text-transform: uppercase
    letter-spacing: 0.05em

// ─── Header: the plaque straddles the frame's top edge ────────────────────
// Its lower half lies over the frame's rim (the frame is pulled up under it),
// so the title reads as hung ON the window, not floating above it. The painted
// rim starts ~0.37 frame widths inside the window's box (measured: 13 px of a
// 36 px frame, 7 px of a 20 px one), so the plaque's centre goes there, onto
// the edge the eye sees.
.modal-header
  margin-bottom: calc(clamp(2.7rem, 7.5vmin, 3.6rem) * -0.5 - var(--rk-frame-w) * 0.37)

// ─── Close: the round gem, centred on the frame's top-right corner ────────
// Positioned from the padding box (inside the rim): the centre goes a third of
// the rim in from the outer corner, so the gem covers the painted corner.
.fm-close
  --close-s: clamp(2.6rem, 7vmin, 3.3rem)
  position: absolute
  z-index: 30
  top: calc(var(--rk-frame-w) * -0.66 - var(--close-s) / 2)
  right: calc(var(--rk-frame-w) * -0.66 - var(--close-s) / 2)
  width: var(--close-s)
  height: var(--close-s)
  padding: 0
  border: 0
  background: none
  cursor: pointer
  color: var(--rk-bronze-hi)
  +rk-press(1.08, 0.9)
  +rk-focus
  > img
    width: 100%
    height: 100%
    display: block
    filter: drop-shadow(0 0.16em 0 rgba(3, 6, 12, 0.55))
  > svg
    width: 100%
    height: 100%
    padding: 24%
    border-radius: 50%
    background: radial-gradient(circle at 50% 38%, #3e5170, #1a2436 72%)
    box-shadow: inset 0 0 0 0.16em var(--rk-bronze), inset 0 0 0 0.26em var(--rk-bronze-deep), 0 0 0 0.1em var(--rk-ink), var(--rk-depth-1)

// Hide the empty footer wrapper entirely so it doesn't reserve a row.
.modal-footer-slot:empty
  display: none

// Footer buttons never leave the frame: the row wraps, and on a narrow window
// (a phone in portrait) they take the small size — two German captions such as
// "Intro ansehen" + "Speichern & Schließen" ran past both edges at 390 px.
.modal-footer-slot
  flex-wrap: wrap
  padding-left: 0.5rem
  padding-right: 0.5rem
  :deep(> div)
    flex-wrap: wrap
    max-width: 100%
  :deep(.f-button)
    max-width: 100%
@media (max-width: 520px)
  .modal-footer-slot :deep(.f-button)
    font-size: var(--rk-t-sm)
    min-width: 0
    padding: 0.45em 0.95em 0.6em

// ─── Landscape mobile: tighter chrome ────────────────────────────────────────
//
// Driven by the JS `isMobileLandscape` flag (mobileCheck + landscape) applied
// as `.fmodal-landscape` on the overlay — NOT a `max-height` media query, which
// disagreed with the flag on tall landscape phones and left the modal centred
// with a big empty gap above the header (issue in the report screenshots).
//
// `align-items: stretch` + `max-height: 100%` make the modal claim the full
// short-axis height so the header/tabs are never pushed off-screen and the top
// dead-space collapses. The flex-column inside still scrolls on overflow.
.fmodal-landscape
  padding: 0.3rem !important
  align-items: stretch

  .model-container
    max-width: 46rem
    max-height: 100%

  .fm-plaque
    height: 2.5rem

  // scale-80 from the bottom: the plaque shows 2 rem tall, half of it on the rim
  .modal-header
    margin-bottom: calc(-1rem - var(--rk-frame-w) * 0.37)

  // Pull the content slot's padding back so the smaller header (scale-80)
  // doesn't leave a gaping margin under the ribbon, and so more rows fit.
  .modal-content-slot
    padding-top: 0.4rem
    padding-bottom: 0.2rem
    padding-left: 0.6rem
    padding-right: 0.6rem

  .modal-footer-slot
    padding-bottom: 0.2rem
    gap: 0.25rem
</style>
