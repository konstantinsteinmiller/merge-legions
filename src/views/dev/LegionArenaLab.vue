<script setup lang="ts">
/**
 * ─── /#/legion-arena-lab — the arena workstream's bench (DEV ONLY) ──────────
 *
 * Builds two lines by hand (family / rank per slot, corrupted or ghost enemy
 * fighters, walkers, bosses, relics, power, seed) and plays the battle with the
 * REAL renderer (`BattleView`) driven by `createBattle` directly — no run, no
 * `useLegionRun`. Speed 0.25× / 1× / 2×, pause, single-step, restart, the
 * reload-in-recap hold, the shop walk-back, and the shop line view with every
 * drag-highlight state. For eyeballing every VFX and the balance.
 *
 * Automation: `?preset=boss&size=portrait&speed=1&autostart=1&seed=7` and
 * `window.__arenaLab` (start / pause / resume / step / setSpeed / state).
 */
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, nextTick } from 'vue'
import ArenaFilters from '@/components/legion/arena/ArenaFilters.vue'
import ArenaBackdrop from '@/components/legion/arena/ArenaBackdrop.vue'
import LineView from '@/components/legion/arena/LineView.vue'
import BattleView from '@/components/legion/arena/BattleView.vue'
import { createBattle } from '@/game/legion/battle'
import type { ArenaBattle, ArenaBattleInit, ArenaOpponent, PortalState } from '@/components/legion/arena/arenaTypes'
import type { DirectorPhase } from '@/components/legion/arena/battleDirector'
import { BOSS_ORDER } from '@/components/legion/arena/arenaLook'
import { FAMILY_ORDER, maxRank } from '@/game/legion/families'
import { arenaArtKey } from '@/game/legion/leagues'
import { emitLegionEvent } from '@/game/legion/events'
import type {
  BattleInput, BattleResult, BattleUnitSpec, BossId, FamilyId, LegionUnit, OpponentSource, RelicId, WalkerId
} from '@/game/legion/types'
import { dragActive, dragUnit, dragFrom, hoverDrop, hoverIntent, resetDragState, type DropIntent } from '@/use/useLegionDragState'
import { probeArtOverrides, artOverridesEnabled, setArtOverrides } from '@/use/useArtOverrides'

const WALKERS: WalkerId[] = ['slime', 'caterpillar', 'goblin', 'ogre', 'centaur', 'dryad']
const RELICS: RelicId[] = ['meteor', 'heal', 'reviveGuard', 'shieldCrest', 'warcry', 'legionCall', 'executionersMark']

type SlotKind = 'empty' | 'fighter' | 'walker' | 'boss'
interface SlotCfg { kind: SlotKind; family: FamilyId; rank: number; corrupted: boolean; walker: WalkerId; boss: BossId; level: number }
interface SideCfg { slots: SlotCfg[]; relics: RelicId[]; power: number }

const slot = (p: Partial<SlotCfg> = {}): SlotCfg => ({
  kind: 'fighter', family: 'ember', rank: 1, corrupted: true, walker: 'slime', boss: 'slime-tower', level: 1, ...p
})
const empty = (): SlotCfg => slot({ kind: 'empty' })
const f = (family: FamilyId, rank: number, corrupted = true): SlotCfg => slot({ kind: 'fighter', family, rank, corrupted })
const w = (walker: WalkerId, level = 1): SlotCfg => slot({ kind: 'walker', walker, level })
const b = (boss: BossId, level = 1): SlotCfg => slot({ kind: 'boss', boss, level })

interface Preset {
  label: string
  round: number
  player: SideCfg
  enemy: SideCfg
  source: OpponentSource
  name: string
  trophies: number
}

const PRESETS: Record<string, Preset> = {
  mirror: {
    label: 'Mirror vs corrupted bot', round: 3, source: 'bot', name: 'Grimjaw', trophies: 42,
    player: { slots: [f('stone', 3), f('frost', 2), f('ember', 3), f('sky', 2), f('void', 2)], relics: [], power: 1 },
    enemy: { slots: [f('stone', 3), f('ember', 2), f('frost', 3), f('sky', 2), f('void', 2)], relics: [], power: 1 }
  },
  ftue: {
    label: 'FTUE: Phoenix vs 2 slimes', round: 1, source: 'scripted', name: 'Slime Scouts', trophies: 0,
    player: { slots: [f('ember', 2), empty(), empty(), empty(), empty()], relics: [], power: 1 },
    enemy: { slots: [w('slime'), w('caterpillar'), empty(), empty(), empty()], relics: [], power: 0.6 }
  },
  walkers: {
    label: 'All six walkers', round: 4, source: 'bot', name: 'Rift Horde', trophies: 12,
    player: { slots: [f('stone', 3), f('ember', 3), f('frost', 2), f('sky', 3), f('curio', 2)], relics: [], power: 1 },
    enemy: { slots: [w('ogre', 2), w('goblin', 2), w('centaur', 2), w('dryad', 2), w('slime', 2)], relics: [], power: 1 }
  },
  boss: {
    label: 'Boss: Slime Tower + escort', round: 5, source: 'boss', name: 'Slime Tower', trophies: 0,
    player: { slots: [f('stone', 3), f('ember', 3), f('frost', 3), f('sky', 3), f('void', 2)], relics: ['warcry'], power: 1 },
    enemy: { slots: [b('slime-tower', 1), empty(), empty(), empty(), empty()], relics: [], power: 1 }
  },
  dragon: {
    label: 'Boss: Fire Dragon (breath)', round: 15, source: 'boss', name: 'Fire Dragon', trophies: 0,
    player: { slots: [f('stone', 5), f('ember', 4), f('frost', 4), f('tide', 3), f('void', 4)], relics: ['heal', 'meteor'], power: 1 },
    enemy: { slots: [b('fire-dragon', 3), w('goblin', 3), empty(), w('dryad', 3), empty()], relics: [], power: 1 }
  },
  orc: {
    label: 'Boss: Orc (ground slam)', round: 10, source: 'boss', name: 'Orc Warlord', trophies: 0,
    player: { slots: [f('stone', 4), f('ember', 4), f('frost', 3), f('sky', 4), f('curio', 3)], relics: [], power: 1 },
    enemy: { slots: [b('orc', 2), empty(), w('ogre', 2), empty(), w('centaur', 2)], relics: [], power: 1 }
  },
  worm: {
    label: 'Boss: Worm (burrow)', round: 25, source: 'boss', name: 'Sand Worm', trophies: 0,
    player: { slots: [f('stone', 4), f('ember', 4), f('void', 4), f('sky', 4), f('tide', 3)], relics: ['reviveGuard'], power: 1 },
    enemy: { slots: [b('worm', 3), empty(), empty(), empty(), empty()], relics: [], power: 1 }
  },
  silver: {
    label: 'Boss: Silver Dragon (frost breath)', round: 30, source: 'boss', name: 'Silver Dragon', trophies: 0,
    player: { slots: [f('stone', 5), f('ember', 4), f('curio', 4), f('sky', 4), f('void', 4)], relics: ['meteor'], power: 1 },
    enemy: { slots: [b('silver-dragon', 3), empty(), w('dryad', 3), empty(), empty()], relics: [], power: 1 }
  },
  troll: {
    label: 'Boss: Troll (regen)', round: 20, source: 'boss', name: 'Cave Troll', trophies: 0,
    player: { slots: [f('stone', 4), f('ember', 4), f('frost', 4), f('sky', 3), f('wild', 3)], relics: ['executionersMark'], power: 1 },
    enemy: { slots: [b('troll', 2), w('goblin', 2), empty(), w('goblin', 2), empty()], relics: [], power: 1 }
  },
  loss: {
    label: 'A clear loss (DEFEAT banner)', round: 3, source: 'bot', name: 'Grimjaw', trophies: 42,
    player: { slots: [f('ember', 1), f('frost', 1), empty(), empty(), empty()], relics: [], power: 1 },
    enemy: { slots: [f('stone', 3), f('ember', 3), f('frost', 2), f('sky', 2), empty()], relics: [], power: 1 }
  },
  chain: {
    label: 'Curio chains + Void black holes', round: 8, source: 'ghost', name: 'NovaQueen', trophies: 188,
    player: { slots: [f('stone', 3), f('curio', 3), f('void', 3), f('curio', 3), f('void', 3)], relics: [], power: 1 },
    enemy: { slots: [f('stone', 3, false), f('ember', 3, false), f('sky', 3, false), f('frost', 3, false), f('ember', 2, false)], relics: [], power: 1 }
  },
  meteor: {
    label: 'Meteor + Warcry vs bot', round: 6, source: 'bot', name: 'Ashbringer', trophies: 64,
    player: { slots: [f('ember', 3), f('stone', 3), f('sky', 3), f('ember', 2), f('frost', 2)], relics: ['meteor', 'warcry'], power: 1 },
    enemy: { slots: [f('stone', 3), f('ember', 3), f('void', 3), f('frost', 2), f('sky', 2)], relics: ['meteor'], power: 1.1 }
  },
  relics: {
    label: 'Every relic', round: 9, source: 'ghost', name: 'Relic Hoarder', trophies: 260,
    player: { slots: [f('stone', 4), f('ember', 3), f('tide', 3), f('sky', 3), f('wild', 3)], relics: ['heal', 'reviveGuard', 'shieldCrest', 'warcry', 'legionCall', 'executionersMark', 'meteor'], power: 1 },
    enemy: { slots: [f('stone', 4, false), f('ember', 4, false), f('void', 3, false), f('frost', 3, false), f('sky', 3, false)], relics: ['shieldCrest', 'reviveGuard'], power: 1.15 }
  },
  frost: {
    label: 'Frost 4 (freeze nova) vs Stone 4 (shields)', round: 10, source: 'bot', name: 'Glacier Pact', trophies: 120,
    player: { slots: [f('frost', 3), f('frost', 3), f('frost', 3), f('frost', 3), f('ember', 3)], relics: [], power: 1 },
    enemy: { slots: [f('stone', 3), f('stone', 3), f('stone', 3), f('stone', 3), f('sky', 3)], relics: [], power: 1 }
  },
  tide: {
    label: 'Tide heals + Wild regrowth', round: 7, source: 'ghost', name: 'Riverwarden', trophies: 95,
    player: { slots: [f('wild', 3), f('tide', 3), f('wild', 3), f('tide', 3), f('wild', 2)], relics: [], power: 1 },
    enemy: { slots: [f('ember', 3, false), f('curio', 3, false), f('stone', 3, false), f('void', 3, false), f('sky', 3, false)], relics: [], power: 1 }
  }
}

// ─── Config ──────────────────────────────────────────────────────────────────
const qs = new URLSearchParams(window.location.hash.split('?')[1] ?? window.location.search)
const presetId = ref<string>(qs.get('preset') && PRESETS[qs.get('preset')!] ? qs.get('preset')! : 'mirror')
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const cfg = reactive<{ round: number; seed: number; player: SideCfg; enemy: SideCfg; source: OpponentSource; name: string; trophies: number; league: number }>({
  round: 1, seed: Number(qs.get('seed') ?? 7) || 7, player: { slots: [], relics: [], power: 1 }, enemy: { slots: [], relics: [], power: 1 },
  source: 'bot', name: '', trophies: 0, league: Number(qs.get('league') ?? 0) || 0
})
const applyPreset = (id: string): void => {
  const p = PRESETS[id]
  if (!p) return
  presetId.value = id
  cfg.round = p.round
  cfg.player = clone(p.player)
  cfg.enemy = clone(p.enemy)
  cfg.source = p.source
  cfg.name = p.name
  cfg.trophies = p.trophies
}
applyPreset(presetId.value)

const SIZES: Record<string, { label: string; w: number; h: number } | null> = {
  portrait: { label: 'Portrait battle 390×506', w: 390, h: 506 },
  shop: { label: 'Portrait shop 390×338', w: 390, h: 338 },
  small: { label: 'Small 320×300', w: 320, h: 300 },
  landscape: { label: 'Landscape 490×330', w: 490, h: 330 },
  desktop: { label: 'Desktop 760×470', w: 760, h: 470 },
  fill: null
}
const sizeId = ref<string>(qs.get('size') && qs.get('size')! in SIZES ? qs.get('size')! : 'portrait')
const frameStyle = computed<Record<string, string>>(() => {
  const s = SIZES[sizeId.value]
  return s ? { width: `${s.w}px`, height: `${s.h}px` } : { width: '100%', height: '70vh' }
})

const toSpec = (s: SlotCfg): BattleUnitSpec | null => {
  if (s.kind === 'fighter') return { kind: 'fighter', family: s.family, rank: Math.max(1, Math.min(maxRank(s.family), s.rank)), corrupted: s.corrupted }
  if (s.kind === 'walker') return { kind: 'walker', walker: s.walker, level: s.level }
  if (s.kind === 'boss') return { kind: 'boss', boss: s.boss, level: s.level }
  return null
}
const buildInit = (): ArenaBattleInit => ({
  seed: cfg.seed,
  round: cfg.round,
  player: { units: cfg.player.slots.map((s) => (s.kind === 'fighter' ? { kind: 'fighter', family: s.family, rank: Math.max(1, Math.min(maxRank(s.family), s.rank)) } : null)), relics: [...cfg.player.relics], power: cfg.player.power },
  enemy: { units: cfg.enemy.slots.map(toSpec), relics: [...cfg.enemy.relics], power: cfg.enemy.power }
})
const bossOf = (): BossId | null => cfg.enemy.slots.find((s) => s.kind === 'boss')?.boss ?? null
const opponent = computed<ArenaOpponent>(() => {
  const boss = bossOf()
  const firstFighter = cfg.enemy.slots.find((s) => s.kind === 'fighter')
  const firstWalker = cfg.enemy.slots.find((s) => s.kind === 'walker')
  return {
    source: boss ? 'boss' : cfg.source,
    name: cfg.name,
    trophies: cfg.trophies,
    boss,
    banner: boss ? { kind: 'boss', boss }
      : firstFighter ? { kind: 'fighter', tier: 1 + (FAMILY_ORDER as readonly string[]).indexOf(firstFighter.family) }
        : firstWalker ? { kind: 'walker', walker: firstWalker.walker } : null
  }
})
const lineUnits = computed<(LegionUnit | null)[]>(() => cfg.player.slots.map((s, i) => (s.kind === 'fighter' ? { uid: 100 + i * 10 + s.rank, family: s.family, rank: s.rank } : null)))

// ─── Battle ──────────────────────────────────────────────────────────────────
const mode = ref<'line' | 'battle'>(qs.get('mode') === 'line' ? 'line' : 'battle')
const battle = shallowRef<ArenaBattle | null>(null)
const battleKey = ref(0)
const view = ref<InstanceType<typeof BattleView> | null>(null)
const speed = ref<number>(Number(qs.get('speed') ?? 1) || 1)
const paused = ref(qs.get('paused') === '1')
const hold = ref(false)
const skipIntro = ref(qs.get('skipIntro') === '1')
const hud = ref(true)
const showSpeed = ref(true)
const portal = ref<PortalState>('dormant')
const phase = ref<DirectorPhase | '-'>('-')
const result = shallowRef<BattleResult | null>(null)
const inputs = ref<BattleInput[]>([])
const error = ref<string>('')
const readout = reactive({ t: 0, step: 0, alivePlayer: 0, aliveEnemy: 0, projectiles: 0 })

const start = async (opts: { hold?: boolean } = {}): Promise<void> => {
  error.value = ''
  result.value = null
  inputs.value = []
  try {
    battle.value = createBattle(buildInit())
  } catch (e) {
    error.value = `createBattle threw: ${(e as Error).message}`
    battle.value = null
    return
  }
  hold.value = !!opts.hold
  mode.value = 'battle'
  battleKey.value++
  await nextTick()
}
const restart = (): void => { void start() }
const holdFinal = (): void => { void start({ hold: true }) }
const step = (): void => { paused.value = true; view.value?.stepOnce() }
const walkBack = async (): Promise<void> => {
  await view.value?.walkBack()
  mode.value = 'line'
  portal.value = 'dormant'
}
const toLine = (): void => { mode.value = 'line'; portal.value = 'dormant' }

const onFinished = (r: BattleResult): void => { result.value = r }
const onMeteorCast = (i: BattleInput): void => { inputs.value = [...inputs.value, i] }
const onPickSpeed = (v: 1 | 2): void => { speed.value = v }

let pollId = 0
const poll = (): void => {
  const bt = battle.value
  if (bt) {
    readout.t = Math.round(bt.t * 100) / 100
    readout.step = bt.stepIndex
    readout.alivePlayer = bt.entities.filter((e) => e.side === 'player' && e.alive).length
    readout.aliveEnemy = bt.entities.filter((e) => e.side === 'enemy' && e.alive).length
    readout.projectiles = bt.projectiles.length
  }
}

// ─── Line-view drag preview ─────────────────────────────────────────────────
const dragPreview = reactive<{ on: boolean; family: FamilyId; rank: number; from: string; hover: string; intent: DropIntent }>({
  on: false, family: 'ember', rank: 1, from: 'bench-0', hover: 'line-0', intent: 'place'
})
const applyDrag = (): void => {
  if (!dragPreview.on) { resetDragState(); return }
  dragActive.value = true
  dragUnit.value = { family: dragPreview.family, rank: dragPreview.rank }
  dragFrom.value = dragPreview.from
  hoverDrop.value = dragPreview.hover || null
  hoverIntent.value = dragPreview.hover ? dragPreview.intent : null
}
const busPlace = (i: number): void => emitLegionEvent({ type: 'place', unit: { family: 'ember', rank: 1 }, to: { zone: 'line', index: i } })
const busMerge = (i: number): void => emitLegionEvent({ type: 'merge', result: { family: 'ember', rank: 2 }, at: { zone: 'line', index: i }, discovered: false })

// (pug templates compile as plain JS: keep TS casts out of template expressions)
const onPresetChange = (e: Event): void => applyPreset((e.target as HTMLSelectElement).value)
const onArtToggle = (e: Event): void => setArtOverrides((e.target as HTMLInputElement).checked)

const artKey = computed(() => arenaArtKey(cfg.league, cfg.round > 0 && cfg.round % 5 === 0))

onMounted(() => {
  probeArtOverrides()
  pollId = window.setInterval(poll, 200)
  ;(window as unknown as Record<string, unknown>).__arenaLab = {
    start: (preset?: string) => { if (preset) applyPreset(preset); return start() },
    hold: holdFinal,
    pause: () => { paused.value = true },
    resume: () => { paused.value = false },
    step,
    walkBack,
    setSpeed: (s: number) => { speed.value = s },
    setSize: (s: string) => { sizeId.value = s },
    setMode: (m: 'line' | 'battle') => { mode.value = m },
    drag: (d: Partial<typeof dragPreview>) => { Object.assign(dragPreview, d); applyDrag() },
    state: () => ({ phase: phase.value, intro: view.value?.director.introTime ?? 0, result: result.value, inputs: inputs.value, error: error.value, ...readout, meteor: battle.value?.meteor ?? null }),
    battle: () => battle.value
  }
  if (qs.get('autostart') === '1' && mode.value === 'battle') void start()
})
onUnmounted(() => {
  window.clearInterval(pollId)
  resetDragState()
  delete (window as unknown as Record<string, unknown>).__arenaLab
})
</script>

<template lang="pug">
  div.lab
    div.lab-stage
      div.lab-frame(:style="frameStyle")
        ArenaFilters
        ArenaBackdrop(:art-key="artKey" :portal="portal" :boss="cfg.round % 5 === 0" :boss-silhouette="mode === 'line' && cfg.round % 5 === 0 ? (bossOf() ?? BOSS_ORDER[0]) : null")
        LineView(v-if="mode === 'line'" :line="lineUnits")
        BattleView(
          v-else-if="battle"
          ref="view"
          :key="battleKey"
          :battle="battle"
          :speed="speed"
          :paused="paused"
          :opponent="opponent"
          :factory="createBattle"
          :hold="hold"
          :skip-intro="skipIntro"
          :show-speed="showSpeed"
          :hud="hud"
          @finished="onFinished"
          @portal="portal = $event"
          @phase="phase = $event"
          @pick-speed="onPickSpeed"
          @meteor-cast="onMeteorCast"
        )
      div.lab-readout
        span phase: {{ phase }}
        span t: {{ readout.t }}s
        span step: {{ readout.step }}
        span alive: {{ readout.alivePlayer }} vs {{ readout.aliveEnemy }}
        span proj: {{ readout.projectiles }}
        span(v-if="result") result: {{ result.outcome }} in {{ result.duration.toFixed(1) }}s · hp {{ (result.hpFrac.player * 100).toFixed(0) }}% / {{ (result.hpFrac.enemy * 100).toFixed(0) }}%
        span.lab-error(v-if="error") {{ error }}

    div.lab-panel
      h1 Legion Arena Lab
      div.row
        label Preset
        select(:value="presetId" @change="onPresetChange")
          option(v-for="(p, id) in PRESETS" :key="id" :value="id") {{ p.label }}
      div.row
        label Size
        select(v-model="sizeId")
          option(v-for="(s, id) in SIZES" :key="id" :value="id") {{ s ? s.label : 'Fill' }}
      div.row
        button(@click="restart") ▶ Start / restart
        button(@click="paused = !paused") {{ paused ? 'Resume' : 'Pause' }}
        button(@click="step") Step
        button(@click="holdFinal") Recap hold
        button(@click="walkBack") Walk back
        button(@click="toLine") Line view
      div.row
        label Speed
        button(v-for="s in [0.25, 0.5, 1, 2]" :key="s" :class="{ on: speed === s }" @click="speed = s") {{ s }}×
      div.row
        label
          input(type="checkbox" v-model="skipIntro")
          |  skip intro
        label
          input(type="checkbox" v-model="hud")
          |  HUD
        label
          input(type="checkbox" v-model="showSpeed")
          |  speed toggle
        label
          input(type="checkbox" :checked="artOverridesEnabled" @change="onArtToggle")
          |  painted art
      div.row
        label Seed
        input.num(type="number" v-model.number="cfg.seed")
        label Round
        input.num(type="number" v-model.number="cfg.round")
        label League
        input.num(type="number" min="0" max="7" v-model.number="cfg.league")

      h2 Player line
      div.side
        div.slotrow(v-for="(s, i) in cfg.player.slots" :key="'p' + i")
          span.idx {{ i }}
          select(v-model="s.kind")
            option(value="empty") —
            option(value="fighter") fighter
          template(v-if="s.kind === 'fighter'")
            select(v-model="s.family")
              option(v-for="fam in FAMILY_ORDER" :key="fam" :value="fam") {{ fam }}
            input.num(type="number" min="1" :max="maxRank(s.family)" v-model.number="s.rank")
        div.row
          label power
          input.num(type="number" step="0.05" v-model.number="cfg.player.power")
        div.relics
          label(v-for="r in RELICS" :key="'pr' + r")
            input(type="checkbox" :value="r" v-model="cfg.player.relics")
            |  {{ r }}

      h2 Enemy
      div.row
        label source
        select(v-model="cfg.source")
          option(value="bot") bot
          option(value="ghost") ghost
          option(value="scripted") scripted
          option(value="boss") boss
        label name
        input(v-model="cfg.name")
        label 🏆
        input.num(type="number" v-model.number="cfg.trophies")
      div.side
        div.slotrow(v-for="(s, i) in cfg.enemy.slots" :key="'e' + i")
          span.idx {{ i }}
          select(v-model="s.kind")
            option(value="empty") —
            option(value="fighter") fighter
            option(value="walker") walker
            option(value="boss") boss
          template(v-if="s.kind === 'fighter'")
            select(v-model="s.family")
              option(v-for="fam in FAMILY_ORDER" :key="fam" :value="fam") {{ fam }}
            input.num(type="number" min="1" :max="maxRank(s.family)" v-model.number="s.rank")
            label
              input(type="checkbox" v-model="s.corrupted")
              |  corrupted
          template(v-else-if="s.kind === 'walker'")
            select(v-model="s.walker")
              option(v-for="wk in WALKERS" :key="wk" :value="wk") {{ wk }}
            input.num(type="number" min="1" v-model.number="s.level")
          template(v-else-if="s.kind === 'boss'")
            select(v-model="s.boss")
              option(v-for="bo in BOSS_ORDER" :key="bo" :value="bo") {{ bo }}
            input.num(type="number" min="1" v-model.number="s.level")
        div.row
          label power
          input.num(type="number" step="0.05" v-model.number="cfg.enemy.power")
        div.relics
          label(v-for="r in RELICS" :key="'er' + r")
            input(type="checkbox" :value="r" v-model="cfg.enemy.relics")
            |  {{ r }}

      h2 Line view: drag highlight preview
      div.row
        label
          input(type="checkbox" v-model="dragPreview.on" @change="applyDrag")
          |  dragging
        select(v-model="dragPreview.family" @change="applyDrag")
          option(v-for="fam in FAMILY_ORDER" :key="fam" :value="fam") {{ fam }}
        input.num(type="number" min="1" v-model.number="dragPreview.rank" @change="applyDrag")
      div.row
        label hover
        select(v-model="dragPreview.hover" @change="applyDrag")
          option(value="") (none)
          option(v-for="i in 5" :key="i" :value="'line-' + (i - 1)") line-{{ i - 1 }}
        select(v-model="dragPreview.intent" @change="applyDrag")
          option(v-for="it in ['merge', 'place', 'swap', 'move', 'pact', 'invalid']" :key="it" :value="it") {{ it }}
        label from
        select(v-model="dragPreview.from" @change="applyDrag")
          option(value="bench-0") bench-0
          option(v-for="i in 5" :key="'f' + i" :value="'line-' + (i - 1)") line-{{ i - 1 }}
      div.row
        button(v-for="i in 5" :key="'pl' + i" @click="busPlace(i - 1)") land {{ i - 1 }}
        button(v-for="i in 5" :key="'mg' + i" @click="busMerge(i - 1)") merge {{ i - 1 }}

      h2(v-if="result") Result
      pre(v-if="result") {{ JSON.stringify(result, null, 1) }}
</template>

<style scoped lang="sass">
.lab
  display: flex
  flex-wrap: wrap
  gap: 16px
  padding: 12px
  min-height: 100vh
  background: #0b0f1c
  color: #dfe6f5
  font: 12px/1.4 system-ui, sans-serif
  overflow: auto
  height: 100vh
.lab-stage
  flex: 0 0 auto
  display: flex
  flex-direction: column
  gap: 6px
.lab-frame
  position: relative
  overflow: hidden
  border-radius: 14px
  container-type: size
  isolation: isolate
  touch-action: none
  background: #070a14
  box-shadow: 0 0 0 1px #2a3558, 0 10px 30px rgba(0, 0, 0, 0.6)
  --u: clamp(34px, min(14cqw, 20cqh), 112px)
.lab-readout
  display: flex
  flex-wrap: wrap
  gap: 10px
  font-family: ui-monospace, monospace
  font-size: 11px
  color: #9fb0d0
  max-width: 760px
.lab-error
  color: #ff8a8a
.lab-panel
  flex: 1 1 360px
  min-width: 320px
  max-width: 640px
  h1
    font-size: 16px
    font-weight: 800
    margin: 0 0 8px
  h2
    font-size: 13px
    font-weight: 700
    margin: 12px 0 4px
    color: #ffd23c
.row
  display: flex
  flex-wrap: wrap
  align-items: center
  gap: 6px
  margin: 4px 0
.side
  display: flex
  flex-direction: column
  gap: 3px
.slotrow
  display: flex
  gap: 4px
  align-items: center
.idx
  width: 14px
  color: #7f8fb0
.relics
  display: flex
  flex-wrap: wrap
  gap: 6px
button, select, input
  background: #18203a
  color: #e6ecfa
  border: 1px solid #34426a
  border-radius: 6px
  padding: 3px 7px
  font: inherit
button
  cursor: pointer
button.on
  border-color: #ffd23c
  color: #ffd23c
input.num
  width: 58px
input[type=checkbox]
  padding: 0
pre
  max-height: 260px
  overflow: auto
  background: #10162a
  padding: 6px
  border-radius: 6px
  font-size: 10px
</style>
