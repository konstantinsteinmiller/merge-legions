<script setup lang="ts">
/**
 * The coming opponent, standing on its side of the arena during the SHOP
 * (roadmap #1, Phase C: "nothing alive on screen" → the enemy legion marches
 * out of the portal within the first seconds of every shop).
 *
 * Composition from `useRivalPreview` (the untuned side: tuning never changes
 * the units). A round that may bring a real player's ghost shows three hooded
 * shadows instead. Purely visual: no hit boxes, no drop targets. When FIGHT
 * starts the battle view takes over and brings the real side through the
 * portal, so the preview simply leaves with the line view.
 *
 * The portal's vortex lives HERE in the shop (owner, 2026-12-15), in the same
 * depth order as the units (z = 100 + y·10 at its ground line): the back row
 * stands behind the rift, the front rows before it. It opens as the march
 * begins and shrinks away once the last unit has landed — until the next wave.
 */
import { computed } from 'vue'
import ArenaUnit from '@/components/legion/arena/ArenaUnit.vue'
import { artSrc } from '@/use/useArtOverrides'
import { lowFx } from '@/use/useQuality'
import { runeKitSrc } from '@/use/useRuneKit'
import useRivalPreview from '@/use/useRivalPreview'
import { BOSS_POS, ENEMY_SLOT_POS } from '@/game/legion/layout'
import { PORTAL_POS } from '@/components/legion/arena/arenaLook'
import { SMALL_ENEMY_POS } from '@/components/legion/arena/arenaFit'
import { portraitTier } from '@/game/legion/families'
import { unitScale } from '@/game/legion/stats'
import type { FamilyId, UnitLook } from '@/game/legion/types'

const { preview } = useRivalPreview()
/** The painted hooded smoke wraith (kit 23, a 3-frame sheet) for an unknown rival; the drawn blob without it. */
const wraithPainted = !!runeKitSrc('rival-wraith')

interface Shown { key: string; x: number; y: number; /** its spot on a phone's arena */ xs: number; ys: number; look: UnitLook | null; family: FamilyId | null; rank: number; scale: number; delay: number }

const shown = computed<Shown[]>(() => {
  const p = preview.value
  if (!p) return []
  if (!p.units) {
    // Unknown rival (a ghost may answer): three shadows in the front row.
    return [0, 1, 2].map((i) => ({ key: `shadow-${i}`, x: ENEMY_SLOT_POS[i]!.x, y: ENEMY_SLOT_POS[i]!.y, xs: SMALL_ENEMY_POS[i]!.x, ys: SMALL_ENEMY_POS[i]!.y, look: null, family: null, rank: 1, scale: 1, delay: i * 0.22 }))
  }
  const out: Shown[] = []
  p.units.forEach((u, slot) => {
    if (!u) return
    const pos = u.kind === 'boss' ? BOSS_POS : ENEMY_SLOT_POS[slot % ENEMY_SLOT_POS.length]!
    const small = u.kind === 'boss' ? BOSS_POS : SMALL_ENEMY_POS[slot % SMALL_ENEMY_POS.length]!
    const at = { x: pos.x, y: pos.y, xs: small.x, ys: small.y }
    const delay = out.length * 0.22
    if (u.kind === 'fighter') {
      out.push({ key: `f-${slot}`, ...at, look: { kind: 'fighter', tier: portraitTier(u.family, u.rank), corrupted: !!u.corrupted }, family: u.family, rank: u.rank, scale: unitScale(u), delay })
    } else if (u.kind === 'walker') {
      out.push({ key: `w-${slot}`, ...at, look: { kind: 'walker', walker: u.walker }, family: null, rank: 1, scale: 1, delay })
    } else {
      out.push({ key: `b-${slot}`, ...at, look: { kind: 'boss', boss: u.boss }, family: null, rank: 1, scale: 2, delay })
    }
  })
  return out
})

const portalArt = computed(() => artSrc('arena-portal'))
const bossRift = computed(() => !!preview.value?.units?.some((u) => u?.kind === 'boss'))
/** Open while the march runs, then shrink away: the last unit lands at 0.35 + delay + 0.9 s. */
const portalStyle = computed<Record<string, string>>(() => {
  const last = shown.value.reduce((m, s) => Math.max(m, s.delay), 0)
  return {
    left: `${PORTAL_POS.x}%`,
    top: `${PORTAL_POS.y}%`,
    zIndex: String(100 + Math.round(PORTAL_POS.y * 10)),
    '--ep-portal-out': `${(0.35 + last + 0.9 + 0.3).toFixed(2)}s`
  }
})

// The enemy's back-row edge slot (x 91 %) cut its unit at the arena's right frame
// (playtest 2026-12-19, 1100 × 620: the tornado). Mirror of LineView's clamp: the
// unit steps in just far enough for its body (scaled) to clear the rim.
const style = (s: Shown): Record<string, string> => ({
  '--x': String(s.x),
  '--y': String(s.y),
  '--xs': String(s.xs),
  '--ys': String(s.ys),
  '--body': (0.45 * s.scale).toFixed(3),
  zIndex: String(100 + Math.round(s.y * 10)),
  // March from the portal mouth to the slot.
  '--portal-x': String(PORTAL_POS.x),
  '--portal-y': String(PORTAL_POS.y),
  animationDelay: `${(0.35 + s.delay).toFixed(2)}s`,
  '--land': `${(0.35 + s.delay + 0.8).toFixed(2)}s`
})
</script>

<template lang="pug">
  div.ep(aria-hidden="true")
    div.ep-portal(v-if="shown.length" :style="portalStyle" :class="{ 'is-boss': bossRift, 'is-weak': lowFx }")
      div.ep-portal-in
        div.ep-portal-oval
          img.ep-portal-img(v-if="portalArt" :src="portalArt" alt="" draggable="false")
          div.ep-portal-core(v-else)
    div.ep-unit(v-for="s in shown" :key="s.key" :style="style(s)")
      ArenaUnit(
        v-if="s.look"
        :look="s.look"
        :family="s.family"
        :rank="s.rank"
        :scale="s.scale"
        side="enemy"
        :facing="-1"
        :pips="false"
      )
      //- An unknown rival: a hooded smoke wraith (painted, kit 23), each a beat apart so the three never move as one.
      div.ep-shadow(v-else :class="{ 'is-painted': wraithPainted }" :style="{ '--ep-i': s.key.slice(-1) }")
</template>

<style scoped lang="sass">
.ep
  position: absolute
  inset: 0
  z-index: 1
  pointer-events: none
  --u: clamp(36px, min(17.5cqw, 21cqh), 120px)
// Mirrors arenaFit.ts (`isSmallArena`, `shopUnitPx`): the same unit size as the player's line.
@container (max-width: 500px) or (max-height: 400px)
  .ep
    --u: clamp(36px, min(15cqw, 18.5cqh), 120px)
// ── The portal's vortex (the backdrop's `.ab-portal` geometry) ──
.ep-portal
  position: absolute
  width: clamp(96px, 40cqmin, 260px)
  height: clamp(96px, 40cqmin, 260px)
  transform: translate(-50%, -52%)
  // shrinks away once the march is over (until the next wave)
  animation: ep-portal-out 0.6s cubic-bezier(0.5, 0, 0.8, 0.4) var(--ep-portal-out, 2s) both
.ep-portal-in
  position: absolute
  inset: 0
  animation: ep-portal-in 0.45s cubic-bezier(0.3, 1.4, 0.5, 1) both
.ep-portal-oval
  position: absolute
  inset: 0
  border-radius: 50%
  transform: scaleX(0.6)
  // the light behind the painting (see ArenaBackdrop)
  &::before
    content: ''
    position: absolute
    inset: -25%
    border-radius: 50%
    background: radial-gradient(closest-side, rgba(40, 110, 230, 0.95) 0%, rgba(60, 140, 255, 0.9) 53%, rgba(110, 190, 255, 0.5) 67%, rgba(110, 190, 255, 0.16) 84%, transparent 100%)
.ep-portal-img, .ep-portal-core
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  object-fit: contain
  border-radius: 50%
  animation: ep-spin 7s linear infinite
.ep-portal-core
  background: radial-gradient(circle at 50% 50%, #06122a 0%, #1e4f9e 40%, #57b6ff 70%, rgba(160, 220, 255, 0.4) 90%)
.ep-portal.is-boss
  .ep-portal-img, .ep-portal-core
    filter: hue-rotate(150deg) saturate(1.5)
  .ep-portal-oval::before
    background: radial-gradient(closest-side, rgba(150, 20, 20, 0.95) 0%, rgba(220, 40, 30, 0.9) 53%, rgba(255, 90, 60, 0.5) 67%, rgba(255, 90, 60, 0.16) 84%, transparent 100%)
.ep-portal.is-weak .ep-portal-oval::before
  content: none
@keyframes ep-portal-in
  0%
    transform: scale(0.2)
    opacity: 0
  100%
    transform: scale(1)
    opacity: 1
@keyframes ep-portal-out
  0%
    transform: translate(-50%, -52%) scale(1)
    opacity: 1
  100%
    transform: translate(-50%, -52%) scale(0)
    opacity: 0
    visibility: hidden
@keyframes ep-spin
  to
    rotate: 360deg

.ep-unit
  --px: var(--x)
  --py: var(--y)
  --from-x: calc((var(--portal-x) - var(--px)) * 1cqw)
  --from-y: calc((var(--portal-y) - var(--py)) * 1cqh)
  position: absolute
  left: min(calc(var(--px) * 1%), calc(96.5cqw - var(--u, 56px) * var(--body, 0.45)))
  top: calc(var(--py) * 1%)
  width: 0
  height: 0
  animation: ep-march 0.9s cubic-bezier(0.3, 0.9, 0.35, 1) both
  // Waiting, not fighting: a touch darker than in battle.
  filter: saturate(0.92) brightness(0.92)
@container (max-width: 500px) or (max-height: 400px)
  .ep-unit
    --px: var(--xs)
    --py: var(--ys)
// Touchdown (Phase D juice): a dust ring at the feet as the march ends.
.ep-unit::after
  content: ''
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u) * 1.1)
  height: calc(var(--u) * 0.3)
  border-radius: 50%
  border: 2px solid rgba(255, 225, 190, 0.7)
  background: radial-gradient(ellipse, rgba(200, 160, 120, 0.35), transparent 70%)
  transform: translate(-50%, -50%) scale(0.3)
  opacity: 0
  animation: ep-land 0.5s ease-out var(--land, 1.1s) both
@keyframes ep-land
  0%
    opacity: 0.95
    transform: translate(-50%, -50%) scale(0.3)
  100%
    opacity: 0
    transform: translate(-50%, -50%) scale(1.4)
@keyframes ep-march
  0%
    opacity: 0
    transform: translate(var(--from-x), var(--from-y)) scale(0.35)
  25%
    opacity: 1
  70%
    transform: translate(0, -6%) scale(1.04)
  100%
    opacity: 1
    transform: none
.ep-shadow
  position: absolute
  width: var(--u)
  height: calc(var(--u) * 1.05)
  transform: translate(-50%, -88%)
  border-radius: 46% 46% 30% 30%
  background: radial-gradient(ellipse at 50% 32%, rgba(190, 120, 255, 0.55) 0 7%, transparent 8%), radial-gradient(ellipse at 50% 55%, #2a1d44 0%, #120c22 70%, transparent 72%)
  filter: drop-shadow(0 0 10px rgba(150, 90, 255, 0.45))
  animation: ep-sway 2.6s ease-in-out infinite alternate
// The painted wraith: its smoke swirls through the three frames, the hood bobs, a violet glow breathes under it.
.ep-shadow.is-painted
  width: calc(var(--u) * 0.78)
  height: calc(var(--u) * 1.3)
  transform: translate(-50%, -86%)
  border-radius: 0
  background: var(--rk-rival-wraith) 0% 0 / 300% 100% no-repeat
  filter: drop-shadow(0 0 8px rgba(160, 90, 255, 0.55)) drop-shadow(0 4px 3px rgba(0, 0, 0, 0.5))
  animation: ep-sway 2.6s ease-in-out infinite alternate, ep-smoke 1.8s step-end infinite
  animation-delay: calc(var(--ep-i, 0) * -0.6s), calc(var(--ep-i, 0) * -0.6s)
  &::after
    content: ''
    position: absolute
    left: 10%
    right: 10%
    bottom: -4%
    height: 14%
    border-radius: 50%
    background: radial-gradient(ellipse, rgba(140, 80, 230, 0.45), transparent 70%)
    animation: ep-glow 1.8s ease-in-out infinite alternate
@keyframes ep-smoke
  0%
    background-position: 0% 0
  25%
    background-position: 50% 0
  50%
    background-position: 0% 0
  75%
    background-position: 100% 0
@keyframes ep-glow
  to
    opacity: 0.45
@keyframes ep-sway
  to
    transform: translate(-50%, -91%)
@media (prefers-reduced-motion: reduce)
  .ep-unit, .ep-shadow, .ep-unit::after, .ep-portal-in, .ep-portal-img, .ep-portal-core
    animation: none
</style>
