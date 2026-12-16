/**
 * Who the player fights this round (GDD.md §2, plan §3.2) — the opponent
 * POLICY on top of the side builders in `bots.ts`.
 *
 *   boss round (5, 10, 15 …)       → a MIW boss + escort. Never a ghost. The
 *                                    first run's first boss is tuned to a
 *                                    comfortable win; later bosses are sized
 *                                    by round + league only.
 *   first run, rounds 1–4          → the SCRIPTED rounds (GDD §8), each tuned
 *                                    against the player's ACTUAL line: win,
 *                                    win, near-miss loss, win.
 *   later runs, rounds 1–4         → a bot tuned to a gentle win (warm-up).
 *   round ≥ GHOST_FROM_ROUND       → a real player's GHOST when the ghost
 *                                    service answers within 1.5 s (never
 *                                    tuned — it is somebody's real army),
 *                                    else a seeded bot with a RUBBER BAND:
 *                                    after 2 losses in a row the bot is tuned
 *                                    so the player wins narrowly; after 3 wins
 *                                    in a row the bot plays sharper.
 *
 * The ghost transport is injected (`setGhostProvider`, installed by
 * `useGhosts.installGhostService()`), so this module stays PURE apart from the
 * promise race: no fetch, no DOM, no clock in the decisions. Zero-request
 * builds simply never install a provider and every round is a bot.
 *
 * Every tuned or generated side is a function of (run seed, round, the
 * player's line) — the SAME opponent comes back after a reload, and the battle
 * seed is `hashSeed(run.seed, round, 'battle')` (`run.battleSeed`).
 */
import { GHOST_FROM_ROUND, LINE_SIZE, RELIC_SLOTS, isBossRound } from '@/game/legion/constants'
import { isFamilyId, maxRank } from '@/game/legion/families'
import { leagueFor } from '@/game/legion/leagues'
import { hashSeed } from '@/game/legion/rng'
import { isRelicId } from '@/game/legion/profile'
import { battleSeed, playerSide, trailingStreak } from '@/game/legion/run'
import {
  BANDS,
  bannerFor,
  bossOpponent,
  botName,
  bossSide,
  botOpponent,
  botSide,
  scriptedBand,
  r3Variant,
  scriptedSide,
  showOffSide,
  tuneSide
} from '@/game/legion/bots'
import type { BattleUnitSpec, LegionProfile, OpponentInfo, RunState } from '@/game/legion/types'

// ─── Ghost provider hook ────────────────────────────────────────────────────

export type GhostQuery = {
  round: number
  trophies: number
  wins: number
  lives: number
  runIndex: number
  /** Epoch ms of the FIGHT tap (for the provider's cache / cooldown logic).
   *  Optional; game logic never reads the clock itself. */
  now?: number
}
export type GhostProvider = (q: GhostQuery) => Promise<OpponentInfo | null>

/** How long a FIGHT tap may wait for the ghost service before a bot steps in. */
export const GHOST_TIMEOUT_MS = 1500

let ghostProvider: GhostProvider | null = null

/** Install (or remove, with null) the ghost transport. Idempotent. */
export const setGhostProvider = (p: GhostProvider | null): void => { ghostProvider = p }

/** True when a ghost transport is installed (online builds). */
export const hasGhostProvider = (): boolean => ghostProvider !== null

/**
 * Validate what the ghost service returned. A ghost is a real player's line:
 * fighters only (valid family + rank), never corrupted, never tuned (power 1),
 * ≤ LINE_SIZE slots, ≤ RELIC_SLOTS battle relics. Null when unusable.
 */
export const sanitizeGhost = (g: unknown): OpponentInfo | null => {
  if (!g || typeof g !== 'object') return null
  const o = g as Partial<OpponentInfo>
  const side = o.side
  if (!side || !Array.isArray(side.units)) return null
  const units: (BattleUnitSpec | null)[] = side.units.slice(0, LINE_SIZE).map((u) => {
    if (!u || typeof u !== 'object' || u.kind !== 'fighter' || !isFamilyId(u.family)) return null
    const rank = Math.floor(Number(u.rank))
    if (!Number.isFinite(rank) || rank < 1 || rank > maxRank(u.family)) return null
    return { kind: 'fighter', family: u.family, rank }
  })
  if (!units.some(Boolean)) return null
  const relics = (Array.isArray(side.relics) ? side.relics : [])
    .filter((r) => isRelicId(r) && r !== 'soulPact')
    .filter((r, i, a) => a.indexOf(r) === i)
    .slice(0, RELIC_SLOTS)
  const clean = { units, relics, power: 1 }
  return {
    source: 'ghost',
    // A nameless ghost gets a generated commander name (names are never
    // translated; an English placeholder word would be).
    name: typeof o.name === 'string' && o.name.trim()
      ? o.name.trim().slice(0, 32)
      : botName(hashSeed(typeof o.ghostId === 'string' ? o.ghostId : 'ghost', Math.floor(Number(o.trophies) || 0))),
    trophies: Math.max(0, Math.floor(Number(o.trophies) || 0)),
    side: clean,
    ...(typeof o.ghostId === 'string' && o.ghostId ? { ghostId: o.ghostId } : {}),
    banner: bannerFor(clean)
  }
}

/** Ask the provider for a ghost; null on no provider, error, junk or timeout. */
export const fetchGhost = async (q: GhostQuery, timeoutMs = GHOST_TIMEOUT_MS): Promise<OpponentInfo | null> => {
  const provider = ghostProvider
  if (!provider) return null
  const timer: { id?: ReturnType<typeof setTimeout> } = {}
  try {
    const timeout = new Promise<null>((resolve) => { timer.id = setTimeout(() => resolve(null), timeoutMs) })
    const got = await Promise.race([Promise.resolve().then(() => provider(q)).catch(() => null), timeout])
    return sanitizeGhost(got)
  } catch {
    return null
  } finally {
    if (timer.id !== undefined) clearTimeout(timer.id)
  }
}

// ─── Bot policy ─────────────────────────────────────────────────────────────

export type OpponentPlan = 'boss' | 'scripted' | 'warmup' | 'ghostOrBot'

/** Which kind of opponent the current round gets (before any ghost fetch). */
export const opponentPlan = (run: Pick<RunState, 'round' | 'runIndex'>): OpponentPlan => {
  if (isBossRound(run.round)) return 'boss'
  if (run.round < GHOST_FROM_ROUND) return run.runIndex === 1 ? 'scripted' : 'warmup'
  return 'ghostOrBot'
}

/** Rubber-band thresholds (GDD §2 "stakes without cruelty"). */
export const MERCY_AFTER_LOSSES = 2
export const SHARPEN_AFTER_WINS = 3

/**
 * Skill of a round-≥6 bot: grows with the round, the league and experience;
 * sharper after a win streak. 0..0.95.
 *
 * Measured against the policy player (tests/legion/core/fullRun.test.ts):
 * +0.1 skill ≈ −4.5 points of fight win rate, so a league step (+0.12) is a
 * felt ramp — Bronze is the learning league, every promotion is a tougher
 * crowd. The mercy band and the boss rounds keep a bad streak survivable.
 */
export const botSkill = (run: Pick<RunState, 'round' | 'runIndex' | 'history'>, trophies: number): number => {
  const league = leagueFor(trophies).index
  let skill = 0.2 + 0.03 * Math.max(0, run.round - GHOST_FROM_ROUND) + 0.12 * league + (run.runIndex > 1 ? 0.08 : 0)
  const streak = trailingStreak(run.history)
  if (streak.outcome === 'win' && streak.length >= SHARPEN_AFTER_WINS) skill += 0.25
  return Math.max(0.05, Math.min(0.95, Math.round(skill * 100) / 100))
}

/** The bot's seed for a round — distinct from the shop and battle seeds. */
export const opponentSeed = (run: Pick<RunState, 'seed' | 'round'>): number => hashSeed(run.seed, run.round, 'opponent')

/**
 * Every non-ghost opponent, synchronously: boss, scripted, warm-up or a
 * (rubber-banded) bot. Deterministic in (run, profile).
 */
export const resolveBotOpponent = (run: RunState, profile: LegionProfile): OpponentInfo => {
  const seed = opponentSeed(run)
  const init = { seed: battleSeed(run), round: run.round, player: playerSide(run) }
  const families = profile.unlockedFamilies
  const relicPool = profile.unlockedRelics
  const plan = opponentPlan(run)

  if (plan === 'boss') {
    const side = bossSide({ runIndex: run.runIndex, round: run.round, leagueIndex: leagueFor(profile.trophies).index })
    const firstBoss = run.runIndex === 1 && run.round === 5
    return bossOpponent(firstBoss ? tuneSide(init, side, BANDS.firstBoss) : side)
  }

  if (run.showOff) return botOpponent('scripted', seed, tuneSide(init, showOffSide(), BANDS.showOff, true), profile.trophies)

  if (plan === 'scripted') {
    const side = scriptedSide(run.round, seed, families)!
    return botOpponent('scripted', seed, tuneSide(init, side, scriptedBand(run.round, r3Variant(run.seed))!), profile.trophies)
  }

  if (plan === 'warmup') {
    const side = botSide({ seed, round: run.round, skill: 0.3, families, relicPool })
    return botOpponent('bot', seed, tuneSide(init, side, BANDS.warmup), profile.trophies)
  }

  const side = botSide({ seed, round: run.round, skill: botSkill(run, profile.trophies), families, relicPool })
  const streak = trailingStreak(run.history)
  const mercy = streak.outcome === 'loss' && streak.length >= MERCY_AFTER_LOSSES
  return botOpponent('bot', seed, mercy ? tuneSide(init, side, BANDS.mercy) : side, profile.trophies)
}

/**
 * What the SHOP may show of the coming opponent (the rival banner and the
 * legion waiting by the portal), before FIGHT rolls and tunes it.
 *
 * Tuning (`tuneSide`) only scales a side's power, never its units, so the
 * composition and the name are already fixed by (run, profile) — except on a
 * round that may bring a real player's ghost, which is unknown until FIGHT:
 * there `units` and `name` are null (the scene shows a hooded rival).
 */
export interface OpponentPreview {
  plan: OpponentPlan
  /** Commander name, or a boss name i18n key (`nameIsKey`); null = unknown. */
  name: string | null
  nameIsKey: boolean
  units: readonly (BattleUnitSpec | null)[] | null
}

export const previewOpponent = (run: RunState, profile: LegionProfile): OpponentPreview => {
  const plan = opponentPlan(run)
  if (plan === 'ghostOrBot' && ghostProvider) return { plan, name: null, nameIsKey: false, units: null }
  const seed = opponentSeed(run)
  const families = profile.unlockedFamilies
  const relicPool = profile.unlockedRelics
  let o: OpponentInfo
  if (plan === 'boss') {
    o = bossOpponent(bossSide({ runIndex: run.runIndex, round: run.round, leagueIndex: leagueFor(profile.trophies).index }))
  } else if (run.showOff) {
    o = botOpponent('scripted', seed, showOffSide(), profile.trophies)
  } else if (plan === 'scripted') {
    o = botOpponent('scripted', seed, scriptedSide(run.round, seed, families)!, profile.trophies)
  } else {
    const skill = plan === 'warmup' ? 0.3 : botSkill(run, profile.trophies)
    o = botOpponent('bot', seed, botSide({ seed, round: run.round, skill, families, relicPool }), profile.trophies)
  }
  return { plan, name: o.name, nameIsKey: !!o.nameIsKey, units: o.side.units }
}

/**
 * Roll the opponent of the current round. Ghosts only from GHOST_FROM_ROUND,
 * never on boss rounds, never tuned; a missing / slow / broken ghost service
 * falls back to a bot within GHOST_TIMEOUT_MS.
 *
 * @param now epoch ms of the FIGHT tap — forwarded to the ghost provider only.
 */
export const resolveOpponent = async (run: RunState, profile: LegionProfile, now?: number): Promise<OpponentInfo> => {
  if (opponentPlan(run) === 'ghostOrBot' && ghostProvider) {
    const ghost = await fetchGhost({
      round: run.round,
      trophies: profile.trophies,
      wins: run.wins,
      lives: run.lives,
      runIndex: run.runIndex,
      ...(now !== undefined ? { now } : {})
    })
    if (ghost) return ghost
  }
  return resolveBotOpponent(run, profile)
}
