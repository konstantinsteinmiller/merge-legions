/**
 * ─── Ghost wire format + validation ─────────────────────────────────────────
 *
 * PURE: no D1, no Request, no Worker globals — so the same code runs in the
 * Worker, in Vitest (the route suites) and in the client parity test that pins
 * the signing strings the browser computes against the ones checked here.
 *
 * It imports the game's OWN contract modules (`@/game/legion/*`, resolved by
 * the `[alias]` in wrangler.toml and by `worker/tsconfig.json`), so a family,
 * a rank or a relic the game does not have is refused here without anybody
 * having to remember to update a second list.
 *
 * TRUST NOTHING. The client builds these payloads from state that is valid by
 * construction, which is exactly why a payload that is NOT valid is a hand-rolled
 * request and is refused outright rather than repaired.
 */
import { isFamilyId, maxRank, type FamilyId } from '@/game/legion/families'
import { BATTLE_HZ, BATTLE_MAX_SECS, LINE_SIZE, RELIC_SLOTS, START_LIVES, WINS_TO_CROWN } from '@/game/legion/constants'
import { BATTLE_RELICS } from '@/game/legion/relics'
import type { BattleInput, BattleOutcome, BattleSideSpec, RelicId } from '@/game/legion/types'

export interface GhostUnit { family: FamilyId; rank: number }
/** A battle line as it travels and is stored: slot-indexed (0 = front). */
export interface GhostLine { units: (GhostUnit | null)[]; relics: RelicId[] }

/**
 * Bounds — each one a statement about the absurd, not about the legitimate
 * (a false reject silently loses somebody's line, which is worse than admitting
 * an outlier into a pool of decorations).
 */
/** A run ends at WINS_TO_CROWN wins or 0 hearts, but draws cost nothing, so the
 *  round count has no hard ceiling in the rules. 99 is far past any real run. */
export const MAX_GHOST_ROUND = 99
/** ≤ 15 trophies per ~15-min run → ~1 500 a day of unbroken play → ~550 000 a
 *  year. A million is a fabricated request by any reading. */
export const MAX_TROPHIES = 1_000_000
/** Hearts at fight time: START_LIVES, never above it (a second chance refills
 *  one heart at zero). Generous headroom for a rules change. */
export const MAX_LIVES = START_LIVES * 2
/** A battle hard-stops at BATTLE_MAX_SECS; an input past it cannot exist. */
export const MAX_INPUT_STEP = BATTLE_MAX_SECS * BATTLE_HZ + BATTLE_HZ
/** Meteor is the only activatable relic and it casts once; a few for headroom. */
export const MAX_INPUTS = 8

const GHOST_RELICS: ReadonlySet<string> = new Set<string>(BATTLE_RELICS)

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

/** `undefined` = invalid; `null` = an empty slot. */
export const parseUnit = (raw: unknown): GhostUnit | null | undefined => {
  if (raw === null) return null
  if (!raw || typeof raw !== 'object') return undefined
  const { family, rank } = raw as { family?: unknown; rank?: unknown }
  if (!isFamilyId(family)) return undefined
  if (!isInt(rank, 1, maxRank(family))) return undefined
  return { family, rank }
}

/**
 * A line: 1..LINE_SIZE slots (at least one unit), 0..RELIC_SLOTS battle relics.
 * The Soul Pact is shop-only — it never reaches a battle, so a line carrying it
 * was not built by the game.
 */
export const parseLine = (units: unknown, relics: unknown): GhostLine | null => {
  if (!Array.isArray(units) || units.length < 1 || units.length > LINE_SIZE) return null
  const outUnits: (GhostUnit | null)[] = []
  for (const u of units) {
    const parsed = parseUnit(u)
    if (parsed === undefined) return null
    outUnits.push(parsed)
  }
  if (!outUnits.some((u) => u !== null)) return null

  const rawRelics = relics === undefined ? [] : relics
  if (!Array.isArray(rawRelics) || rawRelics.length > RELIC_SLOTS) return null
  const outRelics: RelicId[] = []
  for (const r of rawRelics) {
    if (typeof r !== 'string' || !GHOST_RELICS.has(r)) return null
    outRelics.push(r as RelicId)
  }
  return { units: outUnits, relics: outRelics }
}

/**
 * The canonical text of a line: `ember3,-,frost1,-,-|meteor,heal`.
 *
 * Used three ways: it is what the D1 row stores (compact, ~40 bytes), it is the
 * part of every signed message that describes a line, and — with trailing
 * empty slots trimmed — it is how two lines are compared for equality.
 * Family ids are lowercase letters and ranks digits, so the format needs no
 * escaping.
 */
export const lineCode = (line: GhostLine): string =>
  `${line.units.map((u) => (u ? `${u.family}${u.rank}` : '-')).join(',')}|${line.relics.join(',')}`

/** `lineCode` with trailing empty slots dropped — equality, not storage. */
export const lineKey = (line: GhostLine): string => {
  let end = line.units.length
  while (end > 0 && line.units[end - 1] === null) end--
  return lineCode({ units: line.units.slice(0, end), relics: line.relics })
}

/** Inverse of `lineCode`, re-validated: the column is ours, but a row written
 *  by an older Worker must still not be able to crash the sampler. */
export const parseLineCode = (code: unknown): GhostLine | null => {
  if (typeof code !== 'string' || code.length > 200) return null
  const bar = code.indexOf('|')
  if (bar < 0) return null
  const unitPart = code.slice(0, bar)
  const relicPart = code.slice(bar + 1)
  const units: unknown[] = unitPart.split(',').map((tok) => {
    if (tok === '-') return null
    const m = /^([a-z]+)(\d{1,2})$/.exec(tok)
    return m ? { family: m[1], rank: Number(m[2]) } : 'invalid'
  })
  const relics = relicPart === '' ? [] : relicPart.split(',')
  return parseLine(units, relics)
}

/**
 * A `BattleSideSpec` (what the client's `battleInit` holds) → a line, or null
 * when it is not a real player's side: fighters only, never corrupted (that is
 * the bots' look), and no power knob (`power` is 1 for real players).
 */
export const sideToLine = (raw: unknown): GhostLine | null => {
  if (!raw || typeof raw !== 'object') return null
  const side = raw as { units?: unknown; relics?: unknown; power?: unknown }
  if (side.power !== undefined && side.power !== 1) return null
  if (!Array.isArray(side.units)) return null
  const units: unknown[] = []
  for (const u of side.units) {
    if (u === null) { units.push(null); continue }
    if (!u || typeof u !== 'object') return null
    const spec = u as { kind?: unknown; family?: unknown; rank?: unknown; corrupted?: unknown }
    if (spec.kind !== 'fighter' || spec.corrupted === true) return null
    units.push({ family: spec.family, rank: spec.rank })
  }
  return parseLine(units, side.relics ?? [])
}

/** A line → the side spec the battle sim takes. Slot positions and the array
 *  length are kept exactly — the re-simulation must see what the client saw. */
export const lineToSide = (line: GhostLine): BattleSideSpec => ({
  units: line.units.map((u) => (u ? { kind: 'fighter' as const, family: u.family, rank: u.rank } : null)),
  relics: [...line.relics]
})

export const parseOutcome = (v: unknown): BattleOutcome | null =>
  v === 'win' || v === 'loss' || v === 'draw' ? v : null

/** Recorded meteor taps. Anything else in the array is not from the game. */
export const parseInputs = (raw: unknown): BattleInput[] | null => {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw) || raw.length > MAX_INPUTS) return null
  const out: BattleInput[] = []
  for (const i of raw) {
    if (!i || typeof i !== 'object') return null
    const { step, action } = i as { step?: unknown; action?: unknown }
    if (action !== 'meteor' || !isInt(step, 0, MAX_INPUT_STEP)) return null
    out.push({ step, action })
  }
  return out
}

/** Public ghost id: `<row id>.<slot version>`. The version changes every time
 *  the slot is recycled, so a stale id can never credit the slot's new owner. */
export const formatGhostId = (rowId: number, ver: number): string => `${rowId}.${ver}`
export const parseGhostId = (raw: unknown): { rowId: number; ver: number } | null => {
  if (typeof raw !== 'string') return null
  const m = /^(\d{1,15})\.(\d{1,10})$/.exec(raw)
  if (!m) return null
  const rowId = Number(m[1])
  const ver = Number(m[2])
  return Number.isSafeInteger(rowId) && rowId > 0 && Number.isSafeInteger(ver) ? { rowId, ver } : null
}

// ─── Payloads ───────────────────────────────────────────────────────────────

/**
 * The line as it is STORED and served: each relic once. The client's
 * `opponents.sanitizeGhost` drops duplicate relics from every ghost it is
 * handed, so the side a reporter fought — and later sends back for the
 * re-simulation — never carries one; storing a duplicate would make every
 * honest report of that ghost a `409 line mismatch`.
 */
export const storedLine = (line: GhostLine): GhostLine => ({
  units: line.units,
  relics: line.relics.filter((r, i, a) => a.indexOf(r) === i)
})

export interface GhostPost {
  id: string
  name: unknown
  round: number
  trophies: number
  wins: number
  lives: number
  /** Exactly as sent — the signature covers THIS. Store `storedLine(line)`. */
  line: GhostLine
  sig: unknown
}

/** `POST /ghosts` body, or the reason it was refused. `id` is validated by the
 *  caller (shared rule with the leaderboard). */
export const parseGhostPost = (b: Record<string, unknown>): GhostPost | string => {
  if (!isInt(b.round, 1, MAX_GHOST_ROUND)) return 'bad round'
  if (!isInt(b.trophies, 0, MAX_TROPHIES)) return 'bad trophies'
  if (!isInt(b.wins, 0, WINS_TO_CROWN)) return 'bad wins'
  if (!isInt(b.lives, 0, MAX_LIVES)) return 'bad lives'
  const line = parseLine(b.units, b.relics)
  if (!line) return 'bad line'
  return {
    id: String(b.id),
    name: b.name,
    round: b.round,
    trophies: b.trophies,
    wins: b.wins,
    lives: b.lives,
    line,
    sig: b.sig
  }
}

export interface GhostResultReport {
  id: string
  ghost: { rowId: number; ver: number }
  ghostId: string
  outcome: BattleOutcome
  seed: number
  round: number
  player: GhostLine
  enemy: GhostLine
  /** The sides exactly as the client simulated them (validated). */
  playerSide: BattleSideSpec
  enemySide: BattleSideSpec
  inputs: BattleInput[]
  sig: unknown
}

export const parseResultReport = (b: Record<string, unknown>): GhostResultReport | string => {
  const ghost = parseGhostId(b.ghost)
  if (!ghost) return 'bad ghost'
  const outcome = parseOutcome(b.outcome)
  if (!outcome) return 'bad outcome'
  if (!isInt(b.seed, 0, 0xffffffff)) return 'bad seed'
  if (!isInt(b.round, 1, MAX_GHOST_ROUND)) return 'bad round'
  const player = sideToLine(b.player)
  if (!player) return 'bad player'
  const enemy = sideToLine(b.enemy)
  if (!enemy) return 'bad enemy'
  const inputs = parseInputs(b.inputs)
  if (!inputs) return 'bad inputs'
  return {
    id: String(b.id),
    ghost,
    ghostId: String(b.ghost),
    outcome,
    seed: b.seed,
    round: b.round,
    player,
    enemy,
    playerSide: lineToSide(player),
    enemySide: lineToSide(enemy),
    inputs,
    sig: b.sig
  }
}

// ─── Signed messages ────────────────────────────────────────────────────────
//
// The client (`src/use/useGhosts.ts`) builds the same three strings; the parity
// suite in `tests/legion/ghost/` pins them against each other. Every field that
// changes what the server stores or credits is inside the message.

export const postSigMessage = (p: Pick<GhostPost, 'id' | 'round' | 'trophies' | 'wins' | 'lives' | 'line'>): string =>
  `ghost|${p.id}|${p.round}|${p.trophies}|${p.wins}|${p.lives}|${lineCode(p.line)}`

export const resultSigMessage = (
  r: Pick<GhostResultReport, 'id' | 'ghostId' | 'outcome' | 'seed' | 'round' | 'player'>
): string => `result|${r.id}|${r.ghostId}|${r.outcome}|${r.seed}|${r.round}|${lineCode(r.player)}`

export const garrisonSigMessage = (id: string): string => `garrison|${id}`
