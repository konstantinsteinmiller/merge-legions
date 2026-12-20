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
export const LINE_SIZE = 5
/** Relic strip. */
export const RELIC_SLOTS = 3

/** Gold handed out at the start of every shop phase. Unspent gold does NOT carry over. */
export const GOLD_PER_ROUND = 10
export const UNIT_COST = 3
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
 * Front and back rows of the 5-slot line. Slots 0–2 are the FRONT row (0 its
 * centre, 1 and 2 its flanks), slots 3–4 the BACK row. A line whose front row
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
