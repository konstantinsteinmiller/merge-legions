/**
 * Relics (GDD.md §5) — MIW's eight shipped skill icons, reborn as run items.
 * A side carries up to RELIC_SLOTS of them into every battle; the sim applies
 * the numbers below. Soul Pact is the exception: a SHOP-ONLY instant the run
 * model resolves (drop it on a unit), it never reaches the battle.
 *
 * Meteor is the one relic the player can TRIGGER mid-fight: its button charges
 * at `readyAt`, and it auto-casts at `autoAt` if the player never taps — so
 * owning it is never a trap for a player who doesn't notice the button. The
 * enemy's meteor auto-casts at a seed-jittered moment in [enemyAutoMin, enemyAutoMax].
 *
 * Sizing rule (balance sims): no single relic may swing an equal-rank matchup
 * by more than ≈ 25 % win rate — each is a nudge you feel, not a purchase that
 * decides the run.
 *
 * Copy: `legionData.relics.<id>.name` / `.desc` in en.ts. PURE.
 */
import type { RelicId } from '@/game/legion/types'
import type { ArtKey } from '@/game/artCatalogue'

export interface RelicDef {
  id: RelicId
  artKey: ArtKey
  /** The player can fire it mid-battle (only the meteor). */
  activatable: boolean
  /** Resolved in the shop, never carried into battle (only the soul pact). */
  shopOnly: boolean
}

export const ALL_RELICS: readonly RelicId[] = [
  'meteor', 'heal', 'reviveGuard', 'shieldCrest', 'warcry', 'legionCall', 'executionersMark', 'soulPact'
]

export const RELIC_DEFS: Readonly<Record<RelicId, RelicDef>> = {
  meteor: { id: 'meteor', artKey: 'meteor-button', activatable: true, shopOnly: false },
  heal: { id: 'heal', artKey: 'spell-heal', activatable: false, shopOnly: false },
  reviveGuard: { id: 'reviveGuard', artKey: 'spell-revive', activatable: false, shopOnly: false },
  shieldCrest: { id: 'shieldCrest', artKey: 'spell-defender', activatable: false, shopOnly: false },
  warcry: { id: 'warcry', artKey: 'spell-warcry', activatable: false, shopOnly: false },
  legionCall: { id: 'legionCall', artKey: 'spell-legion', activatable: false, shopOnly: false },
  executionersMark: { id: 'executionersMark', artKey: 'spell-execute', activatable: false, shopOnly: false },
  soulPact: { id: 'soulPact', artKey: 'spell-pact', activatable: false, shopOnly: true }
}

/** Relics that do something inside a battle. */
export const BATTLE_RELICS: readonly RelicId[] = ALL_RELICS.filter((id) => !RELIC_DEFS[id].shopOnly)

export const isRelicId = (v: unknown): v is RelicId =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(RELIC_DEFS, v)

/** The battle numbers of every in-battle relic. */
export const RELIC_NUMBERS = {
  meteor: {
    /** The player's button charges at this sim second… */
    readyAt: 1,
    /** …and the player's salvo auto-casts here if never tapped. */
    autoAt: 6,
    /** The enemy's salvo auto-casts at a seed-jittered second in this range. */
    enemyAutoMin: 3,
    enemyAutoMax: 5,
    /** Meteors per salvo, and the gap between their drops. */
    count: 5,
    interval: 0.16,
    /** A meteor lands this long after its `meteor` event (the renderer's fall). */
    fallSecs: 0.25,
    /** Blast radius of each impact (arena units). */
    radius: 14, // 11 before units kept a personal space (2026-12-20)
    /** The salvo's total damage = this many seconds of the caster line's DPS, split over the meteors. */
    dmgSecs: 0.8
  },
  heal: {
    /** The first time any ally drops below this HP fraction… */
    threshold: 0.5,
    /** …every ally heals this fraction of its max HP. */
    healFrac: 0.2
  },
  reviveGuard: {
    /** The first ally to fall rises again at this fraction of its max HP. */
    hpFrac: 0.2
  },
  shieldCrest: {
    /** The front unit taunts all battle and starts with this shield (fraction of its max HP). */
    shieldFrac: 0.18
  },
  warcry: {
    /** The roar goes up the moment the line first strikes (never wasted on the
     *  walk in), or at `latestAt` s if nobody has swung by then… */
    latestAt: 3,
    /** …and the whole line hits this much harder for `secs`. */
    dmgBonus: 0.2,
    secs: 3
  },
  legionCall: {
    at: 5,
    count: 3,
    /** Spectral warriors fight at this fraction of a real unit's HP and damage. */
    hpFrac: 0.22,
    dmgFrac: 0.22
  },
  executionersMark: {
    /** The enemy's strongest unit takes this much more damage… */
    dmgTaken: 1.1,
    /** …and is executed below this HP fraction. */
    executeBelow: 0.12
  }
} as const
