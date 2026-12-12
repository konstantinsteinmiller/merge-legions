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
 */
import { computed } from 'vue'
import ArenaUnit from '@/components/legion/arena/ArenaUnit.vue'
import useRivalPreview from '@/use/useRivalPreview'
import { BOSS_POS, ENEMY_SLOT_POS } from '@/game/legion/layout'
import { PORTAL_POS } from '@/components/legion/arena/arenaLook'
import { portraitTier } from '@/game/legion/families'
import { unitScale } from '@/game/legion/stats'
import type { FamilyId, UnitLook } from '@/game/legion/types'

const { preview } = useRivalPreview()

interface Shown { key: string; x: number; y: number; look: UnitLook | null; family: FamilyId | null; rank: number; scale: number; delay: number }

const shown = computed<Shown[]>(() => {
  const p = preview.value
  if (!p) return []
  if (!p.units) {
    // Unknown rival (a ghost may answer): three shadows in the front row.
    return [0, 1, 2].map((i) => ({ key: `shadow-${i}`, x: ENEMY_SLOT_POS[i]!.x, y: ENEMY_SLOT_POS[i]!.y, look: null, family: null, rank: 1, scale: 1, delay: i * 0.22 }))
  }
  const out: Shown[] = []
  p.units.forEach((u, slot) => {
    if (!u) return
    const pos = u.kind === 'boss' ? BOSS_POS : ENEMY_SLOT_POS[slot % ENEMY_SLOT_POS.length]!
    const delay = out.length * 0.22
    if (u.kind === 'fighter') {
      out.push({ key: `f-${slot}`, x: pos.x, y: pos.y, look: { kind: 'fighter', tier: portraitTier(u.family, u.rank), corrupted: !!u.corrupted }, family: u.family, rank: u.rank, scale: unitScale(u), delay })
    } else if (u.kind === 'walker') {
      out.push({ key: `w-${slot}`, x: pos.x, y: pos.y, look: { kind: 'walker', walker: u.walker }, family: null, rank: 1, scale: 1, delay })
    } else {
      out.push({ key: `b-${slot}`, x: pos.x, y: pos.y, look: { kind: 'boss', boss: u.boss }, family: null, rank: 1, scale: 2, delay })
    }
  })
  return out
})

const style = (s: Shown): Record<string, string> => ({
  left: `${s.x}%`,
  top: `${s.y}%`,
  zIndex: String(100 + Math.round(s.y * 10)),
  // March from the portal mouth to the slot.
  '--from-x': `${(PORTAL_POS.x - s.x).toFixed(1)}cqw`,
  '--from-y': `${(PORTAL_POS.y - s.y).toFixed(1)}cqh`,
  animationDelay: `${(0.35 + s.delay).toFixed(2)}s`,
  '--land': `${(0.35 + s.delay + 0.8).toFixed(2)}s`
})
</script>

<template lang="pug">
  div.ep(aria-hidden="true")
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
      div.ep-shadow(v-else)
</template>

<style scoped lang="sass">
.ep
  position: absolute
  inset: 0
  z-index: 1
  pointer-events: none
  --u: clamp(36px, min(17.5cqw, 21cqh), 120px)
.ep-unit
  position: absolute
  width: 0
  height: 0
  animation: ep-march 0.9s cubic-bezier(0.3, 0.9, 0.35, 1) both
  // Waiting, not fighting: a touch darker than in battle.
  filter: saturate(0.92) brightness(0.92)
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
@keyframes ep-sway
  to
    transform: translate(-50%, -91%)
@media (prefers-reduced-motion: reduce)
  .ep-unit, .ep-shadow, .ep-unit::after
    animation: none
</style>
