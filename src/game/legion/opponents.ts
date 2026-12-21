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
 *                                    else a seeded bot that plays sharper after
 *                                    3 wins in a row.
 *
 * MERCY (owner 2026-12-20: "the player never runs into a losing streak, even if
 * he plays badly and merges suboptimally"): the round right after ANY loss —
 * bot, ghost-able or boss round alike — is a bot / the boss tuned against the
 * player's actual line so the player wins narrowly (`BANDS.mercy`, the enemy
 * very slightly weaker). The sim is deterministic, so the tuning simulates the
 * very fight; when even the weakest power cannot lose to that line, the enemy
 * thins out (`mercySide`) until it can. Before 2026-12-20 this took two losses
 * in a row (old-balance.md).
 *
 * On top of all that, the difficulty DIRECTOR (`director.ts`, roadmap #19)
 * keeps fights close: a scheduled near-miss loss every 3–4 rounds (a bot even
 * when a ghost could come), trimmed blowout wins and softened crushing losses —
 * on bots, ghosts and the later bosses alike (power only, never the units).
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
import { simulateBattle, type BattleInit } from '@/game/legion/battle'
import { unitPower } from '@/game/legion/stats'
import { createRng } from '@/game/legion/rng'
import { FATE_BAND, FATE_IF_WIN_ABOVE, PLANNED_BAND, SOFTEN_ABOVE, SOFTEN_BAND, TRIM_FLOOR, heatOf, isFateEligible, isPlannedLoss, slackLine, trimCap } from '@/game/legion/director'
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
import type { BattleSideSpec, BattleUnitSpec, LegionProfile, OpponentInfo, RunState } from '@/game/legion/types'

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
export const MERCY_AFTER_LOSSES = 1
export const SHARPEN_AFTER_WINS = 3
/**
 * Regular round-≥6 bots fight with this power (HP × damage) — see
 * `resolveBotOpponent`. It climbs with HEAT (+1 per crowned run, −1 per failed
 * one, director.ts), so every player settles where a crown is a real coin toss:
 * a crowned run makes the next one harder, a failed one eases it.
 * 1.08 → 0.75 on 2026-12-21: the director now plans the losses (rounds 3 and 5, fate), so the base curve
 * only has to beat a line that fell behind — an average line kept losing round 7, 9, 11, 13 on top of them.
 */
export const BOT_POWER_COLD = 0.75
export const BOT_POWER_PER_HEAT = 0.07
export const botPower = (heat: number): number => Math.round((BOT_POWER_COLD + BOT_POWER_PER_HEAT * Math.max(0, heat)) * 1000) / 1000

/** The round after a loss (see the header): never a ghost, always a narrow win. */
export const isMercyRound = (run: Pick<RunState, 'history' | 'showOff'>): boolean => {
  if (run.showOff) return false
  const streak = trailingStreak(run.history)
  return streak.outcome === 'loss' && streak.length >= MERCY_AFTER_LOSSES
}

/** Which enemy unit is the strongest (the boss always; walkers by level). */
const roughStrength = (u: BattleUnitSpec): number =>
  u.kind === 'fighter' ? unitPower({ family: u.family, rank: u.rank }) : u.kind === 'boss' ? 1e9 : 40 * u.level

/**
 * `side` tuned so the player wins narrowly. The fight is simulated exactly; if
 * even the floor power beats the player's line (a very weak line), the enemy's
 * strongest unit leaves and the rest is tuned again, down to a single unit.
 * Deterministic.
 */
export const mercySide = (init: Omit<BattleInit, 'enemy'>, side: BattleSideSpec): BattleSideSpec => {
  let units = side.units.slice()
  for (;;) {
    const tuned = tuneSide(init, { ...side, units }, BANDS.mercy)
    if (simulateBattle({ ...init, enemy: tuned }).outcome === 'win') return tuned
    const alive = units.filter(Boolean).length
    if (alive <= 1) return tuned
    // drop the strongest remaining unit
    let at = -1
    let best = -1
    units.forEach((u, i) => { if (u) { const p = roughStrength(u); if (p > best) { best = p; at = i } } })
    units = units.map((u, i) => (i === at ? null : u))
  }
}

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
  let skill = 0.28 + 0.03 * Math.max(0, run.round - GHOST_FROM_ROUND) + 0.12 * league + (run.runIndex > 1 ? 0.08 : 0)
  const streak = trailingStreak(run.history)
  if (streak.outcome === 'win' && streak.length >= SHARPEN_AFTER_WINS) skill += 0.25
  return Math.max(0.05, Math.min(0.95, Math.round(skill * 100) / 100))
}

/** The bot's seed for a round — distinct from the shop and battle seeds. */
export const opponentSeed = (run: Pick<RunState, 'seed' | 'round'>): number => hashSeed(run.seed, run.round, 'opponent')

/**
 * The director's trim and soften (roadmap #19) on an opponent about to be fought: a win the player would take with
 * more than `trimCap(heat)` of its HP becomes a narrower one — aimed at a seeded 10-point window between
 * TRIM_FLOOR and the cap, so trimmed wins still differ — and a loss the enemy would take with more than SOFTEN_ABOVE
 * of its HP becomes a close loss, unless the player left pads empty with units on the bench. Otherwise untouched.
 */
const directed = (run: RunState, init: Omit<BattleInit, 'enemy'>, o: OpponentInfo, heat: number, soften = true): OpponentInfo => {
  const natural = simulateBattle({ ...init, enemy: o.side })
  const cap = trimCap(heat)
  if (natural.outcome === 'win' && natural.hpFrac.player > cap) {
    const lo = TRIM_FLOOR + createRng(hashSeed(run.seed, run.round, 'trim')).next() * Math.max(0, cap - 0.1 - TRIM_FLOOR)
    return { ...o, side: tuneSide(init, o.side, { want: 'win', hpBand: [lo, lo + 0.1] }), director: 'trim' }
  }
  if (soften && natural.outcome === 'loss' && natural.hpFrac.enemy > SOFTEN_ABOVE && !slackLine(run)) {
    return { ...o, side: tuneSide(init, o.side, { want: 'loss', hpBand: [SOFTEN_BAND[0], SOFTEN_BAND[1]] }), director: 'soften' }
  }
  return o
}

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
  const heat = heatOf(profile)

  if (plan === 'boss') {
    const side = bossSide({ runIndex: run.runIndex, round: run.round, leagueIndex: leagueFor(profile.trophies).index })
    // Every run's first boss (round 5) is a planned near-miss loss (owner 2026-12-21; a boss loss costs no heart).
    if (isPlannedLoss(run)) return { ...bossOpponent(tuneSide(init, side, BANDS.firstBoss)), director: 'planned' }
    if (isMercyRound(run)) return { ...bossOpponent(mercySide(init, side)), director: 'mercy' }
    // Later bosses: close either way — a win trimmed, a loss softened.
    return directed(run, init, bossOpponent(side), heat)
  }

  if (run.showOff) return botOpponent('scripted', seed, tuneSide(init, showOffSide(), BANDS.showOff, true), profile.trophies)

  if (plan === 'scripted') {
    const side = scriptedSide(run.round, seed, families)!
    // The scripted bands already follow a loss with a win (round 3 → 4).
    if (run.round > 3 && isMercyRound(run)) return { ...botOpponent('scripted', seed, mercySide(init, side), profile.trophies), director: 'mercy' }
    const tuned = botOpponent('scripted', seed, tuneSide(init, side, scriptedBand(run.round, r3Variant(run.seed))!), profile.trophies)
    return isPlannedLoss(run) ? { ...tuned, director: 'planned' } : tuned
  }

  const side = botSide({ seed, round: run.round, skill: plan === 'warmup' ? 0.3 : botSkill(run, profile.trophies), families, relicPool })

  // Round 3 of every later run: the planned near-miss loss (owner 2026-12-21), whatever the line.
  if (isPlannedLoss(run)) return { ...botOpponent('bot', seed, tuneSide(init, side, { want: 'loss', hpBand: [PLANNED_BAND[0], PLANNED_BAND[1]] }), profile.trophies), director: 'planned' }

  if (isMercyRound(run)) return { ...botOpponent('bot', seed, mercySide(init, side), profile.trophies), director: 'mercy' }

  // The director's near miss: a player who would win this one comfortably loses it narrowly instead (the enemy
  // keeps 10–20 % HP) — the line was nearly enough, the next shop's merges carry it.
  if (isFateEligible(run, heat)) {
    const natural = simulateBattle({ ...init, enemy: { ...side, power: 1 } })
    if (natural.outcome === 'win' && natural.hpFrac.player >= FATE_IF_WIN_ABOVE) {
      return { ...botOpponent('bot', seed, tuneSide(init, side, { want: 'loss', hpBand: [FATE_BAND[0], FATE_BAND[1]] }), profile.trophies), director: 'fate' }
    }
  }

  if (plan === 'warmup') {
    // A gentle warm-up, but never a walkover: the band's top follows the director's trim cap.
    return botOpponent('bot', seed, tuneSide(init, side, BANDS.warmup), profile.trophies)
  }

  // The campaign's pressure (2026-12-20): with a win after every loss, the
  // regular fights must be able to cost hearts, or every run crowns. The bot
  // fights a notch above its build (`botPower`); the director still trims a
  // blowout and softens a crushing loss.
  return directed(run, init, botOpponent('bot', seed, { ...side, power: (side.power ?? 1) * botPower(heat) }, profile.trophies), heat)
}

/** A round whose ghost could come — unless it may be the director's near miss (always a bot). */
const ghostRound = (run: RunState, profile: LegionProfile): boolean =>
  opponentPlan(run) === 'ghostOrBot' && !!ghostProvider && !isFateEligible(run, heatOf(profile)) && !isMercyRound(run)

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
  if (ghostRound(run, profile)) return { plan, name: null, nameIsKey: false, units: null }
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
  if (ghostRound(run, profile)) {
    const ghost = await fetchGhost({
      round: run.round,
      trophies: profile.trophies,
      wins: run.wins,
      lives: run.lives,
      runIndex: run.runIndex,
      ...(now !== undefined ? { now } : {})
    })
    if (ghost) {
      // A 6-slot ghost (its owner had won a run) against a 5-slot line: it fields 5 too (owner 2026-12-21).
      if (ghost.side.units.length > run.line.length) ghost.side = { ...ghost.side, units: ghost.side.units.slice(0, run.line.length) }
      // Somebody's real army: the units stay theirs, the director may still trim or soften its power.
      // (A mercy round never reaches here: `ghostRound` keeps it a bot.)
      const init = { seed: battleSeed(run), round: run.round, player: playerSide(run) }
      return directed(run, init, ghost, heatOf(profile))
    }
  }
  return resolveBotOpponent(run, profile)
}
