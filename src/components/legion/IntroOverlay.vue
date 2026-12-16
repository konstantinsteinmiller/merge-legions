<script setup lang="ts">
/**
 * Roadmap #intro — the story in front of a first-time player's first shop,
 * ~11 s in four beats (state + rules: `useIntro.ts`):
 *
 *   1  LORE      the Rift tears open, the eight elements rise round it
 *   2  MERGE     two alike slam together into the next form; the line of forms climbs behind
 *   3  LINE      five slots fill: the front holds (shield), the back strikes (sword), a pair lights its trait
 *   4  THREAT    the portal turns red, rival legions and a boss pour out; 5 hearts, a crown of 10 wins
 *
 * Only painted art the game already ships (the portal, the
 * families' forms, the rivals, a boss, the kit's hearts and crown), so nothing
 * new is downloaded in front of the first shop. A tap jumps to the next beat,
 * the painted Skip button is always there (on desktop a Space keycap in front
 * of its label), Space and Esc skip, Enter advances. The clock stops while an
 * ad, a hidden tab or the platform pauses the game.
 *
 * Two cuts (`introMode`): `full` (Options → Watch intro) plays all four beats;
 * `story` (the first run, before round 3) plays LORE then jumps to THREAT —
 * the merge and the line were learned by playing by then (~5.4 s).
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { introPhase, introMode, isIntroShown, beginIntro, finishIntro, noteIntroSkip } from '@/use/useIntro'
import { isAudioPaused } from '@/use/useGamePause'
import useSounds from '@/use/useSound'
import {
  introBackdrop, introPortal, introLogo, introRing, introMergeIn, introMergeOut, introLadder, introLineUnits, introPadFront,
  introPadBack, introShield, introSword, introStoneGlyph, introRivals, introBoss, introHeart, introCrown
} from '@/use/introArt'
import FButton from '@/components/atoms/FButton.vue'

const { t } = useI18n()
/** The loading screen's legion painting behind the story (preloaded at round 2). */
const bgStyle = introBackdrop ? { backgroundImage: `linear-gradient(180deg, rgba(8, 12, 22, 0.55), rgba(8, 12, 22, 0.35) 45%, rgba(8, 12, 22, 0.7)), url(${introBackdrop})` } : undefined
const { playSound } = useSounds()

/** Beat start times (s) and the end of the last beat; the overlay then fades for FADE_S. */
const BEATS = [0, 2.7, 5.4, 8.1] as const
const END_S = 10.8
const FADE_S = 0.5

// ── Art (resolved once in `introArt`, which the loader preloads too) ──
const portal = introPortal
const logo = introLogo
const ring = introRing
const mergeIn = introMergeIn
const mergeOut = introMergeOut
const ladder = introLadder
const lineUnits = introLineUnits
const padFront = introPadFront
const padBack = introPadBack
const shield = introShield
const sword = introSword
const stoneGlyph = introStoneGlyph
const rivals = introRivals
const boss = introBoss
const heart = introHeart
const crown = introCrown

// ── Clock ──
const time = ref(0)
const fading = ref(false)
const playing = computed(() => introPhase.value === 'playing')
const held = computed(() => isAudioPaused.value)
const beat = computed(() => {
  let b = 0
  for (let i = 0; i < BEATS.length; i++) if (time.value >= BEATS[i]!) b = i
  return b
})
const beatKey = computed(() => `b${beat.value}`)

const BEAT_SFX: [string, number][] = [['portal-open', 0.04], ['merge-pop', 0.045], ['deploy-land', 0.04], ['boss-incoming', 0.045]]
watch(beat, (b) => { if (playing.value) { const [n, v] = BEAT_SFX[b]!; playSound(n, v) } })
// The tier pop inside the merge beat (the slam lands at ~0.95 s).
let slamPlayed = false
watch(time, (now) => {
  if (!slamPlayed && now >= BEATS[1] + 0.95 && now < BEATS[2]) { slamPlayed = true; playSound('new-tier-reveal', 0.04) }
})

let raf = 0
let last = 0
let fadeTimer = 0
const tick = (ts: number): void => {
  raf = requestAnimationFrame(tick)
  const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0
  last = ts
  if (!playing.value || held.value || fading.value) return
  time.value += dt
  // The story cut jumps from the end of LORE straight to THREAT.
  if (introMode.value === 'story' && time.value >= BEATS[1] && time.value < BEATS[3]) time.value = BEATS[3]
  if (time.value >= END_S) end()
}
let skipped = false
const end = (): void => {
  if (fading.value) return
  fading.value = true
  const how = skipped ? 'skipped' : 'done'
  fadeTimer = window.setTimeout(() => finishIntro(how), FADE_S * 1000)
}
const advance = (): void => {
  if (introPhase.value === 'await-start') { start(); return }
  if (!playing.value || fading.value) return
  const next = BEATS.find((b, i) => b > time.value + 0.05 && !skipsBeat(i))
  if (next === undefined) end()
  else time.value = next
}
const start = (): void => {
  beginIntro()
}
const skip = (via: 'button' | 'key'): void => {
  if (fading.value) return
  noteIntroSkip(via)
  skipped = true
  if (introPhase.value === 'await-start') beginIntro()
  end()
}
const onKey = (e: KeyboardEvent): void => {
  if (!isIntroShown.value) return
  // Space skips (the keycap on the Skip button says so), Esc too; Enter steps to the next beat.
  if (e.key === 'Escape' || e.key === ' ' || e.code === 'Space') { skip('key'); e.preventDefault(); e.stopPropagation() }
  else if (e.key === 'Enter') { advance(); e.preventDefault(); e.stopPropagation() }
}

watch(playing, (p) => {
  if (!p) return
  time.value = 0
  fading.value = false
  skipped = false
  slamPlayed = false
  playSound(BEAT_SFX[0]![0], BEAT_SFX[0]![1])
}, { immediate: true })

onMounted(() => {
  raf = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.clearTimeout(fadeTimer)
  window.removeEventListener('keydown', onKey, true)
})

const captions = computed(() => [
  { title: t('legionIntro.loreTitle'), line: t('legionIntro.loreLine') },
  { title: t('legionIntro.mergeTitle'), line: t('legionIntro.mergeLine') },
  { title: t('legionIntro.lineTitle'), line: t('legionIntro.lineLine') },
  { title: t('legionIntro.threatTitle'), line: t('legionIntro.threatLine') }
])
/** Beats the current cut skips: the story cut goes LORE → THREAT. */
const skipsBeat = (b: number): boolean => introMode.value === 'story' && (b === 1 || b === 2)
/** Seconds of story the cut plays (the bar fills over exactly that). */
const cutLength = computed(() => (introMode.value === 'story' ? BEATS[1] + (END_S - BEATS[3]) : END_S))
const progress = computed(() => {
  const played = introMode.value === 'story' && time.value >= BEATS[3] ? BEATS[1] + time.value - BEATS[3] : time.value
  return Math.min(1, played / cutLength.value)
})
</script>

<template lang="pug">
  Transition(name="intro-fade")
    div.intro(
      v-if="isIntroShown"
      role="dialog"
      aria-modal="true"
      :aria-label="t('legionIntro.aria')"
      :class="{ 'is-held': held, 'is-fading': fading, 'is-waiting': introPhase === 'await-start' }"
      @pointerdown.self="advance"
    )
      div.intro__bg(aria-hidden="true" :style="bgStyle")
      div.intro__vignette(aria-hidden="true")

      //- ── Waiting for the player (the window had no focus) ──
      div.intro__start(v-if="introPhase === 'await-start'" @pointerdown.self="start")
        img.intro__logo(v-if="logo" :src="logo" alt="" draggable="false")
        FButton.intro__start-btn(tone="gold" size="xl" :attention="true" @click="start") {{ t('legionIntro.start') }}

      //- ── The story ──
      template(v-else)
        div.intro__stage(aria-hidden="true" @pointerdown="advance")
          Transition(name="beat" mode="out-in")
            //- 1 · LORE
            div.beat.beat--lore(v-if="beat === 0" :key="beatKey")
              div.lore__portal
                img.lore__portal-img(v-if="portal" :src="portal" alt="" draggable="false")
                div.lore__portal-glow
              div.lore__ring
                div.lore__unit(
                  v-for="r in ring" :key="r.f"
                  :style="{ '--a': `${(r.i / ring.length) * 360 - 90}deg`, '--d': `${0.25 + r.i * 0.12}s`, '--c': r.color }"
                )
                  img(:src="r.src" alt="" draggable="false")

            //- 2 · MERGE
            div.beat.beat--merge(v-else-if="beat === 1" :key="beatKey")
              div.merge__ladder
                img.merge__rung(
                  v-for="(l, i) in ladder" :key="l.rank" :src="l.src" alt="" draggable="false"
                  :style="{ '--d': `${1.25 + i * 0.16}s`, '--s': `${0.55 + i * 0.15}` }"
                )
              div.merge__core
                img.merge__twin.merge__twin--l(v-if="mergeIn" :src="mergeIn" alt="" draggable="false")
                img.merge__twin.merge__twin--r(v-if="mergeIn" :src="mergeIn" alt="" draggable="false")
                div.merge__flash
                div.merge__shock
                img.merge__result(v-if="mergeOut" :src="mergeOut" alt="" draggable="false")

            //- 3 · LINE
            div.beat.beat--line(v-else-if="beat === 2" :key="beatKey")
              div.line__wrap
               div.line__row
                div.line__slot(
                  v-for="u in lineUnits" :key="u.i"
                  :class="u.front ? 'is-front' : 'is-back'"
                  :style="{ '--d': `${0.15 + u.i * 0.14}s` }"
                )
                  img.line__pad(v-if="u.front ? padFront : padBack" :src="(u.front ? padFront : padBack) || ''" alt="" draggable="false")
                  img.line__unit(v-if="u.src" :src="u.src" alt="" draggable="false")
                div.line__trait(v-if="stoneGlyph")
                  img(:src="stoneGlyph" alt="" draggable="false")
                  span.line__pips
                    i
                    i
               div.line__tags
                div.line__tag.is-back
                  img(v-if="sword" :src="sword" alt="" draggable="false")
                div.line__tag.is-front
                  img(v-if="shield" :src="shield" alt="" draggable="false")

            //- 4 · THREAT
            div.beat.beat--threat(v-else :key="beatKey")
              div.threat__portal
                img(v-if="portal" :src="portal" alt="" draggable="false")
              img.threat__boss(v-if="boss" :src="boss" alt="" draggable="false")
              div.threat__march
                img.threat__rival(
                  v-for="(r, i) in rivals" :key="r" :src="r" alt="" draggable="false"
                  :style="{ '--d': `${0.2 + i * 0.22}s`, '--y': `${[18, -4, 34][i]}%`, '--x': `${[-0.5, -0.36, -0.22][i]}` }"
                )
              div.threat__stakes
                div.threat__hearts
                  img(v-for="n in 5" :key="n" :src="heart || ''" v-show="heart" alt="" draggable="false" :style="{ '--d': `${0.9 + n * 0.08}s` }")
                div.threat__crown(v-if="crown")
                  img(:src="crown" alt="" draggable="false")
                  span.threat__ten 10

        //- Caption (screen readers get every line via the live region)
        div.intro__caption(aria-live="polite")
          Transition(name="cap" mode="out-in")
            div.cap(:key="beatKey")
              div.cap__title {{ captions[beat]?.title }}
              div.cap__line {{ captions[beat]?.line }}

        div.intro__bar(aria-hidden="true")
          div.intro__bar-fill(:style="{ transform: `scaleX(${progress})` }")

        //- The kit's painted button: [Space] Skip — the keycap in front of the
        //- label, only where there is a keyboard (pointer: fine).
        div.intro__skip(@pointerdown.stop @click.stop)
          FButton.intro__skip-btn(tone="gem" size="sm" @click="skip('button')")
            span.intro__key(aria-hidden="true")
              svg(viewBox="0 0 40 20")
                rect.intro__key-cap(x="1" y="1" width="38" height="18" rx="4")
                path.intro__key-bar(d="M9 9 V13 H31 V9")
            span.intro__skip-label {{ t('legionIntro.skip') }}
</template>

<style scoped lang="sass">
@use '@/assets/css/rune-kit' as *

.intro
  position: fixed
  inset: 0
  z-index: 9000
  overflow: hidden
  background: #0b111b
  touch-action: none
  user-select: none
  -webkit-user-select: none
  cursor: pointer
  img
    pointer-events: none
    -webkit-user-drag: none
.intro__bg
  // The loading screen's legion painting (bgStyle, dimmed so the story reads);
  // without it, the scene's own Rune Forge slate (the gradients below).
  position: absolute
  inset: -4%
  background-color: #0b111b
  background-size: cover
  background-position: center 62%
  background-image: radial-gradient(ellipse 70% 45% at 15% 92%, rgba(224, 164, 86, 0.2) 0%, rgba(224, 164, 86, 0) 70%), radial-gradient(ellipse 60% 40% at 88% 8%, rgba(95, 230, 255, 0.14) 0%, rgba(95, 230, 255, 0) 70%), radial-gradient(ellipse at 50% 42%, #22304f 0%, #121a28 55%, #0b111b 100%)
  animation: kenburns 12s linear both
.intro__vignette
  position: absolute
  inset: 0
  background: radial-gradient(ellipse at 50% 45%, rgba(0, 0, 0, 0) 40%, rgba(3, 6, 12, 0.82) 100%), linear-gradient(180deg, rgba(3, 6, 12, 0) 55%, rgba(3, 6, 12, 0.85) 100%)
@keyframes kenburns
  from
    transform: scale(1)
  to
    transform: scale(1.1)

// Everything animated holds still while the game is paused (ad, hidden tab, platform).
.intro.is-held, .intro.is-held *
  animation-play-state: paused !important

// ── Start ──
.intro__start
  position: absolute
  inset: 0
  display: flex
  flex-direction: column
  align-items: center
  justify-content: center
  gap: clamp(18px, 5vmin, 44px)
.intro__logo
  width: clamp(140px, 42vmin, 340px)
  height: auto
  filter: drop-shadow(0 0.8vmin 2.4vmin rgba(0, 0, 0, 0.6))
  animation: logo-in 0.7s cubic-bezier(0.2, 1.4, 0.4, 1) both, float 3.2s ease-in-out 0.7s infinite
.intro__start-btn
  font-size: clamp(18px, 4.6vmin, 30px)
  min-width: clamp(170px, 40vmin, 300px)
  animation: logo-in 0.6s cubic-bezier(0.2, 1.4, 0.4, 1) 0.25s both
@keyframes logo-in
  from
    opacity: 0
    transform: scale(0.6)
@keyframes float
  50%
    transform: translateY(-1.2vmin)

// ── Stage ──
.intro__stage
  position: absolute
  left: 0
  right: 0
  top: calc(env(safe-area-inset-top, 0px) + 6%)
  bottom: 30%
  display: grid
  place-items: center
.beat
  position: relative
  width: min(92vw, 120vh)
  height: 100%
  display: grid
  place-items: center

// 1 · LORE
.lore__portal
  position: absolute
  width: min(36vmin, 46vw)
  aspect-ratio: 1
  animation: portal-open 0.9s cubic-bezier(0.2, 1.3, 0.4, 1) both
.lore__portal-img
  width: 100%
  height: 100%
  animation: spin 5s linear infinite
.lore__portal-glow
  position: absolute
  inset: -30%
  border-radius: 50%
  background: radial-gradient(circle, rgba(95, 230, 255, 0.45) 0%, rgba(95, 230, 255, 0) 65%)
  animation: pulse 1.6s ease-in-out infinite
  mix-blend-mode: screen
.lore__ring
  position: absolute
  inset: 0
  --r: min(32vmin, 40vw)
.lore__unit
  position: absolute
  left: 50%
  top: 50%
  width: min(14vmin, 17vw)
  aspect-ratio: 1
  margin: calc(min(14vmin, 17vw) / -2)
  transform: rotate(var(--a)) translateX(var(--r)) rotate(calc(var(--a) * -1))
  img
    width: 100%
    height: 100%
    object-fit: contain
    filter: drop-shadow(0 0 1.4vmin var(--c)) drop-shadow(0 0.5vmin 0.6vmin rgba(0, 0, 0, 0.6))
    animation: rise 0.55s cubic-bezier(0.2, 1.5, 0.4, 1) var(--d) both
@keyframes portal-open
  from
    opacity: 0
    transform: scale(0.1) rotate(-120deg)
@keyframes spin
  to
    transform: rotate(360deg)
@keyframes pulse
  50%
    opacity: 0.55
    transform: scale(1.08)
@keyframes rise
  from
    opacity: 0
    transform: translateY(40%) scale(0.3)

// 2 · MERGE
.merge__core
  position: absolute
  width: min(60vmin, 80vw)
  height: min(36vmin, 46vw)
  top: 4%
.merge__twin
  position: absolute
  top: 50%
  width: min(20vmin, 26vw)
  margin-top: calc(min(20vmin, 26vw) / -2)
  filter: drop-shadow(0 0.6vmin 0.8vmin rgba(0, 0, 0, 0.6))
.merge__twin--l
  left: 50%
  animation: twin-l 0.95s cubic-bezier(0.55, 0, 0.9, 0.4) both
.merge__twin--r
  right: 50%
  animation: twin-r 0.95s cubic-bezier(0.55, 0, 0.9, 0.4) both
@keyframes twin-l
  0%
    transform: translateX(-170%) scale(0.9)
  30%
    transform: translateX(-160%) scale(1) translateY(-6%)
  92%
    opacity: 1
    transform: translateX(-50%) scale(1)
  100%
    opacity: 0
    transform: translateX(-50%) scale(0.7)
@keyframes twin-r
  0%
    transform: translateX(170%) scale(0.9)
  30%
    transform: translateX(160%) scale(1) translateY(-6%)
  92%
    opacity: 1
    transform: translateX(50%) scale(1)
  100%
    opacity: 0
    transform: translateX(50%) scale(0.7)
.merge__flash
  position: absolute
  left: 50%
  top: 50%
  width: min(44vmin, 56vw)
  aspect-ratio: 1
  margin: calc(min(44vmin, 56vw) / -2)
  border-radius: 50%
  background: radial-gradient(circle, #fff 0%, rgba(255, 214, 120, 0.9) 22%, rgba(255, 140, 40, 0) 68%)
  mix-blend-mode: screen
  animation: flash 0.7s ease-out 0.9s both
.merge__shock
  position: absolute
  left: 50%
  top: 50%
  width: min(30vmin, 40vw)
  aspect-ratio: 1
  margin: calc(min(30vmin, 40vw) / -2)
  border-radius: 50%
  border: 0.8vmin solid rgba(255, 214, 120, 0.9)
  animation: shock 0.6s ease-out 0.92s both
.merge__result
  position: absolute
  left: 50%
  top: 50%
  width: min(27vmin, 34vw)
  margin: calc(min(27vmin, 34vw) / -2)
  filter: drop-shadow(0 0 2vmin rgba(255, 170, 60, 0.85)) drop-shadow(0 0.6vmin 0.8vmin rgba(0, 0, 0, 0.6))
  animation: pop 0.6s cubic-bezier(0.2, 1.6, 0.4, 1) 0.95s both
@keyframes flash
  0%
    opacity: 0
    transform: scale(0.2)
  25%
    opacity: 1
  100%
    opacity: 0
    transform: scale(1.4)
@keyframes shock
  from
    opacity: 1
    transform: scale(0.3)
  to
    opacity: 0
    transform: scale(2.2)
@keyframes pop
  from
    opacity: 0
    transform: scale(0.2)
.merge__ladder
  position: absolute
  bottom: 0
  display: flex
  align-items: flex-end
  justify-content: center
  gap: min(3vmin, 4vw)
.merge__rung
  width: calc(min(16vmin, 19vw) * var(--s))
  filter: brightness(0.7) drop-shadow(0 0.5vmin 0.6vmin rgba(0, 0, 0, 0.6))
  animation: rung 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) var(--d) both
@keyframes rung
  from
    opacity: 0
    transform: translateY(30%) scale(0.6)

// 3 · LINE
.line__wrap
  --slot: min(15vmin, 17vw, 11.5vh)
  --g: min(1.6vmin, 2vw)
  display: flex
  flex-direction: column
  align-items: center
  gap: calc(var(--slot) * 0.22)
.line__row
  position: relative
  display: flex
  align-items: flex-end
  gap: var(--g)
  padding-top: calc(var(--slot) * 0.62)
.line__slot
  position: relative
  width: var(--slot)
  aspect-ratio: 1
  display: grid
  place-items: end center
.line__pad
  position: absolute
  left: 0
  right: 0
  bottom: -8%
  width: 100%
  animation: pad-glow 0.4s ease-out calc(var(--d) + 1.1s) both
.line__unit
  position: relative
  width: 100%
  filter: drop-shadow(0 0.5vmin 0.6vmin rgba(0, 0, 0, 0.6))
  animation: drop-in 0.45s cubic-bezier(0.3, 0, 0.6, 1.6) var(--d) both
.is-front .line__pad
  filter: drop-shadow(0 0 1.2vmin rgba(255, 176, 60, 0.9))
.is-back .line__pad
  filter: drop-shadow(0 0 1.2vmin rgba(95, 230, 255, 0.9))
@keyframes drop-in
  from
    opacity: 0
    transform: translateY(-120%) scale(0.8)
@keyframes pad-glow
  from
    filter: none
.line__tags
  width: calc(var(--slot) * 5 + var(--g) * 4)
  display: grid
  grid-template-columns: 3fr 2fr
  gap: var(--g)
.line__tag
  height: calc(var(--slot) * 0.5)
  border-radius: 999px
  display: grid
  place-items: center
  animation: tag-in 0.4s cubic-bezier(0.2, 1.5, 0.4, 1) 1.3s both
  img
    height: calc(var(--slot) * 0.44)
    width: auto
  &.is-back
    background: linear-gradient(90deg, rgba(95, 230, 255, 0), rgba(95, 230, 255, 0.3), rgba(95, 230, 255, 0))
  &.is-front
    background: linear-gradient(90deg, rgba(255, 176, 60, 0), rgba(255, 176, 60, 0.32), rgba(255, 176, 60, 0))
    animation-delay: 1.45s
@keyframes tag-in
  from
    opacity: 0
    transform: scale(0.5)
// The stone pair's trait lights up right over the two stones (the front pair).
.line__trait
  position: absolute
  top: 0
  right: calc(var(--slot) * 0.5 + var(--g) * 0.5)
  transform: translateX(50%)
  display: flex
  align-items: center
  gap: calc(var(--slot) * 0.06)
  padding: calc(var(--slot) * 0.05) calc(var(--slot) * 0.12) calc(var(--slot) * 0.05) calc(var(--slot) * 0.05)
  border-radius: 999px
  background: rgba(10, 16, 28, 0.8)
  box-shadow: inset 0 0 0 2px rgba(224, 164, 86, 0.85), 0 0 2vmin rgba(255, 176, 60, 0.45)
  animation: trait-in 0.45s cubic-bezier(0.2, 1.5, 0.4, 1) 1.75s both
  img
    width: calc(var(--slot) * 0.42)
@keyframes trait-in
  from
    opacity: 0
    transform: translateX(50%) scale(0.4)
.line__pips
  display: flex
  gap: calc(var(--slot) * 0.05)
  i
    width: calc(var(--slot) * 0.15)
    aspect-ratio: 1
    border-radius: 50%
    background: #ffcf5a
    box-shadow: 0 0 1.2vmin #ffb020

// 4 · THREAT
.threat__portal
  position: absolute
  right: 4%
  top: 8%
  width: min(40vmin, 46vw)
  aspect-ratio: 1
  animation: portal-open 0.7s cubic-bezier(0.2, 1.3, 0.4, 1) both
  img
    width: 100%
    filter: hue-rotate(160deg) saturate(1.6) brightness(0.95) drop-shadow(0 0 3vmin rgba(255, 60, 40, 0.75))
    animation: spin 2.6s linear infinite
.threat__boss
  position: absolute
  right: 8%
  top: 0
  // the boss painting faces right on disk; it looms from the right, so it is
  // mirrored to face the player's legion (as the arena does)
  scale: -1 1
  width: min(36vmin, 42vw)
  filter: brightness(0.55) drop-shadow(0 0 2.4vmin rgba(255, 70, 40, 0.8))
  animation: loom 1.2s ease-out 0.35s both
@keyframes loom
  from
    opacity: 0
    transform: scale(0.5) translateY(20%)
.threat__march
  position: absolute
  inset: 0
  --stage-w: min(92vw, 120vh)
.threat__rival
  position: absolute
  right: 14%
  top: var(--y)
  width: min(17vmin, 21vw, 22vh)
  filter: drop-shadow(0 0 1.4vmin rgba(255, 60, 40, 0.65)) drop-shadow(0 0.5vmin 0.6vmin rgba(0, 0, 0, 0.7))
  animation: march 2.3s cubic-bezier(0.25, 0.3, 0.35, 1) var(--d) both
@keyframes march
  0%
    opacity: 0
    transform: translateX(0) scale(0.35)
  12%
    opacity: 1
  30%
    transform: translateX(calc(var(--stage-w) * var(--x) * 0.35)) translateY(-5%) scale(0.8)
  50%
    transform: translateX(calc(var(--stage-w) * var(--x) * 0.6)) translateY(0) scale(0.9)
  70%
    transform: translateX(calc(var(--stage-w) * var(--x) * 0.82)) translateY(-5%) scale(0.95)
  100%
    opacity: 1
    transform: translateX(calc(var(--stage-w) * var(--x))) translateY(0) scale(1)
.threat__stakes
  position: absolute
  left: 4%
  bottom: 2%
  display: flex
  align-items: center
  gap: min(3vmin, 4vw)
.threat__hearts
  display: flex
  gap: 0.6vmin
  img
    width: min(7vmin, 8.5vw)
    animation: pop 0.4s cubic-bezier(0.2, 1.6, 0.4, 1) var(--d) both
.threat__crown
  position: relative
  width: min(13vmin, 16vw)
  animation: pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) 1.45s both
  img
    width: 100%
.threat__ten
  position: absolute
  left: 0
  right: 0
  bottom: -6%
  text-align: center
  +rk-display-gold(min(5.6vmin, 7vw))

// ── Caption ──
.intro__caption
  position: absolute
  left: 6%
  right: 6%
  bottom: calc(env(safe-area-inset-bottom, 0px) + 9%)
  display: flex
  justify-content: center
  pointer-events: none
.cap
  text-align: center
  max-width: 34em
.cap__title
  +rk-display-gold(clamp(24px, 6.2vmin, 54px))
.cap__line
  margin-top: 0.4em
  +rk-display(clamp(15px, 3.4vmin, 28px))
  color: #e4ecf8

.intro__bar
  position: absolute
  left: 50%
  bottom: calc(env(safe-area-inset-bottom, 0px) + 4.5%)
  width: min(46vmin, 60vw)
  height: max(12px, 1.6vmin)
  transform: translateX(-50%)
  // the kit's painted bar well + amber liquid (ui-todo UI-10)
  font-size: max(12px, 1.6vmin)
  +rk-bar-well
  display: flex
  align-items: center
.intro__bar-fill
  flex: 1 1 auto
  height: 0.4em
  margin: 0 0.1em
  transform-origin: left center
  +rk-bar-fill
  border-radius: 999px

.intro__skip
  position: absolute
  top: calc(env(safe-area-inset-top, 0px) + clamp(10px, 2.4vmin, 20px))
  right: calc(env(safe-area-inset-right, 0px) + clamp(10px, 2.4vmin, 20px))
  z-index: 5
  :deep(.f-button)
    min-width: 0
    padding-inline: 1.2em
.intro__skip-label
  white-space: nowrap
// A keycap with the space bar drawn on it: shown only with a mouse/keyboard.
.intro__key
  display: none
  width: 2.1em
  height: 1.05em
  margin-right: 0.4em
  vertical-align: -0.1em
  svg
    width: 100%
    height: 100%
    display: block
    overflow: visible
  .intro__key-cap
    fill: rgba(10, 16, 28, 0.55)
    stroke: #f3d9a4
    stroke-width: 2
  .intro__key-bar
    fill: none
    stroke: #fff4d6
    stroke-width: 2.4
    stroke-linecap: round
    stroke-linejoin: round
@media (hover: hover) and (pointer: fine)
  .intro__key
    display: inline-block

// ── Transitions ──
.intro-fade-enter-active
  transition: opacity 0.35s ease
.intro-fade-leave-active
  transition: opacity 0.5s ease
.intro-fade-enter-from, .intro-fade-leave-to
  opacity: 0
.intro.is-fading
  opacity: 0
  transition: opacity 0.5s ease
.beat-enter-active
  transition: opacity 0.22s ease, transform 0.3s ease
.beat-leave-active
  transition: opacity 0.18s ease, transform 0.18s ease
.beat-enter-from
  opacity: 0
  transform: scale(1.06)
.beat-leave-to
  opacity: 0
  transform: scale(0.96)
.cap-enter-active
  transition: opacity 0.25s ease, transform 0.3s cubic-bezier(0.2, 1.4, 0.4, 1)
.cap-leave-active
  transition: opacity 0.15s ease
.cap-enter-from
  opacity: 0
  transform: translateY(0.6em)
.cap-leave-to
  opacity: 0

@media (prefers-reduced-motion: reduce)
  .intro__bg, .lore__portal-img, .threat__portal img
    animation: none
</style>
