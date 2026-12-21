/**
 * Shared contract types for Merge Legions (GDD.md, game-implementation-plan.md §2).
 *
 * Every module of the game — the pure run model, the deterministic battle sim,
 * the Vue scene, the lesson layer, the meta systems and the ghost Worker — talks
 * in these types. PURE: type-only imports, no runtime code with side effects.
 *
 * Changing a shape here is a cross-team change: update GDD.md / the plan and
 * every consumer in the same commit.
 */
import type { FamilyId } from '@/game/legion/families'
import type { ElementKind } from '@/game/ingredients'

export type { FamilyId } from '@/game/legion/families'

// ─── Units ──────────────────────────────────────────────────────────────────

/** A unit's identity: family + rank (1-based form index inside the family). */
export interface UnitRef {
  family: FamilyId
  rank: number
}

/** A unit the player owns (bench or line). `uid` is unique within a run. */
export interface LegionUnit extends UnitRef {
  uid: number
}

/** Where an owned unit sits. Bench has BENCH_SIZE slots, line has LINE_SIZE (0 = front). */
export type UnitLoc = { zone: 'bench'; index: number } | { zone: 'line'; index: number }

// ─── Relics ─────────────────────────────────────────────────────────────────

/** The eight shipped skill icons, reborn as relics (GDD.md §5). */
export type RelicId =
  | 'meteor'           // opening salvo — the one relic the player can TRIGGER mid-fight
  | 'heal'             // first time an ally drops below 50%: heal every ally
  | 'reviveGuard'      // the first ally death revives at half health
  | 'shieldCrest'      // the front unit taunts and starts shielded
  | 'warcry'           // +60% damage for the first 8 s
  | 'legionCall'       // 3 spectral rank-1 units join at 5 s
  | 'executionersMark' // the enemy's strongest unit is executed below 12%
  | 'soulPact'         // SHOP-ONLY instant: drop on a unit, your weakest other unit becomes its copy

// ─── Shop ───────────────────────────────────────────────────────────────────

export interface ShopOffer {
  /** Stable within the shop roll; survives freeze across rounds. */
  id: number
  kind: 'unit' | 'relic'
  unit?: UnitRef
  relic?: RelicId
  cost: number
  frozen: boolean
  /** Bought offers stay in the array (so card positions never jump) with `sold: true`. */
  sold: boolean
}

export interface ShopState {
  offers: ShopOffer[]
  /** Rerolls done in this shop phase (drives the deterministic reroll seed). */
  rerolls: number
  /** The rewarded "free reroll" was used in this shop phase. */
  adRerollUsed: boolean
  /** The every-5th-round free reroll (`freeRerollRound`) was used in this shop phase. */
  freeRerollUsed?: boolean
}

// ─── Opponents ──────────────────────────────────────────────────────────────

/** A battle-side unit. Player / ghost units are `fighter`s; FTUE bots and boss
 *  rounds use MIW's walkers and bosses. `corrupted` renders a fighter in the
 *  evil variant (mirrored, desaturated, violet rim — alternative-concepts §2.3). */
export type BattleUnitSpec =
  | { kind: 'fighter'; family: FamilyId; rank: number; corrupted?: boolean }
  | { kind: 'walker'; walker: WalkerId; level: number }
  | { kind: 'boss'; boss: BossId; level: number }

export type WalkerId = 'slime' | 'caterpillar' | 'goblin' | 'ogre' | 'centaur' | 'dryad'
export type BossId = 'slime-tower' | 'orc' | 'fire-dragon' | 'troll' | 'worm' | 'silver-dragon'

export interface BattleSideSpec {
  /** Index = line slot (0 = front). `null` = empty slot. Length ≤ LINE_SIZE (bosses may use 1). */
  units: (BattleUnitSpec | null)[]
  relics: RelicId[]
  /** Balance knob for bots / scripted rounds: multiplies HP and damage. 1 for real players. */
  power?: number
  /**
   * Bots only: an extra DAMAGE multiplier on top of `power` (clamped 1–4). A planned near-miss loss is tuned
   * with it (owner 2026-12-21) so the enemy wins by knock-out in a normal-length fight instead of being
   * inflated into a 45-second HP sponge that wins on the time-up count.
   */
  atkBias?: number
  /**
   * The show-off prologue's one-time meteor (owner, 2026-12-16): a PLAYER side with this
   * never auto-casts its meteor, and a tap aims the salvo's damage (`BattleInput.scale`) so the
   * fight is won with about this HP fraction left, whenever the tap comes.
   */
  meteorAim?: number
  /**
   * The show-off prologue's length (owner, 2026-12-18: a ~6 s fight at the normal pace, no
   * inflated hits): every unit in the fight — both sides, summons included — starts with this
   * fraction of its HP, so the same knife-edge fight needs fewer blows while every hit, damage
   * number and animation stays what it is in any other fight. Read from the PLAYER side only;
   * 1 when absent.
   */
  hpScale?: number
}

export type OpponentSource = 'scripted' | 'bot' | 'ghost' | 'boss'

/** What the difficulty director (`director.ts`, roadmap #19) did to a fight: a scheduled near-miss loss, a
 *  trimmed blowout win, or a softened crushing loss. */
export type DirectorTag = 'fate' | 'trim' | 'soften' | 'mercy' | 'planned'

export interface OpponentInfo {
  source: OpponentSource
  /** Display name (generated for bots, the player's name for ghosts, i18n key for bosses). */
  name: string
  /** Name is an i18n key (`legion.bosses.<id>`) rather than a literal. */
  nameIsKey?: boolean
  trophies: number
  side: BattleSideSpec
  /** Ghost-service row id when `source === 'ghost'` (the result is reported back
   *  so the ghost's owner gets their Garrison tally). */
  ghostId?: string
  /** Portrait tier or boss id shown on the "vs" card. */
  banner: { kind: 'fighter'; tier: number } | { kind: 'boss'; boss: BossId } | { kind: 'walker'; walker: WalkerId }
  /** Set when the difficulty director re-tuned this opponent's power (roadmap #19). */
  director?: DirectorTag
}

// ─── Battle ─────────────────────────────────────────────────────────────────

export type Side = 'player' | 'enemy'
export type BattleOutcome = 'win' | 'loss' | 'draw'

/** What the renderer draws for an entity. */
export type UnitLook =
  | { kind: 'fighter'; tier: number; corrupted: boolean }
  | { kind: 'walker'; walker: WalkerId }
  | { kind: 'boss'; boss: BossId }

export interface BattleEntity {
  /** Stable for the whole battle; never reused. */
  id: number
  side: Side
  /** Line slot it started in (summons: -1). */
  slot: number
  look: UnitLook
  family: FamilyId | null
  rank: number
  /** Arena coordinates, 0..100 both axes (see `layout.ts`). */
  x: number
  y: number
  hp: number
  maxHp: number
  shield: number
  alive: boolean
  /** Legion Call spectral warrior. */
  summoned: boolean
  ranged: boolean
  element: ElementKind
  /** Render size multiplier (1 = a standard unit, bosses ~2). */
  scale: number
  /** Seconds left per status; 0 = inactive. */
  status: {
    burn: number
    poison: number
    slow: number
    frozen: number
    stunned: number
    marked: boolean
    taunt: boolean
    revivePending: boolean
  }
  /** 0..1 — attack wind-up / lunge phase for the renderer (0 = at rest). */
  lunge: number
  /** Direction it faces: +1 right (player side), -1 left (enemy side). */
  facing: 1 | -1
}

export interface BattleProjectile {
  id: number
  side: Side
  x: number
  y: number
  element: ElementKind
  /** Family colour for the fallback dot. */
  color: string
}

export type BattleEvent =
  | { type: 'start' }
  | { type: 'trait'; side: Side; family: FamilyId; level: 2 | 4 | 5 }
  | { type: 'relic'; side: Side; relic: RelicId; x?: number; y?: number }
  | { type: 'melee'; from: number; to: number }
  | { type: 'shot'; from: number; to: number; projId: number; element: ElementKind }
  | { type: 'hit'; target: number; source: number | null; amount: number; crit: boolean; blocked: number; element: ElementKind; x: number; y: number; kind: HitKind }
  | { type: 'heal'; target: number; amount: number; x: number; y: number }
  | { type: 'shield'; target: number; amount: number }
  | { type: 'status'; target: number; status: 'burn' | 'poison' | 'slow' | 'frozen' | 'stunned' | 'marked' | 'taunt' }
  | { type: 'chain'; points: { x: number; y: number }[] }
  | { type: 'nova'; x: number; y: number; radius: number; element: ElementKind; side: Side }
  | { type: 'blackHole'; x: number; y: number; radius: number; side: Side }
  | { type: 'meteor'; side: Side; x: number; y: number }
  | { type: 'knockback'; target: number }
  | { type: 'death'; target: number; side: Side; x: number; y: number }
  | { type: 'revive'; target: number }
  | { type: 'summon'; side: Side; ids: number[] }
  | { type: 'execute'; target: number }
  | { type: 'suddenDeath' }
  | { type: 'end'; result: BattleResult }

export type HitKind = 'attack' | 'burn' | 'poison' | 'splash' | 'chain' | 'meteor' | 'nova' | 'blackHole' | 'execute' | 'explode'

/** Player input recorded during a live battle so the fight can be re-simulated
 *  bit-for-bit (the ghost Worker's anti-forgery check, reload-mid-battle). */
export interface BattleInput {
  /** Logic step index the input applies before. */
  step: number
  action: 'meteor'
  /** Meteor damage multiplier (the show-off prologue's aimed salvo, `meteorAim`); 1 when absent. */
  scale?: number
}

export interface BattleResult {
  /** From the PLAYER's point of view. */
  outcome: BattleOutcome
  /** Sim seconds. */
  duration: number
  steps: number
  /** Remaining HP (incl. shield) / starting max HP, per side, 0..1. */
  hpFrac: Record<Side, number>
  survivors: Record<Side, number>
  damageDealt: Record<Side, number>
  healed: Record<Side, number>
  shieldAbsorbed: Record<Side, number>
  /** The entity that dealt the most damage on each side (null if none). */
  mvp: Record<Side, { entityId: number; look: UnitLook; damage: number } | null>
  /** Traits that were active per side, for the recap card. */
  traits: Record<Side, { family: FamilyId; level: 2 | 4 | 5 }[]>
  suddenDeath: boolean
}

// ─── Run ────────────────────────────────────────────────────────────────────

export type RunPhase = 'shop' | 'battle' | 'recap' | 'ended'

export interface RoundRecord {
  round: number
  outcome: BattleOutcome
  opponent: { source: OpponentSource; name: string; nameIsKey?: boolean; trophies: number }
  /** Did this loss cost a life? (first-run first loss and boss losses don't). */
  lifeLost: boolean
  bossRound: boolean
  /** Relic granted by a boss win. */
  relicReward?: RelicId
  /** The difficulty director's hand in this fight (the run's fate budget counts the 'fate' ones). */
  director?: DirectorTag
}

export interface RunState {
  /** Schema version of this snapshot. */
  v: 1
  runId: string
  /** 1-based count of runs this profile has STARTED (the first run is 1). */
  runIndex: number
  seed: number
  round: number
  wins: number
  lives: number
  maxLives: number
  gold: number
  phase: RunPhase
  bench: (LegionUnit | null)[]
  line: (LegionUnit | null)[]
  relics: RelicId[]
  shop: ShopState
  /** The opponent of the CURRENT round — rolled when FIGHT is pressed, kept through battle + recap. */
  opponent: OpponentInfo | null
  /** Recorded meteor taps of the current battle (re-sim / reload). */
  battleInputs: BattleInput[]
  history: RoundRecord[]
  nextUid: number
  /** The first-run first loss was already forgiven. */
  forgivenLoss: boolean
  /** The rewarded "second chance" (+1 life) was used this run. */
  secondChanceUsed: boolean
  /** Rewarded free rerolls used this run (capped per run, see `run.ts`
   *  `AD_REROLLS_PER_RUN`). Optional: snapshots written before it read as 0. */
  adRerolls?: number
  /**
   * The first run's show-off fight (a prologue before round 1, 2026-12-15): one
   * T1 Magma Mote on the line against two T1 enemies, with a one-time meteor; FIGHT
   * starts it. It awards no win and costs no heart; closing its recap keeps the
   * Mote on the line as a gift (2026-12-16) and opens round 1's shop.
   * Optional: snapshots written before it read as false.
   */
  showOff?: boolean
  /**
   * #18: uids of the units merges made in THIS shop (cleared when a shop opens). The fight
   * gives the strongest of them on the line a hero beat on its first hit (run 1, rounds 1–3).
   * Optional: snapshots written before it read as none.
   */
  mergedThisShop?: number[]
  /** How the run ended (phase 'ended'). */
  end: null | { crowned: boolean; wins: number; rounds: number }
}

// ─── Profile (persists across runs) ─────────────────────────────────────────

export interface LegionProfile {
  v: 1
  runsStarted: number
  runsFinished: number
  crowns: number
  trophies: number
  bestTrophies: number
  bestWins: number
  unlockedFamilies: FamilyId[]
  unlockedRelics: RelicId[]
  /** Portrait tiers ever created (codex + discovery reveal). */
  discovered: number[]
  /** Difficulty heat (`director.ts`): +1 per crowned run, −1 per failed one, 0..HEAT_MAX. Absent = 0. */
  heat?: number
}

// ─── Lessons & progressive reveal ───────────────────────────────────────────

/** UI features that stay HIDDEN until the player has earned them (progressive reveal). */
export type FeatureId =
  | 'speed'        // 2× battle speed toggle
  | 'relics'       // relic offers in the shop + the relic strip
  | 'reroll'
  | 'sell'
  | 'freeze'
  | 'codex'
  | 'league'       // trophy count + league badge in the HUD
  | 'achievements'
  | 'battlePass'
  | 'dailyRewards'
  | 'leaderboard'
  | 'garrison'
  | 'armory'       // the war-chest shop: unlock families / relics early

/** Wordless lessons — each teaches ONE mechanic the first time it matters. */
export type LessonId =
  | 'buy'         // tap a shop card → it lands on the bench
  | 'merge'       // two identical units → drag one onto the other (a merge that lands on the BENCH)
  | 'mergeLine'   // the same, landing on the LINE (first-timers are shown both)
  | 'deploy'      // bench unit → empty line slot in the arena
  | 'fight'       // line holds a unit → FIGHT breathes
  | 'arrange'     // a ranged unit stands in front of a melee one → swap hint
  | 'traitHint'   // line holds 1 of a family + the shop offers another → pips 1/2, arc card → empty slot
  | 'traitHint4'  // line holds 3 of a family + the shop offers a 4th → pips 3/4, stronger glow
  | `traitOn-${FamilyId}`  // a family's trait switches on: thread units → chip, the chip shows its effect glyph big
  | `traitFx-${FamilyId}`  // that trait's effect fires in battle: its glyph over the unit + a thread back to the chip
  | 'rank'        // a merge adds a diamond: the rank pips fuse and stamp in
  | 'rankOffer'   // the first rank ≥ 2 card: its diamonds glint (in step with an owned twin)
  | 'crossMerge'  // round 5+: two partner families of one rank → the ghost hand fuses them into their fusion line
  | 'rankBattle'  // the first fight with mixed ranks: the strongest unit's diamonds glow at the start
  | 'armory'      // the first war-chest gold: the Armory button beckons
  | 'speed'       // second battle → 2× toggle pops in
  | 'meteor'      // meteor relic charged mid-fight → tap it
  | 'relic'       // first relic offer
  | 'soulPact'    // soul pact offer → drag onto a unit
  | 'reroll'
  | 'sell'
  | 'freeze'
  | 'hearts'      // first life lost → heart cracks, hearts glow
  | 'crownPath'   // first win → the win pip fills
  | 'boss'        // first boss round
  | 'benchFull'   // bench + line full with gold left → merge or sell

/** `data-lesson` anchor names the scene must render (GDD.md §9). `<i>` = index. */
export type LessonAnchor =
  | `shop-card-${number}` | 'shop-relic' | 'shop-area' | `bench-${number}` | `line-${number}`
  | 'fight-btn' | 'reroll-btn' | `freeze-${number}` | 'speed-btn' | 'meteor-btn'
  | 'hearts' | 'wins' | 'gold' | 'trait-chips' | `trait-chip-${FamilyId}` | 'relic-strip' | `relic-slot-${number}` | 'codex-btn' | 'league-badge'
  | 'armory-btn' | `fighter-${number}` | `entity-${number}`
