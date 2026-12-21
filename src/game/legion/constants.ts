/**
 * Merge Legions — the numbers that shape a run (GDD.md §4). Tunable, but every
 * module reads them from HERE so the shop, the UI, the lessons and the balance
 * sims can never disagree. PURE.
 */

/** Bench: a 2×4 merge grid (MIW's grid, shrunk). */
export const BENCH_COLS = 4
export const BENCH_ROWS = 2
export const BENCH_SIZE = BENCH_COLS * BENCH_ROWS
/** Battle line: 5 slots, index 0 is the FRONT (closest to the enemy). */
/**
 * Line slots: 6 at most (owner 2026-12-21: two straight rows of 3). A run opens with `LINE_BASE`
 * (5) — the 6th slot is drawn padlocked — and with all 6 once the profile has won a run (a
 * crown): the winner gets a bigger army to try things with. The run's own `line.length` is the
 * truth (`lineSlotsFor`); bots and the scripted opponents keep to `LINE_BASE`.
 */
export const LINE_SIZE = 6
export const LINE_BASE = 5
/** Line slots a NEW run gets for a profile with `crowns` won runs. */
export const lineSlotsFor = (crowns: number): number => (crowns > 0 ? LINE_SIZE : LINE_BASE)
/** Relic strip. */
export const RELIC_SLOTS = 3

/**
 * The shop economy (owner 2026-12-20: "all units cost 3 gold and that makes the
 * shop unsatisfying … the player only gets 5 gold in the first rounds, the units
 * cost 1 gold per tier-1 unit and the income rises over the run"). The previous
 * flat 10 gold / 3 a unit is in old-balance.md.
 *
 * INCOME: `goldForRound(round)` is ADDED at the start of every shop phase — 5 in
 * rounds 1–2, then one more every round up to `INCOME_MAX`. Unspent gold carries
 * over (owner 2026-12-20: "the player can't save up for better tiers later"), so
 * skipping a weak shop to buy a rank-4 next round is a real plan.
 * Measured against the old economy (bots at skill 0.5, rounds 1–22): army power
 * per round within about −15 % … +10 % of the flat 10-gold economy it replaced.
 *
 * PRICE: a unit costs 1 gold per rank-1 unit it is made of — exactly the merge
 * rule (a rank-3 is four rank-1s merged): 1, 2, 4, 8, 16. Every rank is then
 * worth its price, so the shop is a choice (complete a cheap merge, start a new
 * family, or spend the round on one big card) instead of "always the top card".
 */
// 5 → 3 on 2026-12-21 (owner: "the game got too easy with the 1 coin per low tier rebalance"): three T1s a
// shop in rounds 1–2, so a fast merge to rank 3 is no longer free.
export const INCOME_START = 3
export const INCOME_FLAT_ROUNDS = 2
export const INCOME_MAX = 30
export const goldForRound = (round: number): number =>
  Math.min(INCOME_MAX, INCOME_START + Math.max(0, Math.floor(round) - INCOME_FLAT_ROUNDS))
/** What a shop card of this rank costs. */
export const unitCost = (rank: number): number => 2 ** (Math.max(1, Math.min(10, Math.floor(rank))) - 1)
/** The cheapest unit card (a rank-1). */
export const MIN_UNIT_COST = 1
export const RELIC_COST = 5
export const REROLL_COST = 1
/** Every this many rounds the shop's first reroll is free (owner 2026-12-19: "a free
 *  rotation every 5 rounds, won or lost" — rounds 5, 10, 15 …, the boss shops). */
export const FREE_REROLL_EVERY = 5
export const freeRerollRound = (round: number): boolean => round > 0 && round % FREE_REROLL_EVERY === 0
/** Selling refunds `rank` gold (a rank-1 unit sells for 1). */
export const sellValue = (rank: number): number => Math.max(1, Math.floor(rank))

/** Hearts at the start of a run, and wins that earn the crown. */
export const START_LIVES = 5
export const WINS_TO_CROWN = 10

/** Rounds fought against PvE bosses — a win grants a relic, a loss costs no life. */
export const isBossRound = (round: number): boolean => round > 0 && round % 5 === 0
/** Rounds 1-4 of every run are bots (scripted on the first run). Real ghosts
 *  may appear from this round on (boss rounds excepted). */
export const GHOST_FROM_ROUND = 6

/** Unit offers per shop by round (relic offer is extra, see RELIC_OFFER_FROM_ROUND). */
export const unitOffersForRound = (round: number): number => (round <= 2 ? 3 : round <= 6 ? 4 : 5)
/** First round a relic offer can appear (needs the `relics` feature revealed). */
export const RELIC_OFFER_FROM_ROUND = 3

/** Highest unit rank the shop may offer in a round — the "Recruits ladder". */
export const maxOfferRank = (round: number): number =>
  round <= 2 ? 1 : round <= 4 ? 2 : round <= 7 ? 3 : round <= 10 ? 4 : 5

/**
 * Front and back rows of the line. Slots 0–2 are the FRONT row (0 its
 * centre, 1 and 2 its flanks), slots 3–5 the BACK row (5 only once unlocked). A line whose front row
 * is empty fights with its back row as the front row (at the start, and again
 * the moment its last front-row unit falls). A boss always stands in front.
 *
 *   front row : +20 % health
 *   back row  : +20 % damage, takes 25 % more damage
 *   flanks    : +10 % damage against the enemy's front-row centre unit
 */
export const ROWS = {
  frontSlots: 3,
  centreSlot: 0,
  frontHpMul: 1.2,
  backDmgMul: 1.2,
  backTakenMul: 1.25,
  flankVsCentreMul: 1.1
} as const
/** Is this line slot in the front row (before the empty-front rule)? */
export const isFrontSlot = (slot: number): boolean => slot < ROWS.frontSlots

/** Battle: logic runs at a fixed 30 Hz; a fight hard-stops at BATTLE_MAX_SECS. */
export const BATTLE_HZ = 30
/** From here on every hit is amplified (sudden death) so no fight stalls. */
export const SUDDEN_DEATH_AT = 30
export const BATTLE_MAX_SECS = 45
