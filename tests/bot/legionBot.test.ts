/**
 * The trained bot (/trained-bot): its policy plays whole runs headless.
 *
 *   always on   — the first run's opening rounds: every shop converges to FIGHT,
 *                 every move the policy proposes is legal, the scripted rounds pass.
 *   BOT_EVAL=1  — careers of BOT_RUNS runs over BOT_SEEDS seeds: the bot vs the
 *                 suite's plausible-player policy (tests/legion/core/policy.ts).
 *   BOT_TRAIN=1 — hill-climb the POLICY weights (and the meteor delay) over the
 *                 seeds; prints the best set to freeze in src/game/bot/policy.ts.
 *
 *   BOT_EVAL=1 node "$HOME/.claude/skills/worker-budget/budget.mjs" run -- npx vitest run tests/bot
 */
import { describe, expect, it } from 'vitest'
import { careerScore, playBotRun, playCareer, type BotRunLog } from './harness'
import { playRun } from '../legion/core/policy'
import { defaultProfile } from '@/game/legion/profile'
import { hashSeed } from '@/game/legion/rng'
import { WINS_TO_CROWN } from '@/game/legion/constants'
import { POLICY, type Policy } from '@/game/bot/policy'

const env = (k: string): string | undefined => (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[k]
const SEEDS = Number(env('BOT_SEEDS') ?? 24)
const RUNS = Number(env('BOT_RUNS') ?? 4)
const SEED0 = Number(env('BOT_SEED0') ?? 0)
const seedOf = (i: number): number => 0xb07 + (SEED0 + i) * 7919
/** The suite's setup mutes console.info: write straight to stdout. */
const out = (line: string): void => { (globalThis as { process?: { stdout: { write(s: string): void } } }).process?.stdout.write(line + '\n') }

describe('trained bot — always on', () => {
  it('plays the first run: every shop ends in FIGHT, the scripted rounds 1–2 are won', () => {
    for (let i = 0; i < 3; i++) {
      const log = playBotRun({ seed: seedOf(i), profile: defaultProfile(), maxRounds: 4 })
      expect(log.rounds.length).toBeGreaterThanOrEqual(3)
      expect(log.rounds[0]).toMatchObject({ round: 1, outcome: 'win' })
      expect(log.rounds[1]).toMatchObject({ round: 2, outcome: 'win' })
      for (const r of log.rounds) expect(r.moves).toBeGreaterThan(0)
    }
  }, 120_000)

  it('fields a unit in one move: never a chain of swaps out of the same bench slot', () => {
    for (let i = 0; i < 6; i++) {
      for (const run of playCareer({ seed: seedOf(i), runs: 2 })) {
        for (const r of run.rounds) {
          for (let k = 1; k < r.log.length; k++) {
            const a = r.log[k - 1]!.match(/^move:(bench-\d+)>/)?.[1]
            const b = r.log[k]!.match(/^move:(bench-\d+)>/)?.[1]
            expect(a && a === b ? `${r.round}: ${r.log.join(' ')}` : 'ok').toBe('ok')
          }
        }
      }
    }
  }, 300_000)
})

const summary = (name: string, careers: BotRunLog[][]): number => {
  const runs = careers.flat()
  const crowns = runs.filter((l) => l.run.wins >= WINS_TO_CROWN).length
  const wins = runs.reduce((n, l) => n + l.run.wins, 0) / runs.length
  const score = careers.reduce((n, c) => n + careerScore(c), 0) / careers.length
  out(`[bot] ${name}: ${runs.length} runs · mean wins ${wins.toFixed(2)} · crowns ${crowns} (${Math.round((100 * crowns) / runs.length)} %) · score ${score.toFixed(3)}`)
  return score
}

describe.runIf(env('BOT_EVAL') === '1')('trained bot — evaluation', () => {
  it('beats the plausible-player policy over careers', () => {
    const bot = Array.from({ length: SEEDS }, (_, i) => playCareer({ seed: seedOf(i), runs: RUNS }))
    // Baseline: the same careers played by the test suite's plausible player.
    const base: BotRunLog[][] = Array.from({ length: SEEDS }, (_, i) => {
      let profile = defaultProfile()
      const out: BotRunLog[] = []
      for (let r = 0; r < RUNS; r++) {
        const log = playRun({ seed: hashSeed(seedOf(i), 'run', r), profile })
        out.push({ run: log.run, profile: log.profile, rounds: [] })
        profile = log.profile
      }
      return out
    })
    const sb = summary('bot     ', bot)
    const sp = summary('baseline', base)
    expect(sb).toBeGreaterThan(sp)
  }, 1_800_000)
})

describe.runIf(env('BOT_TRAIN') === '1')('trained bot — training', () => {
  it('hill-climbs the policy weights', () => {
    type Knobs = { policy: Policy; meteorDelay: number }
    const evalK = (k: Knobs): number => {
      let n = 0
      for (let i = 0; i < SEEDS; i++) n += careerScore(playCareer({ seed: seedOf(i), runs: RUNS, policy: k.policy, meteorDelay: k.meteorDelay }))
      return n / SEEDS
    }
    const steps: Record<string, number> = {
      mergeCardShare: 0.15, lean: 0.1, traitStep: 0.1, benchCrowd: 0.03, sellRatio: 0.2,
      relicFromRound: 1, maxRerolls: 1, rerollValue: 0.15, traitSwap: 0.1
    }
    let best: Knobs = { policy: { ...POLICY }, meteorDelay: 0.6 }
    let bestScore = evalK(best)
    out(`[bot-train] start ${bestScore.toFixed(3)}`)
    const iters = Number(env('BOT_ITERS') ?? 3)
    for (let it = 0; it < iters; it++) {
      let improved = false
      for (const [key, step] of Object.entries(steps)) {
        for (const dir of [1, -1]) {
          const v = (best.policy as Record<string, number>)[key]! + dir * step
          if (v < 0) continue
          const cand: Knobs = { ...best, policy: { ...best.policy, [key]: v } }
          const sc = evalK(cand)
          if (sc > bestScore + 1e-9) { best = cand; bestScore = sc; improved = true; out(`[bot-train] ${key}=${v} → ${sc.toFixed(3)}`) ; break }
        }
      }
      for (const d of [0, 0.3, 1.2, 2.5]) {
        const cand: Knobs = { ...best, meteorDelay: d }
        const sc = evalK(cand)
        if (sc > bestScore + 1e-9) { best = cand; bestScore = sc; improved = true; out(`[bot-train] meteorDelay=${d} → ${sc.toFixed(3)}`) }
      }
      if (!improved) break
    }
    out(`[bot-train] BEST ${bestScore.toFixed(3)} ${JSON.stringify(best)}`)
    expect(bestScore).toBeGreaterThan(0)
  }, 3_600_000)
})
