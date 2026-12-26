/**
 * DEV-only scripting seam for the gameplay video pipeline (`tools/preview-video`).
 *
 * LegionScene imports this on mount in DEV builds only, so none of it ships. A
 * scenario reaches the game through `window.__video`:
 *
 *   ready()            the scene is mounted (arena + 8 bench slots)
 *   stage(plan)        put the run at an exact state: round, gold, hearts, bench,
 *                      line, relics, shop offers — the shop phase, nothing moving
 *   drag(from, to, ms) a scripted drag between two `data-drag-src` / `data-drop`
 *                      keys (`shop-0`, `bench-3`, `line-1`, `sell`) — REAL pointer
 *                      events through `useLegionDrag`, so buys, merges, swaps and
 *                      the new-tier reveal are the game's own
 *   tap(key)           a tap on a drag source (a shop card buys, a bench unit lifts)
 *   fight(opponent)    FIGHT with a scripted opponent — the verdict is authored
 *                      (units + `power`), the fight itself is the real sim
 *   closeRecap()       the recap card's Continue
 *   state()            { phase, round, wins, lives, gold, bench, line, outcome }
 *
 * Units are `[family, rank]` pairs (or null for an empty slot).
 */
import { toRaw } from 'vue'
import useLegionRun from '@/use/useLegionRun'
import { emitLegionEvent } from '@/game/legion/events'
import { getActivePauseReasons } from '@/use/useGamePause'
import { beginBattle, canFight } from '@/game/legion/run'
import { unitCost, RELIC_COST } from '@/game/legion/constants'
import { portraitTier, type FamilyId } from '@/game/legion/families'
import type {
  BattleUnitSpec, LegionUnit, OpponentInfo, RelicId, RoundRecord, RunState, ShopOffer
} from '@/game/legion/types'

type UnitPair = [FamilyId, number] | null
type OfferPlan = { unit: [FamilyId, number]; frozen?: boolean } | { relic: RelicId }

export interface StagePlan {
  round?: number
  wins?: number
  lives?: number
  gold?: number
  relics?: RelicId[]
  bench?: UnitPair[]
  line?: UnitPair[]
  offers?: OfferPlan[]
}

export interface OpponentPlan {
  name?: string
  trophies?: number
  /** Enemy line, slot 0 = front. `[family, rank]` fighters, or `{ walker | boss }`. */
  units: (UnitPair | { walker: string; level: number } | { boss: string; level: number })[]
  relics?: RelicId[]
  /** HP and damage multiplier — the dial that decides the verdict. */
  power?: number
}

type Api = ReturnType<typeof useLegionRun> & { __devSetRun?: (s: RunState) => void }
const legion = useLegionRun() as Api

const unitsFrom = (pairs: UnitPair[] | undefined, size: number, uid: { n: number }): (LegionUnit | null)[] =>
  Array.from({ length: size }, (_, i) => {
    const p = pairs?.[i]
    return p ? { family: p[0], rank: p[1], uid: uid.n++ } : null
  })

const stage = (plan: StagePlan): void => {
  const cur = toRaw(legion.run.value) as RunState
  const uid = { n: 1 }
  const wins = plan.wins ?? cur.wins
  const round = plan.round ?? cur.round
  const bench = unitsFrom(plan.bench, cur.bench.length, uid)
  const line = unitsFrom(plan.line, cur.line.length, uid)
  const offers: ShopOffer[] = (plan.offers ?? []).map((o, id) => 'relic' in o
    ? { id, kind: 'relic', relic: o.relic, cost: RELIC_COST, frozen: false, sold: false }
    : { id, kind: 'unit', unit: { family: o.unit[0], rank: o.unit[1] }, cost: unitCost(o.unit[1]), frozen: !!o.frozen, sold: false })
  // A believable past: one won round per win, the rest lost.
  const history: RoundRecord[] = Array.from({ length: Math.max(0, round - 1) }, (_, i) => ({
    round: i + 1,
    outcome: i < wins ? 'win' : 'loss',
    opponent: { source: 'bot', name: '', trophies: 0 },
    lifeLost: i >= wins,
    bossRound: (i + 1) % 5 === 0
  }))
  const next: RunState = {
    ...cur,
    round,
    wins,
    lives: plan.lives ?? cur.lives,
    gold: plan.gold ?? cur.gold,
    phase: 'shop',
    // a staged shop is never the first run's show-off prologue (that one has no shop)
    showOff: false,
    opponent: null,
    battleInputs: [],
    relics: plan.relics ?? cur.relics,
    bench,
    line,
    history,
    nextUid: uid.n,
    shop: { offers: offers.length ? offers : cur.shop.offers, rerolls: 0, adRerollUsed: false }
  }
  legion.__devSetRun?.(next)
}

const specOf = (u: OpponentPlan['units'][number]): BattleUnitSpec | null => {
  if (!u) return null
  if (Array.isArray(u)) return { kind: 'fighter', family: u[0], rank: u[1] }
  if ('walker' in u) return { kind: 'walker', walker: u.walker as never, level: u.level }
  return { kind: 'boss', boss: u.boss as never, level: u.level }
}

const fight = (plan: OpponentPlan): boolean => {
  const cur = toRaw(legion.run.value) as RunState
  if (!canFight(cur)) return false
  const units = plan.units.map(specOf)
  const lead = units.find((u) => u?.kind === 'fighter') as Extract<BattleUnitSpec, { kind: 'fighter' }> | undefined
  const boss = units.find((u) => u?.kind === 'boss') as Extract<BattleUnitSpec, { kind: 'boss' }> | undefined
  const opponent: OpponentInfo = {
    source: 'bot',
    name: plan.name ?? 'Raider',
    trophies: plan.trophies ?? 0,
    side: { units, relics: plan.relics ?? [], power: plan.power ?? 1 },
    banner: boss ? { kind: 'boss', boss: boss.boss } : { kind: 'fighter', tier: lead ? portraitTier(lead.family, lead.rank) : 1 }
  }
  const r = beginBattle(cur, opponent)
  if (!r.ok) return false
  legion.__devSetRun?.(r.state)
  emitLegionEvent({ type: 'fight', round: r.state.round, opponent: 'bot' })
  return true
}

// ─── Pointer scripting ──────────────────────────────────────────────────────

const centre = (el: Element): { x: number; y: number } => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
const find = (key: string, attr: 'data-drag-src' | 'data-drop'): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[${attr}="${key}"]`)

const fire = (target: EventTarget, type: string, x: number, y: number): void => {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'mouse', isPrimary: true,
    button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y
  }))
}

/** Fire and return at once — the motion rides the page's (virtual) rAF. */
const drag = (from: string, to: string, ms = 650): boolean => {
  const src = find(from, 'data-drag-src')
  if (!src) return false
  const a = centre(src)
  fire(src, 'pointerdown', a.x, a.y)
  const t0 = performance.now()
  const step = (): void => {
    const dst = find(to, 'data-drop')
    const b = dst ? centre(dst) : a
    const k = Math.min(1, (performance.now() - t0) / ms)
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
    const x = a.x + (b.x - a.x) * e
    const y = a.y + (b.y - a.y) * e
    if (k < 1) {
      fire(window, 'pointermove', x, y)
      requestAnimationFrame(step)
    } else {
      fire(window, 'pointermove', b.x, b.y)
      fire(window, 'pointerup', b.x, b.y)
    }
  }
  requestAnimationFrame(step)
  return true
}

const tap = (key: string): boolean => {
  const el = find(key, 'data-drag-src') ?? find(key, 'data-drop')
  if (!el) return false
  const p = centre(el)
  fire(el, 'pointerdown', p.x, p.y)
  setTimeout(() => fire(window, 'pointerup', p.x, p.y), 60)
  return true
}

const closeRecap = (): void => legion.closeRecap()

const state = (): Record<string, unknown> => {
  const s = legion.run.value
  const pair = (u: LegionUnit | null): string | null => (u ? `${u.family}${u.rank}` : null)
  return {
    phase: s.phase,
    round: s.round,
    wins: s.wins,
    lives: s.lives,
    gold: s.gold,
    bench: s.bench.map(pair),
    line: s.line.map(pair),
    outcome: legion.lastResult.value?.outcome ?? null,
    last: legion.lastRound.value?.outcome ?? null,
    paused: getActivePauseReasons()
  }
}

// ─── The live fight (the cinematic trailer times its cuts on it) ─────────────

interface SeamBattle {
  t: number
  over: boolean
  result: { outcome?: string } | null
  entities: readonly { side: string; look: unknown; family: string | null; rank: number; hp: number; maxHp: number; alive: boolean; scale: number }[]
  drainEvents: () => { type: string; [k: string]: unknown }[]
}
let live: SeamBattle | null = null
const events: { t: number; type: string; what?: string }[] = []
;(window as unknown as { __videoBattleHook: (b: SeamBattle) => void }).__videoBattleHook = (b) => {
  live = b
  events.length = 0
  const drain = b.drainEvents.bind(b)
  b.drainEvents = () => {
    const out = drain()
    for (const e of out) {
      if (e.type === 'hit' || e.type === 'melee' || e.type === 'shot' || e.type === 'heal' || e.type === 'shield') continue
      const what = (e.family ?? e.relic ?? e.status ?? e.side ?? '') as string
      events.push({ t: Math.round(b.t * 100) / 100, type: e.type, what: what || undefined })
    }
    if (events.length > 400) events.splice(0, events.length - 400)
    return out
  }
}

/** The fight now: sim seconds, each side's living units (boss hp as a share), the events so far. */
const battle = (): Record<string, unknown> | null => {
  const b = live
  if (!b) return null
  const side = (s: string) => b.entities.filter((e) => e.side === s && e.alive)
    .map((e) => `${typeof e.look === 'object' && e.look ? Object.values(e.look as Record<string, unknown>).join(':') : e.family}${e.rank ? e.rank : ''}@${Math.round((e.hp / e.maxHp) * 100)}%`)
  return { t: Math.round(b.t * 100) / 100, over: b.over, outcome: b.result?.outcome ?? null, player: side('player'), enemy: side('enemy'), events: events.slice() }
}

const ready = (): boolean =>
  !!document.querySelector('.legion-arena')
  // all eight slots drawn (locked ones carry no drop key: the bench grows 4 → 6 → 8)
  && document.querySelectorAll('[data-lesson^="bench-"]').length === 8
  && typeof legion.__devSetRun === 'function'

;(window as unknown as { __video: unknown }).__video = { ready, stage, drag, tap, fight, closeRecap, state, battle }
