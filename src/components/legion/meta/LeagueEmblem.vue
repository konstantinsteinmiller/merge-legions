<script setup lang="ts">
/**
 * The procedural league emblem — a faceted shield with a gem, coloured by the
 * league (`LEAGUES[i].color` / `colorDeep`), gaining ornaments as the leagues
 * climb (studs → wings → crown → halo). Pure SVG, no text, scales with its box.
 * Stands in until the eight painted league badges exist (plan §7): once a
 * painting lands at its `league-*` art key (the `legion-league-badges` set),
 * that is drawn instead, in the same box, with the same dim treatment.
 *
 * Every colour is an inline attribute: the art bench serialises this SVG as
 * the badge set's REFERENCE, and no stylesheet survives that.
 */
import { computed } from 'vue'
import { LEAGUES } from '@/game/legion/leagues'
import { artSrc } from '@/use/useArtOverrides'
import { LEAGUE_ART } from '@/game/legionArtKeys'

const props = withDefaults(defineProps<{
  /** Index into LEAGUES (0 = Bronze … 7 = Singularity). */
  league: number
  /** Silhouette (a locked league on a ladder). */
  dim?: boolean
}>(), { dim: false })

const uid = `lg${Math.floor(Math.random() * 1e9)}`
const i = computed(() => Math.max(0, Math.min(LEAGUES.length - 1, Math.floor(props.league) || 0)))
const def = computed(() => LEAGUES[i.value]!)
const art = computed(() => artSrc(LEAGUE_ART[def.value.id]))
</script>

<template lang="pug">
  img.league-emblem.league-emblem--art(v-if="art" :src="art" alt="" draggable="false" aria-hidden="true" :class="{ 'is-dim': dim }")
  svg.league-emblem(v-else viewBox="0 0 64 64" aria-hidden="true" :class="{ 'is-dim': dim }")
    defs
      linearGradient(:id="uid + '-body'" x1="0" y1="0" x2="0" y2="1")
        stop(offset="0%" :stop-color="def.color")
        stop(offset="100%" :stop-color="def.colorDeep")
      linearGradient(:id="uid + '-rim'" x1="0" y1="0" x2="1" y2="1")
        stop(offset="0%" stop-color="#fff8dc")
        stop(offset="50%" :stop-color="def.color")
        stop(offset="100%" :stop-color="def.colorDeep")
      radialGradient(:id="uid + '-gem'" cx="40%" cy="35%" r="70%")
        stop(offset="0%" stop-color="#ffffff")
        stop(offset="35%" :stop-color="def.color")
        stop(offset="100%" :stop-color="def.colorDeep")
    //- Halo (Grandmaster+): a soft ring behind everything.
    circle(v-if="i >= 6" cx="32" cy="30" r="27" fill="none" :stroke="def.color" stroke-width="2" opacity="0.55" stroke-dasharray="3 4")
    //- Wings (Platinum+).
    g(v-if="i >= 3" :fill="`url(#${uid}-body)`" stroke="#10131f" stroke-width="1.6" stroke-linejoin="round")
      path(d="M13 22 C4 20 1 28 3 34 C7 31 10 31 13 33 Z")
      path(d="M51 22 C60 20 63 28 61 34 C57 31 54 31 51 33 Z")
    //- Shield body.
    path(
      d="M32 6 L52 13 C52 34 46 48 32 58 C18 48 12 34 12 13 Z"
      :fill="`url(#${uid}-body)`"
      :stroke="`url(#${uid}-rim)`"
      stroke-width="3.2"
      stroke-linejoin="round"
    )
    path(d="M32 6 L52 13 C52 34 46 48 32 58 C18 48 12 34 12 13 Z" fill="none" stroke="#10131f" stroke-width="1" stroke-linejoin="round" opacity="0.8")
    //- Inner bevel.
    path(d="M32 12 L46 17 C46 33 42 43 32 51 C22 43 18 33 18 17 Z" fill="rgba(255,255,255,0.10)" stroke="rgba(255,255,255,0.35)" stroke-width="1")
    //- The gem: faceted diamond, bigger from Diamond up.
    g(:transform="i >= 4 ? 'translate(32 31) scale(1.18) translate(-32 -31)' : undefined")
      path(d="M32 20 L41 30 L32 43 L23 30 Z" :fill="`url(#${uid}-gem)`" stroke="#10131f" stroke-width="1.4" stroke-linejoin="round")
      path(d="M32 20 L36 30 L32 43 L28 30 Z" fill="rgba(255,255,255,0.28)")
      path(d="M23 30 H41" stroke="rgba(255,255,255,0.45)" stroke-width="0.9")
    //- Studs (Silver+): one per league step, along the top rim.
    g(v-if="i >= 1" fill="#fff6c8" stroke="#10131f" stroke-width="0.8")
      circle(v-for="n in Math.min(i, 3)" :key="n" :cx="32 + (n - (Math.min(i, 3) + 1) / 2) * 7" cy="15" r="1.7")
    //- Crown (Master+).
    path(v-if="i >= 5" d="M22 7 L25 1.5 L28.5 5.5 L32 0.5 L35.5 5.5 L39 1.5 L42 7 Z" fill="#ffd23a" stroke="#10131f" stroke-width="1.2" stroke-linejoin="round")
    //- Singularity: a dark core swallowing light.
    circle(v-if="i >= 7" cx="32" cy="31" r="4.2" fill="#0a0612" stroke="#ffb13b" stroke-width="1.3")
</template>

<style scoped lang="sass">
.league-emblem
  width: 100%
  height: 100%
  overflow: visible
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.5))

  &.is-dim
    filter: grayscale(1) brightness(0.45)
    opacity: 0.8
.league-emblem--art
  display: block
  object-fit: contain
  -webkit-user-drag: none
</style>
