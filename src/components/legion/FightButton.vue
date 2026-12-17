<script setup lang="ts">
/**
 * FIGHT — the big thumb-zone button that starts every battle (GDD pillar 5:
 * nothing looks like a timer; the player's tap starts the fight).
 *
 *   shop, line empty   disabled LOOK (never hidden): greyed, flat; a press
 *                      shakes it and denies (the lesson layer points at the line)
 *   shop, ready        a chunky green 3D button; on a boss round it turns
 *                      crimson and carries a skull
 *   battle / recap     a quiet state pill: two small blades clashing slowly —
 *                      no numbers, no countdown
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import useLegionRun from '@/use/useLegionRun'
import useSounds from '@/use/useSound'
import { haptic } from '@/use/useHaptics'
import { denyShake, showTip } from '@/use/useLegionFx'
import { BECKON_ATTR, findAnchor } from '@/use/lessons/anchors'
import { FAMILIES } from '@/game/legion/families'
import { isBossRound } from '@/game/legion/constants'
import { artSrc } from '@/use/useArtOverrides'
import { runeKitSrc } from '@/use/useRuneKit'
import { isGamePaused } from '@/use/useGamePause'
import { isAnyModalOpen } from '@/use/useModalState'

const { t } = useI18n()
const legion = useLegionRun()
const { playSound } = useSounds()

const btnEl = ref<HTMLElement | null>(null)
const pressing = ref(false)

const phase = computed(() => legion.phase.value)
// `canFight` drops while `fight()` awaits its opponent — keep the pressed look.
const ready = computed(() => legion.canFight.value || pressing.value)
const boss = computed(() => isBossRound(legion.round.value))
const quiet = computed(() => phase.value !== 'shop')
/** Painted icons once they land (`legion-result-emblems` / `legion-hud-icons`):
 *  the crossed swords, the boss skull, and one sword for the quiet blades. */
const swordsArt = computed(() => artSrc('icon-crossed-swords'))
const skullArt = computed(() => artSrc('icon-skull'))
const swordArt = computed(() => artSrc('icon-sword'))
/** Rune Forge kit: the amber gem slab (ready) and the slate slab (line empty). */
const kit = !!runeKitSrc('btn-primary') && !!runeKitSrc('btn-primary-off')

/** The label's length in average glyphs, for the CSS fit (`--fit-len`): CJK
 *  and Hangul glyphs are full-width, about 1.45 Latin capitals each. */
const fitLen = computed(() => [...t('legion.fight')]
  .reduce((n, c) => n + (/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1.45 : 1), 0))

/** The moment the line gets its first unit, FIGHT switches on — make it SEEN
 *  (Phase D juice): a bounce, a flare and a soft chime, once per shop phase. */
const waking = ref(false)
let wakeTimer = 0
watch(() => legion.canFight.value && phase.value === 'shop', (on, was) => {
  if (!on || was) return
  waking.value = true
  playSound('ult-ready', 0.025, 1.25)
  window.clearTimeout(wakeTimer)
  wakeTimer = window.setTimeout(() => { waking.value = false }, 700)
})

// ── The bench nudge (#playtest-flaws) ───────────────────────────────────────
// Units on the bench sit a fight out, and nothing said so: first-timers paid
// for units that never fought, and an empty-line FIGHT only shook. Now the
// first unit on the bench and the first empty pad breathe together and a short
// tip says what to do. With units already in the line it asks ONCE per round,
// in the first rounds only; the second press fights.
const NUDGE_UNTIL_ROUND = 3
const NUDGE_MS = 3200
let nudgedRound = -1
const nudgeBenchToLine = (title: string, body: string): boolean => {
  const run = legion.run.value
  const bi = run.bench.findIndex((u) => !!u)
  const li = run.line.findIndex((u) => !u)
  const unit = bi >= 0 ? run.bench[bi] : null
  if (!unit || li < 0) return false
  const benchEl = findAnchor(`bench-${bi}`)
  const lineEl = findAnchor(`line-${li}`)
  if (!benchEl || !lineEl) return false
  const marked: Element[] = []
  for (const [el, mode] of [[benchEl, 'twin'], [lineEl, 'slot']] as const) {
    if (el.hasAttribute(BECKON_ATTR)) continue // a lesson owns it already
    el.setAttribute(BECKON_ATTR, mode)
    marked.push(el)
  }
  window.setTimeout(() => { for (const el of marked) el.removeAttribute(BECKON_ATTR) }, NUDGE_MS)
  showTip(benchEl, title, body, FAMILIES[unit.family]?.color)
  return true
}

const onPress = async (): Promise<void> => {
  if (quiet.value || pressing.value) return
  if (!ready.value) {
    denyShake(btnEl.value)
    playSound('ui-deny', 0.025)
    haptic('blocked')
    nudgeBenchToLine(t('legion.nudge.emptyTitle'), t('legion.nudge.emptyBody'))
    return
  }
  const round = legion.round.value
  if (round <= NUDGE_UNTIL_ROUND && nudgedRound !== round && phase.value === 'shop') {
    if (nudgeBenchToLine(t('legion.nudge.benchTitle'), t('legion.nudge.benchBody'))) {
      nudgedRound = round
      playSound('ui-tap', 0.03)
      haptic('tick')
      return
    }
  }
  pressing.value = true
  haptic('heavy')
  // The press itself: a thunk and a drawn blade. The arena then plays the
  // portal, the VS (or the boss's roar) and the FIGHT horn.
  playSound('fight-press', 0.045, boss.value ? 0.84 : 1)
  try {
    const ok = await legion.fight()
    if (!ok) {
      denyShake(btnEl.value)
      haptic('blocked')
    }
  } finally {
    pressing.value = false
  }
}

// ── Eager: the very first FIGHT (owner, 2026-12-16; event analysis 0.3.4 B) ──
// The show-off prologue is where first-timers leave without ever pressing FIGHT. There the
// button itself does the asking — no frame, box or glow round it: it bounces hard from the
// moment the player has control, and every few seconds without a press it bounces harder,
// wiggles and grows, up to EAGER_MAX_LEVEL. Time only runs while the game does (no pause,
// no modal, tab visible). A tap anywhere else on the scene kicks it once. (Round 1's shop
// keeps the lesson's bounce: there the hopping, growing slab would cover the shop cards.)
const EAGER_ESCALATE_MS = [5000, 10000, 16000] as const
const EAGER_MAX_LEVEL = EAGER_ESCALATE_MS.length
const eagerMs = ref(0)
const kick = ref(false)
// #16: the prologue opens on its free card, and the merge starts the fight by itself — FIGHT
// waits hidden. Never a dead-lock: after PROLOGUE_HOLD_MS of running game time without the
// merge it appears (and goes eager) as before; a tap then fights with the one T1 Mote.
const PROLOGUE_HOLD_MS = 12000
const heldMs = ref(0)
const held = computed(() => legion.prologueCard.value && heldMs.value < PROLOGUE_HOLD_MS)
const eager = computed(() => legion.battleFirst.value && !held.value && ready.value && !quiet.value && !pressing.value)
const eagerLevel = computed(() => EAGER_ESCALATE_MS.filter((ms) => eagerMs.value >= ms).length)
watch(eager, (on) => { if (!on) eagerMs.value = 0 })
let lastTick = 0
let eagerTimer = 0
const tickEager = (): void => {
  const now = performance.now()
  const dt = Math.min(500, now - lastTick)
  lastTick = now
  if (isGamePaused.value || isAnyModalOpen.value || document.hidden) return
  if (held.value) { heldMs.value += dt; return }
  if (!eager.value) return
  if (eagerLevel.value < EAGER_MAX_LEVEL) eagerMs.value += dt
}
let kickTimer = 0
const onNudge = (): void => {
  if (!eager.value) return
  kick.value = false
  window.clearTimeout(kickTimer)
  // re-arm on the next frame (the class must drop for the pop to replay), and only then
  // start the clock that drops it again — a late frame can never leave it stuck on
  requestAnimationFrame(() => {
    kick.value = true
    kickTimer = window.setTimeout(() => { kick.value = false }, 520)
  })
}

/** The scene raises FIGHT_REQUEST to press FIGHT from elsewhere (kept for tools), and
 *  FIGHT_NUDGE when a first-timer taps the scene instead of the button. */
const onRequest = (): void => { void onPress() }
onMounted(() => {
  window.addEventListener(FIGHT_REQUEST, onRequest)
  window.addEventListener(FIGHT_NUDGE, onNudge)
  lastTick = performance.now()
  eagerTimer = window.setInterval(tickEager, 200)
})
onBeforeUnmount(() => {
  window.removeEventListener(FIGHT_REQUEST, onRequest)
  window.removeEventListener(FIGHT_NUDGE, onNudge)
  window.clearInterval(eagerTimer)
  window.clearTimeout(kickTimer)
})
</script>

<script lang="ts">
/** A window event the scene raises to press FIGHT from somewhere else. */
export const FIGHT_REQUEST = 'legion:fight-request'
export const requestFight = (): void => { window.dispatchEvent(new Event(FIGHT_REQUEST)) }
/** A first-timer tapped the scene instead of FIGHT: the eager button jumps once. */
export const FIGHT_NUDGE = 'legion:fight-nudge'
export const nudgeFight = (): void => { window.dispatchEvent(new Event(FIGHT_NUDGE)) }
</script>

<template lang="pug">
  button.fight-btn(
    ref="btnEl"
    type="button"
    data-lesson="fight-btn"
    :aria-label="quiet ? t('legion.aria.fighting') : t('legion.fight')"
    :aria-disabled="!ready || quiet"
    :style="{ '--fit-len': fitLen }"
    :class="[{ 'is-held': held, 'has-kit': kit, 'is-ready': ready && !quiet, 'is-off': !ready && !quiet, 'is-boss': boss && !quiet, 'is-quiet': quiet, 'is-pressing': pressing, 'is-waking': waking, 'is-eager': eager, 'is-kick': kick }, eager ? 'eager-' + eagerLevel : '']"
    @click="onPress"
  )
    //- Ready / disabled: the 3D button (the body holds base + face for the eager hop).
    span.fight-btn__body(v-if="!quiet")
      span.fight-btn__base
      span.fight-btn__face
        span.fight-btn__shine
        img.fight-btn__icon.fight-btn__art(v-if="!boss && swordsArt" :src="swordsArt" alt="" draggable="false")
        img.fight-btn__icon.fight-btn__art(v-else-if="boss && skullArt" :src="skullArt" alt="" draggable="false")
        svg.fight-btn__icon(v-else-if="!boss" viewBox="0 0 32 32" aria-hidden="true")
          g(stroke="#0f1a30" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round")
            path(d="M5 5 L18 18 L20.5 15.5 L8 3 L4 3 Z" fill="#f4f7ff")
            path(d="M27 5 L14 18 L11.5 15.5 L24 3 L28 3 Z" fill="#f4f7ff")
            path(d="M16 22 L22 16 M10 16 L16 22" fill="none")
            path(d="M18.5 22.5 L22.5 26.5 L25.5 23.5 L21.5 19.5 Z" fill="#ffcf2e")
            path(d="M13.5 22.5 L9.5 26.5 L6.5 23.5 L10.5 19.5 Z" fill="#ffcf2e")
        svg.fight-btn__icon(v-else viewBox="0 0 32 32" aria-hidden="true")
          path(d="M16 3 C8 3 4 8.5 4 14 C4 18 6 20.5 8.5 21.5 L8.5 26 L23.5 26 L23.5 21.5 C26 20.5 28 18 28 14 C28 8.5 24 3 16 3 Z" fill="#f4f7ff" stroke="#1a0610" stroke-width="2.4" stroke-linejoin="round")
          ellipse(cx="11" cy="14.5" rx="3.6" ry="4" fill="#1a0610")
          ellipse(cx="21" cy="14.5" rx="3.6" ry="4" fill="#1a0610")
          circle(cx="11.4" cy="15" r="1.4" fill="#ff3a4a")
          circle(cx="20.6" cy="15" r="1.4" fill="#ff3a4a")
          path(d="M13 26 V22.5 M16 26 V22.5 M19 26 V22.5" stroke="#1a0610" stroke-width="2")
        span.fight-btn__label.game-text {{ t('legion.fight') }}
    //- Battle: a quiet indicator.
    span.fight-btn__quiet(v-else aria-hidden="true")
      template(v-if="swordArt")
        img.quiet-blade.quiet-blade--l.quiet-blade--art(:src="swordArt" alt="" draggable="false")
        img.quiet-blade.quiet-blade--r.quiet-blade--art.quiet-blade--mirror(:src="swordArt" alt="" draggable="false")
      svg.quiet-blade.quiet-blade--l(v-if="!swordArt" viewBox="0 0 24 24")
        path(d="M3 3 L15 15 L17 13 L6 2 L3 2 Z" fill="#cfd8ff" stroke="#0b1022" stroke-width="1.6" stroke-linejoin="round")
        path(d="M14 17 L17 20 L20 17 L17 14 Z" fill="#ffcf2e" stroke="#0b1022" stroke-width="1.4")
      svg.quiet-blade.quiet-blade--r(v-if="!swordArt" viewBox="0 0 24 24")
        path(d="M21 3 L9 15 L7 13 L18 2 L21 2 Z" fill="#cfd8ff" stroke="#0b1022" stroke-width="1.6" stroke-linejoin="round")
        path(d="M10 17 L7 20 L4 17 L7 14 Z" fill="#ffcf2e" stroke="#0b1022" stroke-width="1.4")
      span.quiet-spark
</template>

<style scoped lang="sass">
// the module form: the global `nth()` is deprecated (Dart Sass 3 drops it)
@use 'sass:list'
// #16: hidden while the prologue's free card waits for its merge
.fight-btn.is-held
  visibility: hidden
  pointer-events: none
.fight-btn
  position: relative
  display: block
  width: 100%
  height: 100%
  padding: 0
  border: 0
  background: none
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  touch-action: manipulation

.fight-btn__base
  position: absolute
  inset: 5px 0 -1px 0
  border-radius: 18px
  background: #145a24
.fight-btn__face
  position: absolute
  inset: 0 0 5px 0
  display: flex
  align-items: center
  justify-content: center
  gap: 0.5rem
  border-radius: 18px
  border: 2.5px solid #0f1a30
  // The label is sized off what is left of this box beside the icon (cq units:
  // the CONTENT box, so the kit's slab points are already taken out).
  container-type: size
  overflow: hidden
  background: linear-gradient(180deg, #7cf08c 0%, #3cc55a 45%, #22a043 100%)
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.45), inset 0 -4px 0 rgba(0, 0, 0, 0.18)
  transition: transform 0.08s ease, filter 0.2s ease
// Swept by a TRANSFORM (composited, see TraitChips' shimmer): ∓84 % of 2.5 W
// is the old background-position ±140 % of a 250 % image.
.fight-btn__shine
  position: absolute
  inset: 0 auto 0 0
  width: 250%
  background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.45) 45%, transparent 58%)
  animation: fight-shine 2.8s ease-in-out infinite
@keyframes fight-shine
  0%, 60%
    transform: translateX(-84%)
  100%
    transform: translateX(84%)
.fight-btn__icon
  position: relative
  height: var(--icon-h, 62cqh)
  aspect-ratio: 1 / 1
  filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.3))
.fight-btn__art, .quiet-blade--art
  object-fit: contain
  -webkit-user-drag: none
// The painted sword points top-left: the right blade is its mirror (`scale`,
// so the blade's transform animation still composes on top).
.quiet-blade--mirror
  scale: -1 1
.fight-btn__label
  position: relative
  color: #fff
  font-weight: 900
  letter-spacing: 0.06em
  text-transform: uppercase
  // Fit to the WIDTH left beside the icon (62cqh square + the gap), divided by
  // the word's length (a capital + letter-spacing ≈ 0.72 em in the game face),
  // capped by the height-led size it always had. KÄMPFEN, СРАЖЕНИЕ and
  // COMBATTRE overflowed on narrow buttons with the height rule alone.
  --fit-w: calc(100cqi - var(--icon-h, 62cqh) - 0.5rem - 8px)
  font-size: clamp(11px, min(clamp(18px, 4.2vh, 30px), 58cqh, calc(var(--fit-w) / (var(--fit-len, 5) * 0.72))), 30px)
  line-height: 1
  white-space: nowrap

// Ready: the slab HOPS every few seconds — a squash, a jump, a landing squash
// (owner, 2026-12-13: an attention bounce instead of the glowing frames, the
// pulsing gold glow and the flare, which also cost frames). Individual `scale`
// / `translate` only: composited, and they compose with the press `transform`.
// The button's own root stays free for a lesson's `data-lesson-beckon`, and
// while one is on it the face does not hop twice.
.is-ready .fight-btn__face
  animation: fight-hop 3.2s ease-in-out 0.8s infinite
.fight-btn[data-lesson-beckon] .fight-btn__face
  animation: none
@keyframes fight-hop
  0%, 62%, 100%
    scale: 1
    translate: 0 0
  68%
    scale: 1.07 0.9
    translate: 0 3%
    animation-timing-function: cubic-bezier(0.2, 0.7, 0.4, 1)
  76%
    scale: 0.95 1.07
    translate: 0 -18%
    animation-timing-function: cubic-bezier(0.5, 0, 0.8, 0.4)
  84%
    scale: 1.05 0.94
    translate: 0 0
  90%
    scale: 1
    translate: 0 -5%
  96%
    translate: 0 0
.is-ready:active .fight-btn__face, .is-pressing .fight-btn__face
  transform: translateY(4px)

// ── Eager (the first run's first FIGHTs): see `eager` in the script ──
// The body holds base + face together. Base and face share one hop per level
// (translate / rotate / squash), so the slab and its 3D foot move as one, and the
// level's GROWTH is multiplied into that hop's own `scale` keyframes — not put on the
// body: Chrome fixes an animating layer's raster scale when its animation starts, so a
// grow on the parent arriving later stretched a 1× raster to 1.24× (blur-probe BLURRY).
// In the keyframes it is part of the animation's max scale and rasterized for. Growth is
// anchored at the bottom: the button grows UP.
.fight-btn__body
  position: absolute
  inset: 0
  transform-origin: 50% 100%
.is-eager .fight-btn__face
  animation: none
$eager: (0: (0.9s, -24%, 0deg, 1), 1: (0.8s, -30%, 3deg, 1.08), 2: (0.7s, -36%, 6deg, 1.16), 3: (0.62s, -40%, 8deg, 1.24))
@each $lv, $p in $eager
  $dur: list.nth($p, 1)
  $jump: list.nth($p, 2)
  $rot: list.nth($p, 3)
  $grow: list.nth($p, 4)
  .fight-btn.eager-#{$lv} .fight-btn__base, .fight-btn.eager-#{$lv} .fight-btn__face
    transform-origin: 50% 100%
    animation: fight-eager-#{$lv} $dur infinite
  @keyframes fight-eager-#{$lv}
    0%, 100%
      translate: 0 0
      rotate: 0deg
      scale: #{1.14 * $grow} #{0.86 * $grow}
      animation-timing-function: cubic-bezier(0.2, 0.8, 0.4, 1)
    16%
      translate: 0 -4%
      scale: #{0.92 * $grow} #{1.1 * $grow}
      animation-timing-function: cubic-bezier(0.2, 0.7, 0.5, 1)
    44%
      translate: 0 $jump
      rotate: -$rot
      scale: #{1.03 * $grow} #{1.02 * $grow}
      animation-timing-function: cubic-bezier(0.5, 0, 0.7, 0.5)
    58%
      translate: 0 calc(#{$jump} * 0.85)
      rotate: $rot
      scale: $grow
      animation-timing-function: cubic-bezier(0.6, 0, 0.9, 0.5)
    80%
      translate: 0 0
      rotate: 0deg
      scale: #{1.18 * $grow} #{0.82 * $grow}
// A tap elsewhere on the scene: one sharp extra pop (transform composes with `scale`).
.is-kick .fight-btn__body
  animation: fight-kick 0.5s cubic-bezier(0.3, 1.6, 0.5, 1)
@keyframes fight-kick
  0%
    transform: scale(1)
  35%
    transform: scale(1.22) rotate(-5deg)
  65%
    transform: scale(0.96) rotate(3deg)
  100%
    transform: scale(1)
@media (prefers-reduced-motion: reduce)
  .fight-btn[class*="eager-"] .fight-btn__base, .fight-btn[class*="eager-"] .fight-btn__face
    animation-duration: 1.6s

.is-boss .fight-btn__base
  background: #5a0a1c
.is-boss .fight-btn__face
  background: linear-gradient(180deg, #ff7a8a 0%, #e0304a 45%, #9a1030 100%)

// Disabled LOOK — still a button, still answers (with a shake).
.is-off
  cursor: default
.is-off .fight-btn__base
  background: #1a2238
.is-off .fight-btn__face
  background: linear-gradient(180deg, #56607a 0%, #3a4460 100%)
  filter: saturate(0.2)
.is-off .fight-btn__shine
  display: none
.is-off .fight-btn__label, .is-off .fight-btn__icon
  opacity: 0.55

// ── Battle: the quiet pill ──
.is-quiet
  cursor: default
.fight-btn__quiet
  position: absolute
  left: 50%
  top: 50%
  translate: -50% -50%
  // the painted battle pill (two sword sockets in a bronze rim; iron with red
  // gems on a boss round), or the kit's chip plate, or the drawn slate pill
  height: min(80%, 50px)
  aspect-ratio: 3.5 / 1
  // one stretched image (a 9-slice split it with a seam down the middle)
  background-image: var(--rk-fight-pill, linear-gradient(180deg, #2f4262, #1a2436))
  background-size: 100% 100%
  background-repeat: no-repeat
  box-shadow: var(--rk-fight-pill-clear, inset 0 0 0 2px var(--rk-bronze), 0 0 0 1.5px var(--rk-ink), 0 3px 0 rgba(3, 6, 12, 0.55))
  border-radius: 999px
  gap: 0
  display: flex
  align-items: center
  justify-content: center
.is-boss .fight-btn__quiet
  background-image: var(--rk-fight-pill-boss, var(--rk-fight-pill, linear-gradient(180deg, #3a2030, #1a1020)))
// the blades stand in the pill's two sword sockets
.quiet-blade
  width: auto
  height: 76%
  margin: 0 -2.5%
  aspect-ratio: 1 / 1
.quiet-blade--l
  animation: blade-l 1.8s ease-in-out infinite
.quiet-blade--r
  animation: blade-r 1.8s ease-in-out infinite
@keyframes blade-l
  0%, 100%
    transform: translateX(-3px) rotate(-10deg)
  45%
    transform: translateX(3px) rotate(6deg)
@keyframes blade-r
  0%, 100%
    transform: translateX(3px) rotate(10deg)
  45%
    transform: translateX(-3px) rotate(-6deg)
.quiet-spark
  position: absolute
  left: 50%
  top: 38%
  width: 8px
  height: 8px
  translate: -50% -50%
  border-radius: 50%
  background: radial-gradient(circle, #fff7c0, rgba(255, 200, 60, 0))
  animation: quiet-spark 1.8s ease-out infinite
@keyframes quiet-spark
  0%, 40%
    opacity: 0
    scale: 0.4
  48%
    opacity: 1
    scale: 1.6
  70%, 100%
    opacity: 0
    scale: 2.2

// ── Rune Forge kit (roadmap #1, Phase B): the painted gem slab in bronze ──
// The border-image carries the hexagon points and the bronze rim at a size
// tied to the button's height (--fight-h, set by the scene), the middle
// stretches. The CSS face above stays the fallback without the art.
.has-kit
  .fight-btn__base
    display: none
  .fight-btn__face
    inset: 0
    border-radius: 0
    border-style: solid
    border-color: transparent
    background: none
    box-shadow: none
    overflow: visible
    border-image: var(--rk-btn-primary) 26% 19% fill / calc(var(--fight-h, 56px) * 0.24) calc(var(--fight-h, 56px) * 0.5) stretch
  // The nine slices are painted one by one, each antialiased on its own, so at
  // a fractional device-pixel position the column where two meet is only part
  // covered and the dark page shows through: a hairline across the slab (owner
  // 2026-12-14, at 125 % display scaling). An identical copy right under the
  // face fills those pixels in. `inherit` follows the off slab too.
  .fight-btn__face::before
    content: ''
    position: absolute
    inset: -2.5px
    z-index: -1
    pointer-events: none
    border: 0 solid transparent
    border-image: inherit
  .fight-btn__shine
    display: none
  // On the painted slab the swords and the word sat almost rim to rim: both
  // come down to read as a label ON the slab (owner, 2026-12-13).
  --icon-h: 50cqh
  .fight-btn__label
    color: #fffaf0
    font-size: clamp(11px, min(clamp(16px, 3.6vh, 26px), 44cqh, calc(var(--fit-w) / (var(--fit-len, 5) * 0.72))), 26px)
    -webkit-text-stroke: 1.5px #5a2a00
    paint-order: stroke fill
    text-shadow: 0 2px 0 #7a3a00, 0 0 10px rgba(255, 230, 150, 0.55)
  &.is-ready:hover .fight-btn__face
    filter: brightness(1.08)
  &.is-off .fight-btn__face
    border-image-source: var(--rk-btn-primary-off)
    filter: none
  &.is-off .fight-btn__label
    opacity: 1
    color: #cfe9ff
    -webkit-text-stroke: 1.5px #0e1a2a
    text-shadow: 0 2px 0 #0a1220
  &.is-off .fight-btn__icon
    opacity: 0.8
  // Boss: the amber slab burns crimson.
  &.is-boss .fight-btn__face
    filter: hue-rotate(-32deg) saturate(1.35)

.is-waking .fight-btn__face
  animation: fight-wake 0.6s cubic-bezier(0.3, 1.6, 0.5, 1)
@keyframes fight-wake
  0%
    transform: scale(0.92)
  45%
    transform: scale(1.08)
  100%
    transform: none

@media (prefers-reduced-motion: reduce)
  .is-waking .fight-btn__face, .is-ready .fight-btn__face
    animation: none
  .fight-btn__shine, .quiet-blade--l, .quiet-blade--r, .quiet-spark
    animation: none
</style>
