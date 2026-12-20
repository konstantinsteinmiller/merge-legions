<script setup lang="ts">
/**
 * ─── /#/units — the evolution lines, all 40 designs (DEV ONLY) ──────────────
 *
 * The review board for `docs/evolution-bible.md`: one row per family, its five
 * stages left → right, each drawn live from `src/game/legion/evolution/`. The
 * toggles answer the bible's acceptance questions:
 *   • size 160 / 64 / 48 / 36 px — does it read at thumb size (art-style §2)?
 *   • background navy / painted arena ground / shop card / light;
 *   • enemy: mirrored, and the corrupted (bot) or ghost (player) treatment —
 *     the SAME `#lg-corrupt` filter + rim the arena uses (ArenaFilters.vue);
 *   • silhouette — everything black on light: are the 8 shapes distinct?
 *   • compare — the family's CURRENT `FAMILIES[f].forms` portraits underneath.
 * Click a design for the large view with its painter blurb (← → ↑ ↓, Esc).
 *
 * No i18n on purpose (dev tooling). Automation: every toggle mirrors into the
 * query — `/#/units?size=48&bg=light&sil=1&cmp=1&fam=ember&open=ember-3`.
 */
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ArenaFilters from '@/components/legion/arena/ArenaFilters.vue'
import { FAMILIES, FAMILY_ORDER, type FamilyId } from '@/game/legion/families'
import { LINEAGES } from '@/game/legion/evolution/designs'
import { STAGE_NAMES } from '@/game/legion/evolution/types'
import en from '@/i18n/locales/en'

type Bg = 'navy' | 'arena' | 'card' | 'light'
type Enemy = 'off' | 'mirror' | 'corrupt' | 'ghost'
const SIZES = [160, 64, 48, 36] as const
const BGS: { id: Bg; label: string }[] = [
  { id: 'navy', label: 'Arena navy' },
  { id: 'arena', label: 'Painted ground' },
  { id: 'card', label: 'Shop card' },
  { id: 'light', label: 'Light' }
]
const ENEMIES: { id: Enemy; label: string }[] = [
  { id: 'off', label: 'Ally' },
  { id: 'mirror', label: 'Mirrored' },
  { id: 'corrupt', label: 'Corrupted bot' },
  { id: 'ghost', label: 'Player ghost' }
]
const ARENAS = ['ember', 'frost', 'stone', 'void', 'boss'] as const

const route = useRoute()
const router = useRouter()
const q = (k: string): string | undefined => {
  const v = route.query[k]
  return typeof v === 'string' ? v : undefined
}

const state = reactive({
  size: SIZES.includes(Number(q('size')) as 160) ? (Number(q('size')) as (typeof SIZES)[number]) : 160,
  bg: (['navy', 'arena', 'card', 'light'].includes(q('bg') ?? '') ? q('bg') : 'navy') as Bg,
  arena: (ARENAS.includes(q('arena') as 'ember') ? q('arena') : 'ember') as (typeof ARENAS)[number],
  enemy: (['off', 'mirror', 'corrupt', 'ghost'].includes(q('enemy') ?? '') ? q('enemy') : 'off') as Enemy,
  sil: q('sil') === '1',
  cmp: q('cmp') === '1',
  fam: ((FAMILY_ORDER as readonly FamilyId[]).includes(q('fam') as FamilyId) ? q('fam') : 'all') as FamilyId | 'all'
})

/** The design shown in the large view. */
const open = ref<{ family: FamilyId; stage: number } | null>(null)
{
  const o = q('open')?.split('-')
  if (o && (FAMILY_ORDER as readonly FamilyId[]).includes(o[0] as FamilyId) && Number(o[1]) >= 1 && Number(o[1]) <= 5) {
    open.value = { family: o[0] as FamilyId, stage: Number(o[1]) }
  }
}

watch([state, () => open.value], () => {
  const query: Record<string, string> = {}
  if (state.size !== 160) query.size = String(state.size)
  if (state.bg !== 'navy') query.bg = state.bg
  if (state.bg === 'arena' && state.arena !== 'ember') query.arena = state.arena
  if (state.enemy !== 'off') query.enemy = state.enemy
  if (state.sil) query.sil = '1'
  if (state.cmp) query.cmp = '1'
  if (state.fam !== 'all') query.fam = state.fam
  if (open.value) query.open = `${open.value.family}-${open.value.stage}`
  void router.replace({ query })
})

const BASE = import.meta.env.BASE_URL
const portrait = (tier: number): string => `${BASE}images/units/fighter-${tier}.webp`
const arenaUrl = computed(() => `${BASE}images/legion/arena-${state.arena}.webp`)
const oldNames = (en as unknown as { battle: { codex: { names: Record<string, string> } } }).battle.codex.names
const oldName = (tier: number): string => oldNames[`t${tier}`] ?? `t${tier}`

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const ELEMENT_LABEL: Partial<Record<FamilyId, string>> = {
  ember: 'fire', frost: 'ice', stone: 'stone', sky: 'wind', void: 'shadow', curio: 'cosmic', tide: 'water', wild: 'nature'
}

// Every tile draws with its own uid, so no two instances share an id.
const rows = FAMILY_ORDER.map((id) => {
  const L = LINEAGES[id]
  const F = FAMILIES[id]
  return {
    id,
    L,
    color: F.color,
    deep: F.colorDeep,
    role: `${F.role} · ${F.ranged ? 'ranged' : 'melee'}`,
    element: ELEMENT_LABEL[id],
    forms: F.forms,
    art: L.stages.map((d, i) => d.draw(`ev-${id}-${i}`))
  }
})
const shownRows = computed(() => (state.fam === 'all' ? rows : rows.filter((r) => r.id === state.fam)))

const artClass = computed(() => [
  'art',
  state.sil ? 'is-sil' : '',
  state.enemy !== 'off' ? 'is-mirror' : '',
  !state.sil && state.enemy === 'corrupt' ? 'is-corrupt' : '',
  !state.sil && state.enemy === 'ghost' ? 'is-ghost' : ''
])
const tileBg = computed(() => (state.sil ? 'light' : state.bg))
const tileStyle = computed(() => ({
  width: `${state.size}px`,
  height: `${state.size}px`,
  ...(tileBg.value === 'arena' ? { backgroundImage: `url(${arenaUrl.value})` } : {})
}))
const cardMin = computed(() => `${Math.max(state.size + 20, 104)}px`)

// ─── The large view ───────────────────────────────────────────────────────
let modalSeq = 0
const modal = computed(() => {
  if (!open.value) return null
  const row = rows.find((r) => r.id === open.value!.family)!
  const d = row.L.stages[open.value.stage - 1]!
  const k = ++modalSeq
  const u = (tag: string): string => `evm${k}-${tag}`
  return {
    row,
    d,
    stage: open.value.stage,
    big: d.draw(u('big')),
    small: [96, 64, 48, 36].map((px) => ({ px, art: d.draw(u(`s${px}`)) })),
    enemy: d.draw(u('en')),
    ghost: d.draw(u('gh')),
    sil: d.draw(u('sil'))
  }
})
const openAt = (family: FamilyId, stage: number): void => {
  open.value = { family, stage }
}
const close = (): void => { open.value = null }
const onKey = (e: KeyboardEvent): void => {
  if (!open.value) return
  const fi = (FAMILY_ORDER as readonly FamilyId[]).indexOf(open.value.family)
  if (e.key === 'Escape') close()
  else if (e.key === 'ArrowRight') openAt(open.value.family, Math.min(5, open.value.stage + 1))
  else if (e.key === 'ArrowLeft') openAt(open.value.family, Math.max(1, open.value.stage - 1))
  else if (e.key === 'ArrowDown') openAt(FAMILY_ORDER[(fi + 1) % 8]!, open.value.stage)
  else if (e.key === 'ArrowUp') openAt(FAMILY_ORDER[(fi + 7) % 8]!, open.value.stage)
  else return
  e.preventDefault()
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template lang="pug">
  div.units-panel
    ArenaFilters
    header.bar
      div.title
        h1 Evolution lines
        span.sub 8 families × 5 stages · drawn in code · DEV preview, not wired to gameplay
      div.controls
        div.group
          span.lbl Size
          button.chip(v-for="s in SIZES" :key="s" :class="{ on: state.size === s }" @click="state.size = s") {{ s }}px
        div.group
          span.lbl Background
          button.chip(v-for="b in BGS" :key="b.id" :class="{ on: state.bg === b.id, dim: state.sil }" @click="state.bg = b.id") {{ b.label }}
          select.sel(v-if="state.bg === 'arena'" v-model="state.arena")
            option(v-for="a in ARENAS" :key="a" :value="a") {{ a }}
        div.group
          span.lbl Enemy
          button.chip(v-for="e in ENEMIES" :key="e.id" :class="{ on: state.enemy === e.id }" @click="state.enemy = e.id") {{ e.label }}
        div.group
          button.chip.toggle(:class="{ on: state.sil }" @click="state.sil = !state.sil") Silhouette
          button.chip.toggle(:class="{ on: state.cmp }" @click="state.cmp = !state.cmp") Compare with current portraits
        div.group
          span.lbl Family
          select.sel(v-model="state.fam")
            option(value="all") all
            option(v-for="r in rows" :key="r.id" :value="r.id") {{ r.id }}

    main.rows
      section.row(v-for="r in shownRows" :key="r.id" :style="{ '--fam': r.color, '--fam-deep': r.deep }")
        div.head
          span.dot
          h2 {{ cap(r.id) }}
          span.tag {{ r.element }}
          span.tag {{ r.role }}
          span.q(:class="r.L.quality") {{ r.L.quality === 'reference' ? 'reference drawing' : 'placeholder — family agent redraws' }}
          p.concept {{ r.L.concept }}
        div.row-main
          div.line
            template(v-for="(d, i) in r.L.stages" :key="i")
              span.arrow(v-if="i > 0" aria-hidden="true")
                svg(viewBox="0 0 24 24" width="22" height="22")
                  path(d="M5 12 H17 M12 6 L18 12 L12 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round")
              button.card(:style="{ minWidth: cardMin }" @click="openAt(r.id, i + 1)")
                div.tile(:class="'bg-' + tileBg" :style="tileStyle")
                  svg(:class="artClass" viewBox="0 0 100 100")
                    g(v-html="r.art[i]")
                div.cap
                  span.st {{ i + 1 }}
                  span.nm {{ d.name }}
                span.stn {{ STAGE_NAMES[i] }}
          aside.side
            dl
              dt Core
              dd {{ r.L.core }}
              dt Eyes
              dd {{ r.L.eyes }}
              dt Signature
              dd {{ r.L.signature }}
        div.compare(v-if="state.cmp")
          span.lbl now ({{ r.forms.length }} ranks)
          div.old(v-for="(t, i) in r.forms" :key="t")
            div.tile(:class="'bg-' + tileBg" :style="tileStyle")
              img(:class="artClass" :src="portrait(t)" alt="" draggable="false")
            span.oc {{ i + 1 }} · {{ oldName(t) }}

    //- ─── Large view ───
    div.modal(v-if="modal" @click.self="close")
      div.sheet(:style="{ '--fam': modal.row.color, '--fam-deep': modal.row.deep }")
        button.x(@click="close" aria-label="close") ×
        div.big
          div.tile.bg-big(:class="'bg-' + tileBg" :style="tileBg === 'arena' ? { backgroundImage: `url(${arenaUrl})` } : {}")
            svg(:class="artClass" viewBox="0 0 100 100")
              g(v-html="modal.big")
        div.info
          div.kicker {{ cap(modal.row.id) }} · stage {{ modal.stage }} of 5 · {{ STAGE_NAMES[modal.stage - 1] }}
          h3 {{ modal.d.name }}
          p.blurb {{ modal.d.blurb }}
          div.strip
            div.mini(v-for="s in modal.small" :key="s.px")
              div.tile.bg-navy(:style="{ width: s.px + 'px', height: s.px + 'px' }")
                svg.art(viewBox="0 0 100 100")
                  g(v-html="s.art")
              span {{ s.px }}
            div.mini
              div.tile.bg-navy(style="width: 64px; height: 64px")
                svg.art.is-mirror.is-corrupt(viewBox="0 0 100 100")
                  g(v-html="modal.enemy")
              span bot
            div.mini
              div.tile.bg-navy(style="width: 64px; height: 64px")
                svg.art.is-mirror.is-ghost(viewBox="0 0 100 100")
                  g(v-html="modal.ghost")
              span ghost
            div.mini
              div.tile.bg-light(style="width: 64px; height: 64px")
                svg.art.is-sil(viewBox="0 0 100 100")
                  g(v-html="modal.sil")
              span shape
          dl.inv
            dt Core
            dd {{ modal.row.L.core }}
            dt Eyes
            dd {{ modal.row.L.eyes }}
            dt Signature
            dd {{ modal.row.L.signature }}
          div.nav
            button.chip(:disabled="modal.stage <= 1" @click="openAt(modal.row.id, modal.stage - 1)") ← prev stage
            button.chip(:disabled="modal.stage >= 5" @click="openAt(modal.row.id, modal.stage + 1)") next stage →
</template>

<style scoped lang="sass">
// The game shell is a fixed, overflow-hidden screen: scroll inside the view,
// above the splash (z 150).
.units-panel
  position: fixed
  inset: 0
  z-index: 200
  overflow-y: auto
  background: radial-gradient(ellipse at 50% -10%, #25335c 0%, #121831 45%, #090d1c 100%)
  color: #e6ebf7
  font: 13px/1.45 system-ui, 'Segoe UI', Roboto, sans-serif
  *
    font-family: system-ui, 'Segoe UI', Roboto, sans-serif
  h1, h2, h3, .st
    font-family: 'Angry', system-ui, sans-serif
    font-weight: 400

// ─── Toolbar ───
.bar
  position: sticky
  top: 0
  z-index: 5
  display: flex
  flex-wrap: wrap
  align-items: center
  gap: 10px 22px
  padding: 12px 20px
  background: linear-gradient(#1c2748f2, #0f1630f2)
  border-bottom: 2px solid #0b1022
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35)
.title
  display: flex
  flex-direction: column
  h1
    margin: 0
    font-size: 24px
    letter-spacing: 0.5px
    color: #fff
    text-shadow: 0 2px 0 #000, 0 0 1px #000
  .sub
    font-size: 11.5px
    color: #9fb0d6
.controls
  display: flex
  flex-wrap: wrap
  gap: 8px 18px
.group
  display: flex
  align-items: center
  flex-wrap: wrap
  gap: 5px
.lbl
  font-size: 10.5px
  text-transform: uppercase
  letter-spacing: 0.08em
  color: #8595bd
  margin-right: 2px
.chip
  appearance: none
  border: 1.5px solid #0f1a30
  background: linear-gradient(#34436e, #243155)
  color: #dfe6f8
  padding: 4px 10px
  border-radius: 9px
  font-size: 12px
  cursor: pointer
  box-shadow: 0 2px 0 #0b1022, inset 0 1px 0 rgba(255, 255, 255, 0.14)
  &:hover
    filter: brightness(1.15)
  &.on
    background: linear-gradient(#ffe27a, #ffcf2e 55%, #e0a012)
    color: #2a1800
    font-weight: 700
  &.dim
    opacity: 0.45
  &:disabled
    opacity: 0.35
    cursor: default
.sel
  background: #1a2446
  color: #dfe6f8
  border: 1.5px solid #0f1a30
  border-radius: 8px
  padding: 3px 6px

// ─── Rows ───
.rows
  display: flex
  flex-direction: column
  gap: 14px
  padding: 16px 20px 60px
.row
  position: relative
  padding: 12px 14px 14px 18px
  border-radius: 16px
  background: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--fam) 22%, transparent) 0%, transparent 55%), linear-gradient(#1c2748, #0f1630)
  border: 2px solid #0b1022
  box-shadow: 0 4px 0 #070a14
  &::before
    content: ''
    position: absolute
    left: 0
    top: 12px
    bottom: 12px
    width: 5px
    border-radius: 0 4px 4px 0
    background: var(--fam)
.head
  display: flex
  flex-wrap: wrap
  align-items: center
  gap: 6px 10px
  margin-bottom: 10px
  h2
    margin: 0
    font-size: 20px
    color: var(--fam)
    text-shadow: 0 2px 0 #000
  .dot
    width: 14px
    height: 14px
    border-radius: 50%
    background: var(--fam)
    border: 2px solid #0b1022
    box-shadow: 0 0 0 2px var(--fam-deep)
  .tag
    font-size: 11px
    padding: 1px 8px
    border-radius: 999px
    background: #0b1022
    color: #c9d4f0
  .q
    font-size: 10.5px
    padding: 1px 8px
    border-radius: 999px
    &.reference
      background: #ffcf2e
      color: #2a1800
      font-weight: 700
    &.placeholder
      background: #2c3553
      color: #9fb0d6
  .concept
    flex-basis: 100%
    margin: 0
    color: #b8c4e2
    font-size: 12.5px
.row-main
  display: flex
  flex-wrap: wrap
  align-items: flex-start
  gap: 12px 18px
.line
  display: flex
  flex-wrap: wrap
  align-items: center
  gap: 6px
.side
  flex: 1 1 240px
  min-width: 220px
  max-width: 620px
  align-self: stretch
  padding: 10px 12px
  border-radius: 12px
  background: rgba(8, 12, 26, 0.35)
  border: 1px solid #26315a
  dl
    margin: 0
  dt
    margin-top: 7px
    font-size: 10px
    text-transform: uppercase
    letter-spacing: 0.08em
    color: var(--fam)
    &:first-child
      margin-top: 0
  dd
    margin: 0
    font-size: 12px
    line-height: 1.45
    color: #c3cde8
    user-select: text
    -webkit-user-select: text
.arrow
  color: var(--fam)
  opacity: 0.85
  display: flex
.card
  appearance: none
  display: flex
  flex-direction: column
  align-items: center
  gap: 4px
  padding: 8px 8px 6px
  border-radius: 14px
  border: 2px solid transparent
  background: rgba(8, 12, 26, 0.35)
  color: inherit
  cursor: pointer
  transition: transform 0.15s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.15s
  &:hover
    transform: translateY(-2px)
    border-color: var(--fam)
.cap
  display: flex
  align-items: center
  gap: 6px
  .st
    width: 18px
    height: 18px
    border-radius: 50%
    display: grid
    place-items: center
    font-size: 11px
    background: var(--fam)
    color: #10131f
    border: 1.5px solid #0b1022
  .nm
    font-weight: 700
    font-size: 13px
    color: #fff
.stn
  font-size: 10px
  text-transform: uppercase
  letter-spacing: 0.08em
  color: #7f8fb8

// ─── Tiles (the drawing's ground) ───
.tile
  position: relative
  display: grid
  place-items: center
  border-radius: 10px
  overflow: hidden
  flex: none
  &.bg-navy
    background: #121831
  &.bg-light
    background: #eef1f7
  &.bg-card
    background: radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--fam, #8fd3ff) 45%, transparent) 0%, transparent 70%), linear-gradient(#1c2748, #0f1630)
  &.bg-arena
    background-color: #2a2230
    background-size: 330%
    background-position: 50% 64%
  svg, img
    width: 100%
    height: 100%
    overflow: visible
    display: block
.art
  &.is-mirror
    transform: scaleX(-1)
  &.is-corrupt
    filter: url(#lg-corrupt) drop-shadow(0 0 2.5px rgba(170, 90, 255, 0.95))
  &.is-ghost
    filter: drop-shadow(0 0 2.5px rgba(255, 40, 80, 0.95))
  &.is-sil
    filter: brightness(0)

// ─── Compare ───
.compare
  display: flex
  flex-wrap: wrap
  align-items: flex-end
  gap: 8px
  margin-top: 10px
  padding-top: 10px
  border-top: 1px dashed #34406a
  .lbl
    align-self: center
    width: 70px
.old
  display: flex
  flex-direction: column
  align-items: center
  gap: 3px
  .oc
    font-size: 10.5px
    color: #9fb0d6
    max-width: 150px
    text-align: center

// ─── Large view ───
.modal
  position: fixed
  inset: 0
  z-index: 20
  display: grid
  place-items: center
  padding: 16px
  background: rgba(4, 6, 14, 0.72)
.sheet
  position: relative
  display: flex
  flex-wrap: wrap
  gap: 20px
  max-width: min(1040px, 100%)
  max-height: 100%
  overflow-y: auto
  padding: 20px
  border-radius: 20px
  background: radial-gradient(ellipse at 20% 0%, color-mix(in srgb, var(--fam) 26%, transparent) 0%, transparent 60%), linear-gradient(#1c2748, #0f1630)
  border: 2.5px solid #0b1022
  box-shadow: 0 6px 0 #05070f, 0 20px 60px rgba(0, 0, 0, 0.6)
.x
  position: absolute
  right: 10px
  top: 8px
  appearance: none
  border: none
  background: none
  color: #c9d4f0
  font-size: 26px
  cursor: pointer
.big .tile
  width: min(440px, 80vw)
  height: min(440px, 80vw)
  border-radius: 16px
.info
  flex: 1 1 360px
  min-width: 280px
  .kicker
    font-size: 11px
    text-transform: uppercase
    letter-spacing: 0.08em
    color: var(--fam)
  h3
    margin: 2px 0 8px
    font-size: 30px
    color: #fff
    text-shadow: 0 2px 0 #000
  .blurb
    font-size: 14px
    line-height: 1.55
    color: #e3e9f8
    user-select: text
    -webkit-user-select: text
.strip
  display: flex
  flex-wrap: wrap
  align-items: flex-end
  gap: 10px
  margin: 12px 0
  .mini
    display: flex
    flex-direction: column
    align-items: center
    gap: 3px
    font-size: 10.5px
    color: #8595bd
.inv
  display: grid
  grid-template-columns: 76px 1fr
  gap: 4px 10px
  margin: 10px 0
  font-size: 12px
  dt
    color: #8595bd
    text-transform: uppercase
    font-size: 10.5px
    letter-spacing: 0.06em
    padding-top: 1px
  dd
    margin: 0
    color: #c9d4f0
    user-select: text
    -webkit-user-select: text
.nav
  display: flex
  gap: 8px
</style>
