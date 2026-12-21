/**
 * Gameplay events for Poki's playtests and the Player Fit test (roadmap #Analytics-1). Pure: it is handed an `emit`.
 *
 * Poki takes three LABELS, no numbers, so every number is bucketed; a `level … start` is followed by exactly one
 * `complete` or `fail`. A level is a ROUND, `R01`, `R02` …, always the `what` so a dashboard can slice by round.
 * The SDK posts to the parent page, so whatever is sent while the tab closes usually dies with it (Volt Ball, 0.6.1):
 * the position is therefore sent LIVE (`at`), and the last one a session sent is where it ended.
 *
 *   session  / start / desktop|touch · session / first / yes|no
 *   level    / R03 / start | complete (round won) | fail (lost, drawn, or quit)
 *            (R00 = the first run's show-off prologue, before round 1 — 2026-12-15)
 *   reach    / R03 / first            first time this session (the highest = how far it got)
 *   at       / R03 / shop|battle|recap    every change of position (the quit point)
 *   played   / s15|s30|s45|m1|m2|m3|m5|m8|m10|m15 / R03     ACTIVE session play passed that mark
 *   first_input / R03 / i0|i1|i2|i4|i8|never     seconds from the round opening to the first press
 *   prep     / R03 / s…               active seconds in the shop before FIGHT
 *   time     / R03 / s0|s15|s30|s60|s120|s240|s480       active seconds in the round
 *   gold     / R03 / c0 … c100        share of the round's gold spent at FIGHT
 *   hp       / R03 / p0 … p100        the player's army HP left when the fight ended
 *   death    / R03 / loss|draw|boss   a heart lost · revive / R03 / forgiven|chance
 *   blocked  / R03 / gold|full        a purchase refused (once per round)
 *   idle     / R03 / shop|recap       10 s without a press (once per round and place)
 *   stuck    / R03 / shop             60 s of shop without pressing FIGHT
 *   lesson   / <id> / shown|done
 *   intro    / start / story|replay · intro / skip / button|key · intro / end / done|skipped
 *   buy      / R02 / button|tap|drag  how the round's FIRST unit was bought (once per round)
 *   ab_r3    / R03 … R10 / loss|win   the first run's round-3 A/B: each round reached, per variant
 *   run      / R09 / crowned|out      the run ended in that round
 *   leave    / R03 / <place> · leave_as / idle|active / R03      tab hidden
 *   quit     / R03 / <place> · quit_as / idle|active / R03 · summary / maxlevel|deaths|seconds / …    pagehide, best effort
 *   0.6.1 "unsure" experiments (owner 2026-12-21; memory `unsure-061-experiments`), once per round each:
 *   exp_recap   / R02 / auto|tap             a round 1–4 victory screen went on by its 5 s fill, or a tap
 *   exp_reroll  / R02 / empty|timed|gold|ad  how a first-run round 2–3 reroll was paid (empty = the empty-shop free one)
 *   exp_slot6   / R03 / used|empty           the 6th pad at FIGHT, once it is unlocked
 *   exp_boss    / R03 / step                 the boss stepped out of the rift
 *   exp_fusion  / R06 / <fusion id>          the fusion silhouette medallion showed
 */
export type Emit = (category: string, what: string, action: string) => void
export type Place = 'shop' | 'battle' | 'recap'

export const lv = (round: number): string => `R${String(round | 0).padStart(2, '0')}`
const bucket = (v: number, edges: number[], labels: string[]): string => {
  const i = edges.findIndex((e) => v < e)
  return labels[i < 0 ? labels.length - 1 : i]!
}
export const timeBucket = (s: number): string => bucket(s, [15, 30, 60, 120, 240, 480], ['s0', 's15', 's30', 's60', 's120', 's240', 's480'])
export const inputBucket = (s: number): string => bucket(s, [1, 2, 4, 8], ['i0', 'i1', 'i2', 'i4', 'i8'])
export const tens = (frac: number): number => Math.round(Math.min(1, Math.max(0, frac)) * 10) * 10

export const MARKS = [
  ...[15, 30, 45].map((s) => ({ at: s, label: `s${s}` })),
  ...[1, 2, 3, 5, 8, 10, 15].map((m) => ({ at: m * 60, label: `m${m}` }))
]
export const IDLE_S = 10
export const STUCK_S = 60

interface Attempt { round: number; t: number; shop: number; real: number; input: boolean }

export class LegionAnalytics {
  private att: Attempt | null = null
  private round = -1 // none yet; 0 = the show-off prologue (R00)
  private place: Place = 'shop'
  private seconds = 0
  private sinceInput = 0
  private deaths = 0
  private maxRound = 0
  private mark = 0
  private closed = false
  private once = new Set<string>()

  constructor (private readonly emit: Emit) {}

  private send (category: string, what: string, action: string): void {
    try { this.emit(category, what, action) } catch { /* measurement is decoration */ }
  }

  private sendOnce (category: string, what: string, action: string, key = ''): void {
    const k = `${category}/${what}/${action}/${key}`
    if (this.once.has(k)) return
    this.once.add(k)
    this.send(category, what, action)
  }

  sessionStart (touch: boolean, first: boolean): void {
    this.send('session', 'start', touch ? 'touch' : 'desktop')
    this.send('session', 'first', first ? 'yes' : 'no')
  }

  /** The player is at `place` of `round`. A shop (or a resumed battle) without an open attempt starts one. */
  at (round: number, place: Place): void {
    const moved = round !== this.round || place !== this.place
    if (place !== 'recap' && this.att?.round !== round) {
      this.end('fail')
      this.round = round
      this.att = { round, t: 0, shop: 0, real: 0, input: false }
      this.send('level', lv(round), 'start')
      this.sendOnce('reach', lv(round), 'first')
      this.maxRound = Math.max(this.maxRound, round)
    }
    this.round = round
    this.place = place
    if (moved || !this.once.has('at')) {
      this.once.add('at')
      this.sinceInput = 0
      this.send('at', lv(round), place)
    }
  }

  /** `dt` seconds of play passed (not paused, not hidden). */
  play (dt: number): void {
    const a = this.att
    this.seconds += dt
    this.sinceInput += dt
    if (a) {
      a.t += dt
      a.real += dt
      if (this.place === 'shop') {
        a.shop += dt
        if (a.shop >= STUCK_S) this.sendOnce('stuck', lv(a.round), 'shop')
      }
    }
    if (this.round < 0) return
    while (this.mark < MARKS.length && this.seconds >= MARKS[this.mark]!.at) this.send('played', MARKS[this.mark++]!.label, lv(this.round))
    // a battle is watched, not played: no press there is not idling
    if (this.place !== 'battle' && this.sinceInput >= IDLE_S) this.sendOnce('idle', lv(this.round), this.place)
  }

  input (): void {
    this.sinceInput = 0
    const a = this.att
    if (!a || a.input) return
    a.input = true
    this.send('first_input', lv(a.round), inputBucket(a.real))
  }

  fight (round: number, goldSpent: number): void {
    this.at(round, 'battle')
    this.send('prep', lv(round), timeBucket(this.att?.shop ?? 0))
    this.send('gold', lv(round), `c${tens(goldSpent)}`)
  }

  battleEnd (round: number, won: boolean, hpLeft: number): void {
    this.send('hp', lv(round), `p${tens(hpLeft)}`)
    this.end(won ? 'complete' : 'fail')
    this.at(round, 'recap')
  }

  death (cause: 'loss' | 'draw' | 'boss'): void {
    this.deaths++
    this.send('death', lv(this.round), cause)
  }

  revive (kind: 'forgiven' | 'chance'): void { this.send('revive', lv(this.round), kind) }
  blocked (reason: 'gold' | 'full'): void { this.sendOnce('blocked', lv(this.round), reason) }
  lesson (id: string, what: 'shown' | 'done'): void { this.sendOnce('lesson', id, what) }
  intro (what: 'start' | 'skip' | 'end', how: string): void { this.send('intro', what, how) }
  /** A/B funnel: a round reached in the tested run, by variant (once per round). */
  abReach (test: string, round: number, variant: string): void { this.sendOnce(`ab_${test}`, lv(round), variant) }
  /** How the round's first unit was bought: once per round. */
  buy (round: number, via: 'button' | 'tap' | 'drag'): void {
    const k = `buy-first/${round}`
    if (this.once.has(k)) return
    this.once.add(k)
    this.send('buy', lv(round), via)
  }
  runEnd (crowned: boolean): void { this.send('run', lv(this.round), crowned ? 'crowned' : 'out') }

  private mood (): 'idle' | 'active' { return this.sinceInput >= IDLE_S ? 'idle' : 'active' }

  /** The tab went to the background (the player may come back). */
  leave (): void {
    if (this.round < 0) return
    this.send('leave', lv(this.round), this.place)
    this.send('leave_as', this.mood(), lv(this.round))
  }

  private expSent = new Set<string>()
  /** A 0.6.1 experiment's signal (`exp_<name> / R03 / <action>`), once per round, name and action. */
  experiment (name: string, round: number, action: string): void {
    const key = `${name}:${round}:${action}`
    if (this.expSent.has(key)) return
    this.expSent.add(key)
    this.send(`exp_${name}`, lv(round), action)
  }

  /** The page is closing: once. */
  quit (): void {
    if (this.closed || this.round < 0) return
    this.closed = true
    this.send('quit', lv(this.round), this.place)
    this.send('quit_as', this.mood(), lv(this.round))
    this.end('fail')
    this.send('summary', 'maxlevel', lv(this.maxRound))
    this.send('summary', 'deaths', this.deaths > 20 ? 'n20+' : `n${this.deaths}`)
    this.send('summary', 'seconds', timeBucket(this.seconds))
  }

  private end (kind: 'complete' | 'fail'): void {
    const a = this.att
    if (!a) return
    this.att = null
    if (!a.input) this.send('first_input', lv(a.round), 'never')
    this.send('time', lv(a.round), timeBucket(a.t))
    this.send('level', lv(a.round), kind)
  }
}
