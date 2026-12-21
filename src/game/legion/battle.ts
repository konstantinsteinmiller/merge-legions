/**
 * The Merge Legions battle — a deterministic, fixed-step (30 Hz), two-sided
 * auto-battler sim (GDD.md §6, plan §3.1). The player's line stands left facing
 * right, the opponent's mirrored on the right; melee walks to contact, ranged
 * holds at range, abilities and traits fire on their own, and the only input
 * is the player's meteor tap.
 *
 * WHY IT IS BUILT THIS WAY
 * - Deterministic to the bit: one seeded mulberry32 stream (`rng.ts`) drives
 *   every combat roll, arithmetic is + − × ÷ and Math.sqrt only (Math.pow /
 *   sin / hypot are not guaranteed identical across engines), iteration order
 *   is array order. The same `BattleInit` + recorded `BattleInput`s replay the
 *   same fight in a browser, in Vitest and in the ghost Worker that re-checks a
 *   reported Garrison result — and a reload mid-battle replays from t = 0 into
 *   the same outcome. Cosmetic scatter (hit sparks) uses a SEPARATE stream, so
 *   turning events off (`simulateBattle`) can never change a result.
 * - Fair to both sides: a unit killed during a step still finishes that step's
 *   action (deaths resolve at the end of the step), so the player's units
 *   iterating first is no edge. Mirror matches split ≈ 50/50 across seeds.
 * - Renderer-friendly: `entities` keep their object identity for the whole
 *   battle (the arena caches DOM by id); the dead stay with `alive = false`,
 *   summons are appended. Everything a VFX layer needs arrives as events with
 *   arena coordinates.
 * - Cheap: tuning runs dozens of sims per decision, so the hot loop allocates
 *   nothing (pooled projectiles, reused scratch arrays, no closures per step),
 *   and `simulateBattle` skips building events entirely.
 *
 * RENDERER NOTES (arena workstream)
 * - Entity (x, y) is the FEET (ground contact). Hits and projectiles are at
 *   body height: y − BODY_RISE × scale.
 * - `lunge` 0..1: rises over the 4-step wind-up, the blow lands at 1 (`melee`
 *   + `hit`, or `shot` for ranged), then decays over ~6 steps.
 * - `tell` 0..1 (SimEntity): a boss special winding up (orc slam, dragon
 *   breath, worm dive, slime birth). Draw a charge-up; the special resolves
 *   when it resets to 0 — as a `nova` (slam / breath burst / eruption), a
 *   `summon` (slime) or a `burrowed` flip.
 * - `burrowed`: the worm is underground and untargetable; hide / sink it. It
 *   re-emerges at a NEW (x, y) with a `nova`.
 * - `blackHole` lasts BLACK_HOLE_SECS; `meteor` marks a meteor STARTING its
 *   fall at (x, y) — its `hit`s land METEOR_FALL_SECS later.
 * - `revive` follows `death` for the Wild 4-trait sprout (the entity comes back
 *   alive); Revive Guard's `revive` has no `death` before it.
 * - `hit.amount` is HP damage after the shield; `blocked` is what the shield ate.
 *
 * PURE — no Vue, no DOM, no `import.meta.env`, no Math.random, no Date.
 */
import type {
  BattleEntity, BattleEvent, BattleInput, BattleProjectile, BattleResult, BattleSideSpec,
  BossId, FamilyId, HitKind, RelicId, Side, UnitLook, WalkerId
} from '@/game/legion/types'
import type { ElementKind } from '@/game/ingredients'
import { FAMILIES, FAMILY_ORDER, isFusion, portraitTier, type BaseFamilyId, type FusionId } from '@/game/legion/families'
import { BATTLE_HZ, BATTLE_MAX_SECS, ROWS, SUDDEN_DEATH_AT, isFrontSlot } from '@/game/legion/constants'
import { BOSS_POS, ENEMY_SLOT_POS, PLAYER_SLOT_POS, type ArenaPoint } from '@/game/legion/layout'
import { createRng, hashSeed, type Rng } from '@/game/legion/rng'
import { lineTraits, unitAbility, unitScale, unitStats, type UnitAbility } from '@/game/legion/stats'
import { FUSION_TRAITS, TRAIT5, TRAIT_DEFS, type TraitMods } from '@/game/legion/traits'
import { RELIC_NUMBERS } from '@/game/legion/relics'
import {
  BOSS_DEFS, WALKER_DEFS, bossAbility, bossStats, walkerAbility, walkerStats,
  type BossSpecial, type EnemyBase
} from '@/game/legion/enemies'

// ─── Public API ──────────────────────────────────────────────────────────────

export interface BattleInit {
  seed: number
  round: number
  player: BattleSideSpec
  enemy: BattleSideSpec
}

/** The contract's BattleEntity plus render hints the arena MAY read. */
export interface SimEntity extends BattleEntity {
  /** 0..1 wind-up of a boss special (see header); 0 = none. */
  tell: number
  /** Worm underground: untargetable — draw it sunk / hidden. */
  burrowed: boolean
}

export interface MeteorState {
  /** The player carries the meteor relic. */
  owned: boolean
  /** castMeteor() would succeed right now. */
  ready: boolean
  /** The salvo is committed (tapped, auto-cast, or replayed). */
  cast: boolean
  /** Sim second the salvo auto-casts at if never tapped. */
  autoAt: number
}

export interface Battle {
  readonly init: BattleInit
  /** Sim seconds elapsed. */
  readonly t: number
  readonly stepIndex: number
  /** SAME object identities all battle (mutated in place); dead stay with alive = false. */
  readonly entities: readonly SimEntity[]
  readonly projectiles: readonly BattleProjectile[]
  readonly over: boolean
  readonly result: BattleResult | null
  readonly inputs: readonly BattleInput[]
  /** PLAYER side meteor. */
  readonly meteor: MeteorState
  /** Accumulator → whole 1/30 s steps, max 6 per call. */
  step(dtSeconds: number): void
  drainEvents(): BattleEvent[]
  /** Player tap; recorded into `inputs` (applies before the next step). */
  castMeteor(): boolean
}

export const DT = 1 / BATTLE_HZ
export const MAX_STEPS = BATTLE_MAX_SECS * BATTLE_HZ
/** Body centre sits this far above the feet for a scale-1 unit. */
export const BODY_RISE = 5
/** Body radius of a scale-1 unit (separation, reach). */
export const BODY_RADIUS = 3.5
export const BLACK_HOLE_SECS = TRAIT_DEFS.void.l2.secs
export const METEOR_FALL_SECS = RELIC_NUMBERS.meteor.fallSecs
/** Max logic steps one `step()` call may run (a long frame never fast-forwards the fight). */
export const MAX_STEPS_PER_CALL = 6

export function createBattle(init: BattleInit, replay?: readonly BattleInput[]): Battle {
  return new Sim(init, replay, true)
}

/** The show-off prologue's side keeps at least this fraction of every unit's max HP. */
export const SHOW_OFF_FLOOR = 0.02
/** Ceiling of an aimed meteor's damage multiplier (`BattleInput.scale`). */
export const METEOR_SCALE_MAX = 256
/** The player side's meteor aim (`BattleSideSpec.meteorAim`), or null. */
const aimOf = (spec: BattleSideSpec | undefined): number | null => {
  const a = spec?.meteorAim
  return typeof a === 'number' && Number.isFinite(a) && a > 0 && a < 1 ? a : null
}

/** Run a whole battle headless (no events) — tuning, bots, Garrison, the Worker. */
export function simulateBattle(init: BattleInit, inputs?: readonly BattleInput[]): BattleResult {
  const sim = new Sim(init, inputs, false)
  while (!sim.over) sim.tick()
  return sim.result!
}

// ─── Tunables ────────────────────────────────────────────────────────────────

const SD_STEP = SUDDEN_DEATH_AT * BATTLE_HZ
/** Sudden death: every hit +25 % per started second past SUDDEN_DEATH_AT… */
const SD_RAMP = 0.25
/** …and healing halves, so no healer line can stall to the hard stop. */
const SD_HEAL = 0.5
const X_MIN = 3
const X_MAX = 97
const Y_MIN = 24
const Y_MAX = 86
const WINDUP_STEPS = 4
const LUNGE_DECAY = 1 / 6
const SLOW_MOVE = 0.55
const SLOW_ATTACK = 0.8
/** Keep the current target unless another is this much nearer (no flip-flop). */
const STICKY = 4
// ── Spacing (playtest 2026-12-20: "units clump in the middle under VFX and damage
// numbers"). Every unit keeps a personal space from its allies: it fans out on
// the way in and, once in reach, drifts away from crowding allies along the
// reach circle — never out of reach and (melee) never hugging its target.
/** Personal space between two allies, × the sum of their body radii (a drawn unit
 *  is ~17 arena units wide, 2.5× its 7-unit body: 2.6 keeps sprites from stacking). */
const PERSONAL_SPACE = 2.6
/** Knockback distances × this: melee stands a step off its target since the spacing
 *  pass (reach 14, was 9), so a shove has to be longer to still break contact. */
const KNOCK_REACH = 1.25
/** Foes other than the unit's own target crowd it too, at this share of that room. */
const FOE_SPACE = 0.6
/** How hard an advancing unit leans away from crowding allies (0 = straight in). */
const FAN_IN = 1
/** In reach, the spreading drift runs at this share of walk speed. */
const SPREAD_SPEED = 1
/** Melee stand-off inside reach: never closer than this share of reach… */
const MELEE_NEAR = 0.8
/** …and spread out no farther than this share (the swing still lands). */
const STAND = 0.92
/** Melee target choice: each ally melee already on a foe counts as this much extra distance. */
const CROWD_PENALTY = 5
/** DoT damage / regen heals are applied every step but reported in batches. */
const DOT_FLUSH_STEPS = 15
const REGEN_FLUSH_STEPS = 30
const PROJ_SPEED = 78
const PROJ_SPEED_HEAVY = 60
/** Black holes: pull speed and damage pulses. */
const PULL_SPEED = 15
const HOLE_PULSES = 3
/** Bosses shrug off crowd control. */
const BOSS_CC = 0.5
const BOSS_KNOCK = 0.3
const BOSS_PULL = 0.25
/** Ranged units back off a melee attacker while they have this much range to spare. */
const BACKOFF_SPARE = 3
/** Summons (Legion Call, slime births) stand still this long while they emerge. */
const SPAWN_LOCK = 0.5
const POISON_SECS = 4
/** After a shove a unit can't be shoved again for this long. */
const KNOCK_IMMUNE = 0.8
/** After a stun / freeze ends a unit can't be stunned or frozen again for this long. */
const CC_IMMUNE = 0.8
/** A healer prefers allies nobody healed within this many steps. */
const HEAL_SPREAD_STEPS = 18

const ELEMENT_COLOR: Readonly<Record<ElementKind, string>> = {
  fire: '#ff7a2e', ice: '#9fd8ff', wind: '#dff2ff', stone: '#c8a97e',
  water: '#5fc8ff', cosmic: '#8a6cff', shadow: '#b45cff', gold: '#ffd23a'
}

const at = (secs: number): number => Math.round(secs * BATTLE_HZ)

// ─── Internal state ──────────────────────────────────────────────────────────

type Kind = 'fighter' | 'walker' | 'boss'

interface Unit extends SimEntity {
  ss: SideState
  /** Position at the start of the step: every decision reads these, so no side
   *  gains from moving first in array order (Jacobi update). */
  px: number
  py: number
  /** Separation push accumulated this step, applied after every pair is seen. */
  sx: number
  sy: number
  kind: Kind
  walkerId: WalkerId | null
  bossId: BossId | null
  level: number
  special: BossSpecial | null
  parent: Unit | null
  atk: number
  interval: number
  range: number
  speed: number
  radius: number
  critChance: number
  ab: UnitAbility
  /** Counts toward hpFrac / survivors (false for summons). */
  counts: boolean
  /** Fights in the back row (ROWS): +damage, takes more damage, Tide 2-trait heals. */
  backRow: boolean
  /** Front-row unit: its line slot is the row's centre / a flank (ROWS). */
  frontCentre: boolean
  flank: boolean
  /** Incoming damage multiplier from the row (1 in front). */
  takenMul: number
  /** Incoming damage multiplier from the unit's defense: 1 − def (stats.ts). */
  armor: number
  cd: number
  windup: number
  swing: Unit | null
  target: Unit | null
  hits: number
  abilityCd: number
  specialCd: number
  telling: number
  tellTotal: number
  burrowLeft: number
  aimX: number
  aimY: number
  lock: number
  burnDps: number
  burnSrc: Unit | null
  poisonDps: number
  poisonStacks: number
  poisonSrc: Unit | null
  burnAcc: number
  poisonAcc: number
  regenAcc: number
  pulseCd: number
  dealt: number
  sproutStep: number
  /** HP share a sprout comes back with (the trait that armed it). */
  sproutFrac: number
  stamp: number
  /** Knockback immunity left (s): shoves can't chain-juggle a unit. */
  knockCd: number
  /** Stun / freeze immunity left (s): two stunners can't lock one unit. */
  ccCd: number
  /** Step this unit last received a healer's heal (heals spread across the line). */
  healedStep: number
}

interface SideState {
  side: Side
  spec: BattleSideSpec
  power: number
  /** `BattleSideSpec.atkBias`: extra damage for a tuned bot (1 for players). */
  atkBias: number
  units: Unit[]
  foe: SideState
  relics: Set<RelicId>
  traitList: { family: FamilyId; level: 2 | 4 | 5 }[]
  traitLv: Record<FamilyId, 0 | 2 | 4 | 5>
  critBonus: number
  critMult: number
  burnFrac: number
  explode: boolean
  knockAll: number
  chainEvery: number
  chainJumps: number
  chainFrac: number
  chainRadius: number
  chainStun: number
  backHealFrac: number
  poisonFrac: number
  poisonStacks: number
  regenFrac: number
  /** Sprouts left per line (Wild 4 / 5, Phoenix, Grovewarden): the first N of that line to fall rise again. */
  sprouts: Partial<Record<FamilyId, { left: number; frac: number }>>
  /** The trait freeze nova comes back every this many steps (0 = once). */
  frostNovaEvery: number
  /** Slowed / frozen enemies take this much more from this side (Frostfire). */
  slowVuln: number
  explodeRadiusMul: number
  /** The enemy line starts slowed this long (Frost 2, Frostfire, Glacier: the longest wins). */
  startSlow: number
  /** Every ally's shield at the bell, share of its max HP (Glacier, Grovewarden). */
  shieldAll: number
  /** The front ally's shield at the bell, share of the line's HP. */
  frontShieldFrac: number
  frostNovaStep: number
  holeStep: number
  holeEverySteps: number
  /** Warcry waits for the line's first strike (or its latest step). */
  warcryArmed: boolean
  warcryLatestStep: number
  warcryEndStep: number
  legionStep: number
  healArmed: boolean
  meteorOwned: boolean
  meteorFired: boolean
  meteorAutoStep: number
  /** Fraction of max HP no unit of this side drops below (the show-off prologue), 0 = none. */
  floorHp: number
  startHp: number
  dealt: number
  healed: number
  absorbed: number
}

interface Proj extends BattleProjectile {
  src: Unit
  tgt: Unit
  dmg: number
  speed: number
  jx: number
  jy: number
}

interface Drop {
  owner: SideState
  dropStep: number
  impactStep: number
  x: number
  y: number
  dmg: number
  dropped: boolean
}

interface Hole {
  owner: SideState
  src: Unit | null
  x: number
  y: number
  radius: number
  left: number
  pulseIn: number
  pulsesLeft: number
  dmgPerPulse: number
}

const emptyTraitLv = (): Record<FamilyId, 0 | 2 | 4 | 5> =>
  ({ ember: 0, frost: 0, stone: 0, tide: 0, sky: 0, wild: 0, curio: 0, void: 0, phoenix: 0, frostfire: 0, tempest: 0, glacier: 0, grove: 0, starfold: 0 })

// ─── The sim ─────────────────────────────────────────────────────────────────

class Sim implements Battle {
  readonly init: BattleInit
  readonly rec: boolean
  readonly rng: Rng
  readonly fx: Rng
  stepIndex = 0
  t = 0
  entities: Unit[] = []
  projectiles: Proj[] = []
  over = false
  result: BattleResult | null = null
  inputs: BattleInput[]
  meteor: MeteorState
  events: BattleEvent[] = []

  player: SideState
  enemy: SideState
  sides: SideState[]
  nextId = 1
  nextProj = 1
  acc = 0
  inputCursor = 0
  replayMeteor = false
  pool: Proj[] = []
  drops: Drop[] = []
  holes: Hole[] = []
  scratch: Unit[] = []
  stampSeq = 0
  sdAmp = 1
  /** `BattleSideSpec.hpScale` of the player side (the show-off prologue's short fight); 1 otherwise. */
  hpScale = 1
  healAmp = 1
  suddenDeath = false
  readyStep = at(RELIC_NUMBERS.meteor.readyAt)

  constructor(init: BattleInit, replay: readonly BattleInput[] | undefined, rec: boolean) {
    this.init = init
    this.rec = rec
    this.rng = createRng(hashSeed(init.seed, init.round, 'battle'))
    this.fx = createRng(hashSeed(init.seed, init.round, 'fx'))
    this.inputs = (replay ?? [])
      .filter((i) => i && i.action === 'meteor' && Number.isFinite(i.step) && i.step >= 0)
      .map((i): BattleInput => (typeof i.scale === 'number' && Number.isFinite(i.scale) && i.scale >= 0
        ? { step: Math.floor(i.step), action: i.action, scale: Math.min(METEOR_SCALE_MAX, i.scale) }
        : { step: Math.floor(i.step), action: i.action }))
      .sort((a, b) => a.step - b.step)
    this.replayMeteor = this.inputs.length > 0

    this.player = this.makeSide('player', init.player)
    const hpScale = init.player?.hpScale
    this.hpScale = typeof hpScale === 'number' && Number.isFinite(hpScale) && hpScale > 0 ? Math.max(0.1, Math.min(1, hpScale)) : 1
    this.enemy = this.makeSide('enemy', init.enemy)
    this.player.foe = this.enemy
    this.enemy.foe = this.player
    this.sides = [this.player, this.enemy]
    this.spawnLine(this.player)
    this.spawnLine(this.enemy)
    this.setupTraits(this.player)
    this.setupTraits(this.enemy)
    this.setupRelics(this.player)
    this.setupRelics(this.enemy)
    this.meteor = {
      owned: this.player.meteorOwned,
      ready: false,
      cast: false,
      autoAt: this.player.meteorAutoStep / BATTLE_HZ
    }
    this.begin()
    this.checkEnd()
    this.refreshMeteor()
  }

  // ── Setup ──────────────────────────────────────────────────────────────────

  makeSide(side: Side, spec: BattleSideSpec): SideState {
    const power = Number.isFinite(spec?.power) && (spec.power as number) > 0 ? (spec.power as number) : 1
    const atkBias = Number.isFinite(spec?.atkBias) ? Math.max(1, Math.min(4, spec.atkBias as number)) : 1
    const relics = new Set<RelicId>((spec?.relics ?? []).filter((r) => typeof r === 'string'))
    const ss = {
      side, spec, power, atkBias, units: [], relics,
      traitList: [], traitLv: emptyTraitLv(),
      critBonus: 0, critMult: 2, burnFrac: 0, explode: false, knockAll: 0,
      chainEvery: 0, chainJumps: 0, chainFrac: 0, chainRadius: 0, chainStun: 0,
      backHealFrac: 0, poisonFrac: 0, poisonStacks: 0, regenFrac: 0, sprouts: {},
      frostNovaEvery: 0, slowVuln: 0, explodeRadiusMul: 1, startSlow: 0, shieldAll: 0, frontShieldFrac: 0,
      frostNovaStep: -1, holeStep: -1, holeEverySteps: 0,
      warcryArmed: false, warcryLatestStep: -1, warcryEndStep: -1, legionStep: -1, healArmed: false,
      meteorOwned: false, meteorFired: false, meteorAutoStep: -1,
      floorHp: side === 'player' && aimOf(spec) !== null ? SHOW_OFF_FLOOR : 0,
      startHp: 0, dealt: 0, healed: 0, absorbed: 0
    } as unknown as SideState
    return ss
  }

  slotPos(ss: SideState, slot: number): ArenaPoint {
    const table = ss.side === 'player' ? PLAYER_SLOT_POS : ENEMY_SLOT_POS
    const base = table[slot % table.length]!
    const extra = Math.floor(slot / table.length)
    const back = ss.side === 'player' ? -1 : 1
    return { x: base.x + back * 6 * extra, y: base.y }
  }

  spawnLine(ss: SideState): void {
    const units = Array.isArray(ss.spec?.units) ? ss.spec.units : []
    let bossPlaced = false
    const frontFilled = units.some((s, slot) => !!s && isFrontSlot(slot)
      && ((s.kind === 'fighter' && !!FAMILIES[s.family]) || (s.kind === 'walker' && !!WALKER_DEFS[s.walker]) || (s.kind === 'boss' && !!BOSS_DEFS[s.boss])))
    for (let slot = 0; slot < units.length; slot++) {
      const spec = units[slot]
      if (!spec) continue
      let pos = this.slotPos(ss, slot)
      if (spec.kind === 'boss' && !bossPlaced && BOSS_DEFS[spec.boss]) {
        bossPlaced = true
        pos = ss.side === 'enemy' ? BOSS_POS : { x: 100 - BOSS_POS.x, y: BOSS_POS.y }
      }
      let u: Unit | null = null
      if (spec.kind === 'fighter' && FAMILIES[spec.family]) {
        u = this.makeFighter(ss, spec.family, spec.rank, slot, pos.x, pos.y, !!spec.corrupted, false, 1, 1)
      } else if (spec.kind === 'walker' && WALKER_DEFS[spec.walker]) {
        u = this.makeWalker(ss, spec.walker, spec.level, slot, pos.x, pos.y, 1, 1)
      } else if (spec.kind === 'boss' && BOSS_DEFS[spec.boss]) {
        u = this.makeBoss(ss, spec.boss, spec.level, slot, pos.x, pos.y)
      }
      if (!u) continue
      u.counts = true
      // Rows (ROWS): an empty front row hands the front to the back row; a boss always stands in front.
      const front = spec.kind === 'boss' || isFrontSlot(slot) || !frontFilled
      if (front) {
        u.maxHp *= ROWS.frontHpMul
        u.hp = u.maxHp
        u.frontCentre = spec.kind === 'boss' || slot === ROWS.centreSlot
        u.flank = !u.frontCentre && isFrontSlot(slot)
      } else {
        this.setBackRow(u, true)
      }
      // Stagger the first swings so a line doesn't fire as one volley.
      u.cd = u.interval * (0.1 + 0.4 * this.rng.next())
      ss.startHp += u.maxHp
    }
  }

  baseUnit(ss: SideState, kind: Kind, look: UnitLook, family: FamilyId | null, rank: number, slot: number,
    x: number, y: number, st: EnemyBase, ab: UnitAbility, hpMul: number, dmgMul: number): Unit {
    const maxHp = st.hp * ss.power * hpMul * this.hpScale
    const u: Unit = {
      id: this.nextId++,
      side: ss.side,
      slot,
      look,
      family,
      rank,
      x, y,
      px: x, py: y, sx: 0, sy: 0,
      hp: maxHp,
      maxHp,
      shield: 0,
      alive: true,
      summoned: false,
      ranged: st.ranged,
      element: st.element,
      scale: st.scale,
      status: { burn: 0, poison: 0, slow: 0, frozen: 0, stunned: 0, marked: false, taunt: false, revivePending: false },
      lunge: 0,
      facing: ss.side === 'player' ? 1 : -1,
      tell: 0,
      burrowed: false,
      ss,
      kind,
      walkerId: null,
      bossId: null,
      level: rank,
      special: null,
      parent: null,
      atk: st.atk * ss.power * ss.atkBias * dmgMul,
      interval: st.attackInterval,
      range: st.range,
      speed: st.speed,
      radius: BODY_RADIUS * st.scale,
      critChance: st.critChance,
      ab,
      counts: false,
      backRow: false,
      frontCentre: false,
      flank: false,
      takenMul: 1,
      armor: 1 - Math.max(0, Math.min(0.9, st.def ?? 0)),
      cd: st.attackInterval * 0.3,
      windup: 0,
      swing: null,
      target: null,
      hits: 0,
      abilityCd: ab.novaEvery > 0 ? ab.novaEvery * 0.6 : ab.holeEvery > 0 ? ab.holeEvery * 0.6 : 0,
      specialCd: 0,
      telling: 0,
      tellTotal: 0,
      burrowLeft: 0,
      aimX: 0,
      aimY: 0,
      lock: 0,
      burnDps: 0,
      burnSrc: null,
      poisonDps: 0,
      poisonStacks: 0,
      poisonSrc: null,
      burnAcc: 0,
      poisonAcc: 0,
      regenAcc: 0,
      pulseCd: 0,
      dealt: 0,
      sproutStep: -1,
      sproutFrac: 0,
      stamp: 0,
      knockCd: 0,
      ccCd: 0,
      healedStep: -1000
    }
    this.entities.push(u)
    ss.units.push(u)
    return u
  }

  makeFighter(ss: SideState, family: FamilyId, rank: number, slot: number, x: number, y: number,
    corrupted: boolean, summoned: boolean, hpMul: number, dmgMul: number): Unit {
    const ref = { family, rank }
    const s = unitStats(ref)
    const r = Math.max(1, Math.min(FAMILIES[family].forms.length, Math.floor(rank) || 1))
    const st: EnemyBase = { ...s, element: FAMILIES[family].element, scale: unitScale(ref) }
    const look: UnitLook = { kind: 'fighter', tier: portraitTier(family, r), corrupted }
    const u = this.baseUnit(ss, 'fighter', look, family, r, slot, x, y, st, unitAbility(ref), hpMul, dmgMul)
    u.summoned = summoned
    return u
  }

  makeWalker(ss: SideState, walker: WalkerId, level: number, slot: number, x: number, y: number, hpMul: number, dmgMul: number): Unit {
    const lv = Number.isFinite(level) ? level : 1
    const u = this.baseUnit(ss, 'walker', { kind: 'walker', walker }, null, lv, slot, x, y, walkerStats(walker, lv), walkerAbility(walker), hpMul, dmgMul)
    u.walkerId = walker
    const pulse = WALKER_DEFS[walker].healPulse
    if (pulse) u.pulseCd = pulse.every * 0.6
    return u
  }

  makeBoss(ss: SideState, boss: BossId, level: number, slot: number, x: number, y: number): Unit {
    const lv = Number.isFinite(level) ? level : 1
    const u = this.baseUnit(ss, 'boss', { kind: 'boss', boss }, null, lv, slot, x, y, bossStats(boss, lv), bossAbility(boss), 1, 1)
    u.bossId = boss
    u.special = BOSS_DEFS[boss].special
    u.specialCd = 'first' in u.special ? u.special.first : 0
    return u
  }

  setupTraits(ss: SideState): void {
    const refs = []
    for (const u of ss.units) if (u.kind === 'fighter' && u.family) refs.push({ family: u.family, rank: u.rank })
    for (const tr of lineTraits(refs)) {
      ss.traitLv[tr.family] = tr.level
      if (tr.level > 0) ss.traitList.push({ family: tr.family, level: tr.level as 2 | 4 | 5 })
    }
    const lv = ss.traitLv
    if (lv.ember >= 2) ss.burnFrac = TRAIT_DEFS.ember.l2.burnFrac
    if (lv.ember >= 4) ss.explode = true
    if (lv.frost >= 4) ss.frostNovaStep = at(TRAIT_DEFS.frost.l4.at)
    if (lv.stone >= 4) ss.knockAll = TRAIT_DEFS.stone.l4.knockback
    if (lv.sky >= 2) ss.critBonus = TRAIT_DEFS.sky.l2.critBonus
    if (lv.sky >= 4) ss.critMult = TRAIT_DEFS.sky.l4.critMult
    if (lv.void >= 2) ss.holeStep = at(TRAIT_DEFS.void.l2.at)
    if (lv.void >= 4) ss.holeEverySteps = at(TRAIT_DEFS.void.l4.every)
    if (lv.curio >= 2) {
      const c = TRAIT_DEFS.curio
      ss.chainEvery = c.l2.every
      ss.chainJumps = lv.curio >= 4 ? c.l4.jumps : c.l2.jumps
      ss.chainFrac = c.l2.frac
      ss.chainRadius = lv.curio >= 4 ? c.l4.radius : c.l2.radius
      ss.chainStun = lv.curio >= 4 ? c.l4.stunSecs : 0
    }
    if (lv.tide >= 2) ss.backHealFrac = TRAIT_DEFS.tide.l2.healFrac
    if (lv.tide >= 4) {
      ss.poisonFrac = TRAIT_DEFS.tide.l4.poisonFrac
      ss.poisonStacks = TRAIT_DEFS.tide.l4.poisonStacks
    }
    if (lv.wild >= 2) ss.regenFrac = TRAIT_DEFS.wild.l2.regenFrac
    if (lv.wild >= 4) ss.sprouts.wild = { left: 1, frac: TRAIT_DEFS.wild.l4.reviveFrac }
    if (lv.frost >= 2) ss.startSlow = TRAIT_DEFS.frost.l2.slowSecs
    if (lv.stone >= 2) ss.frontShieldFrac = TRAIT_DEFS.stone.l2.frontShieldLineFrac
    if (lv.stone >= 4) ss.shieldAll = TRAIT_DEFS.stone.l4.shieldFrac
    // Level 5 of a family (the whole line) and every fusion trait: side-wide modifiers (traits.ts).
    for (const tr of ss.traitList) {
      if (isFusion(tr.family)) this.applyTraitMods(ss, tr.family, FUSION_TRAITS[tr.family as FusionId][`l${tr.level}`])
      else if (tr.level === 5) this.applyTraitMods(ss, tr.family, TRAIT5[tr.family as BaseFamilyId])
    }
  }

  /** Fold one trait's modifiers into the side: rates add, multipliers multiply, timers take the earliest / fastest. */
  applyTraitMods(ss: SideState, family: FamilyId, m: TraitMods): void {
    if (m.burnFrac) ss.burnFrac = ss.burnFrac > m.burnFrac ? ss.burnFrac + m.burnFrac * 0.5 : m.burnFrac + ss.burnFrac * 0.5
    if (m.critBonus) ss.critBonus = Math.max(ss.critBonus, m.critBonus) + Math.min(ss.critBonus, m.critBonus) * 0.5
    if (m.critMult && m.critMult > ss.critMult) ss.critMult = m.critMult
    if (m.explode) ss.explode = true
    if (m.explodeRadiusMul && m.explodeRadiusMul > ss.explodeRadiusMul) ss.explodeRadiusMul = m.explodeRadiusMul
    if (m.startSlowSecs && m.startSlowSecs > ss.startSlow) ss.startSlow = m.startSlowSecs
    if (m.slowVuln) ss.slowVuln += m.slowVuln
    if (m.shieldAll && m.shieldAll > ss.shieldAll) ss.shieldAll = m.shieldAll
    if (m.frontShieldLineFrac && m.frontShieldLineFrac > ss.frontShieldFrac) ss.frontShieldFrac = m.frontShieldLineFrac
    if (m.regenFrac && m.regenFrac > ss.regenFrac) ss.regenFrac = m.regenFrac
    if (m.backHealFrac && m.backHealFrac > ss.backHealFrac) ss.backHealFrac = m.backHealFrac
    if (m.poisonFrac && m.poisonFrac > ss.poisonFrac) { ss.poisonFrac = m.poisonFrac; ss.poisonStacks = Math.max(ss.poisonStacks, m.poisonStacks ?? 3) }
    if (m.knockAll && m.knockAll > ss.knockAll) ss.knockAll = m.knockAll
    if (m.chain) {
      const c = m.chain
      if (!ss.chainEvery || c.every < ss.chainEvery) ss.chainEvery = c.every
      if (c.jumps > ss.chainJumps) ss.chainJumps = c.jumps
      if (c.frac > ss.chainFrac) ss.chainFrac = c.frac
      if (c.radius > ss.chainRadius) ss.chainRadius = c.radius
      if (c.stunSecs > ss.chainStun) ss.chainStun = c.stunSecs
    }
    if (m.nova) {
      const s = at(m.nova.at)
      if (ss.frostNovaStep < 0 || s < ss.frostNovaStep) ss.frostNovaStep = s
      const e = m.nova.every > 0 ? at(m.nova.every) : 0
      if (e > 0 && (!ss.frostNovaEvery || e < ss.frostNovaEvery)) ss.frostNovaEvery = e
    }
    if (m.hole) {
      const s = at(m.hole.at)
      if (ss.holeStep < 0 || s < ss.holeStep) ss.holeStep = s
      const e = m.hole.every > 0 ? at(m.hole.every) : 0
      if (e > 0 && (!ss.holeEverySteps || e < ss.holeEverySteps)) ss.holeEverySteps = e
    }
    if (m.sprouts) {
      const had = ss.sprouts[family]
      ss.sprouts[family] = { left: Math.max(had?.left ?? 0, m.sprouts), frac: Math.max(had?.frac ?? 0, m.sproutFrac ?? TRAIT_DEFS.wild.l4.reviveFrac) }
    }
    // Body-wide numbers go straight onto the line's fighters.
    if (m.atkMul || m.haste || m.defBonus) {
      for (const u of ss.units) {
        if (u.kind !== 'fighter') continue
        if (m.atkMul) u.atk *= m.atkMul
        if (m.haste) u.interval /= m.haste
        if (m.defBonus) u.armor = Math.max(0.1, u.armor - m.defBonus)
      }
    }
  }

  setupRelics(ss: SideState): void {
    const R = RELIC_NUMBERS
    if (ss.relics.has('warcry')) {
      ss.warcryArmed = true
      ss.warcryLatestStep = at(R.warcry.latestAt)
    }
    if (ss.relics.has('legionCall')) ss.legionStep = at(R.legionCall.at)
    if (ss.relics.has('heal')) ss.healArmed = true
    if (ss.relics.has('meteor')) {
      ss.meteorOwned = true
      if (ss.side === 'player') {
        // An aimed (show-off) meteor waits for the tap however long it takes.
        ss.meteorAutoStep = aimOf(ss.spec) !== null ? Number.MAX_SAFE_INTEGER : at(R.meteor.autoAt)
      } else {
        const j = createRng(hashSeed(this.init.seed, this.init.round, 'enemy-meteor')).next()
        ss.meteorAutoStep = at(R.meteor.enemyAutoMin + (R.meteor.enemyAutoMax - R.meteor.enemyAutoMin) * j)
      }
    }
  }

  /** Put a unit into / out of the back row (ROWS): +damage, more damage taken. */
  setBackRow(u: Unit, back: boolean): void {
    if (u.backRow === back) return
    u.backRow = back
    u.atk = back ? u.atk * ROWS.backDmgMul : u.atk / ROWS.backDmgMul
    u.takenMul = back ? ROWS.backTakenMul : 1
  }

  /** The last front-row unit of a line fell: its back row becomes the front row. */
  promoteBackRow(ss: SideState): void {
    let front = false
    let back = false
    for (const u of ss.units) {
      if (!u.counts || !u.alive) continue
      if (u.backRow) back = true
      else front = true
    }
    if (front || !back) return
    for (const u of ss.units) if (u.counts && u.backRow) this.setBackRow(u, false)
  }

  /** The first occupied line slot. */
  frontUnit(ss: SideState): Unit | null {
    let best: Unit | null = null
    for (const u of ss.units) if (u.counts && (!best || u.slot < best.slot)) best = u
    return best
  }

  begin(): void {
    this.emit({ type: 'start' })
    for (const ss of [this.player, this.enemy]) {
      for (const tr of ss.traitList) this.emit({ type: 'trait', side: ss.side, family: tr.family, level: tr.level })
    }
    for (const ss of [this.player, this.enemy]) {
      const lv = ss.traitLv
      const front = this.frontUnit(ss)
      // Stone signature + trait shields (the 2-trait's front shield is a share of the whole line's HP).
      for (const u of ss.units) {
        let amount = u.ab.shieldFrac * u.maxHp
        if (ss.shieldAll > 0) amount += ss.shieldAll * u.maxHp
        if (ss.frontShieldFrac > 0 && u === front) amount += ss.frontShieldFrac * ss.startHp
        if (amount > 0) this.addShield(u, amount)
      }
      void lv
      // Frost 2 (and Frostfire / Glacier): the enemy line starts slowed.
      if (ss.startSlow > 0) for (const f of ss.foe.units) this.slow(f, ss.startSlow)
      // Relics that act at the bell.
      if (ss.relics.has('shieldCrest') && front) {
        front.status.taunt = true
        this.emit({ type: 'relic', side: ss.side, relic: 'shieldCrest', x: front.x, y: this.bodyY(front) })
        this.emit({ type: 'status', target: front.id, status: 'taunt' })
        this.addShield(front, front.maxHp * RELIC_NUMBERS.shieldCrest.shieldFrac)
      }
      if (ss.relics.has('executionersMark')) {
        const mark = this.strongest(ss.foe)
        if (mark) {
          mark.status.marked = true
          this.emit({ type: 'relic', side: ss.side, relic: 'executionersMark', x: mark.x, y: this.bodyY(mark) })
          this.emit({ type: 'status', target: mark.id, status: 'marked' })
        }
      }
      if (ss.relics.has('reviveGuard')) for (const u of ss.units) if (u.counts) u.status.revivePending = true
    }
  }

  // ── Battle interface ───────────────────────────────────────────────────────

  step(dtSeconds: number): void {
    if (this.over || !(dtSeconds > 0)) return
    this.acc += dtSeconds
    let n = 0
    while (this.acc >= DT - 1e-9 && n < MAX_STEPS_PER_CALL && !this.over) {
      this.acc -= DT
      this.tick()
      n++
    }
    // Never bank a backlog: a stalled tab resumes at normal speed.
    if (this.acc > DT) this.acc = DT
  }

  drainEvents(): BattleEvent[] {
    const out = this.events
    this.events = []
    return out
  }

  castMeteor(): boolean {
    if (!this.meteor.ready) return false
    const input: BattleInput = { step: this.stepIndex, action: 'meteor' }
    const aim = aimOf(this.player.spec)
    if (aim !== null) input.scale = this.aimMeteor(aim, input.step)
    let i = this.inputs.length
    while (i > this.inputCursor && this.inputs[i - 1]!.step > input.step) i--
    this.inputs.splice(i, 0, input)
    this.meteor.cast = true
    this.meteor.ready = false
    return true
  }

  refreshMeteor(): void {
    const p = this.player
    this.meteor.ready = p.meteorOwned && !p.meteorFired && !this.meteor.cast && !this.replayMeteor &&
      !this.over && this.stepIndex >= this.readyStep && this.stepIndex < p.meteorAutoStep
  }

  // ── One logic step ─────────────────────────────────────────────────────────

  tick(): void {
    if (this.over) return
    const k = this.stepIndex
    // Recorded / live inputs that apply before this step.
    while (this.inputCursor < this.inputs.length && this.inputs[this.inputCursor]!.step <= k) {
      const inp = this.inputs[this.inputCursor++]!
      if (inp.action === 'meteor') this.castSideMeteor(this.player, inp.scale ?? 1)
    }
    this.scheduled(k)
    this.statuses(k)
    const ents = this.entities
    for (let i = 0; i < ents.length; i++) {
      const u = ents[i]!
      u.px = u.x
      u.py = u.y
    }
    for (let i = 0; i < ents.length; i++) this.think(ents[i]!)
    this.stepProjectiles()
    this.stepHoles()
    this.separate()
    this.healRelics()
    this.deaths()
    this.stepIndex = k + 1
    this.t = this.stepIndex / BATTLE_HZ
    this.checkEnd()
    this.refreshMeteor()
  }

  scheduled(k: number): void {
    // Sudden death ramps once a second.
    if (k >= SD_STEP) {
      if (!this.suddenDeath) {
        this.suddenDeath = true
        this.healAmp = SD_HEAL
        this.emit({ type: 'suddenDeath' })
      }
      this.sdAmp = 1 + SD_RAMP * (Math.floor((k - SD_STEP) / BATTLE_HZ) + 1)
    }
    for (const ss of this.sides) {
      if (ss.meteorOwned && !ss.meteorFired && k >= ss.meteorAutoStep) this.castSideMeteor(ss)
      if (ss.frostNovaStep >= 0 && k >= ss.frostNovaStep) {
        ss.frostNovaStep = ss.frostNovaEvery > 0 ? k + ss.frostNovaEvery : -1
        this.traitFrostNova(ss)
      }
      if (ss.holeStep >= 0 && k >= ss.holeStep) {
        ss.holeStep = ss.holeEverySteps > 0 ? k + ss.holeEverySteps : -1
        this.traitBlackHole(ss)
      }
      if (ss.warcryArmed && k >= ss.warcryLatestStep) this.warcry(ss)
      if (ss.legionStep >= 0 && k >= ss.legionStep) {
        ss.legionStep = -1
        this.legionCall(ss)
      }
    }
    // Meteors: drop (event + aim), then impact.
    const drops = this.drops
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i]!
      if (!d.dropped && k >= d.dropStep) {
        d.dropped = true
        const p = this.meteorPoint(d.owner, i === 0 || drops[i - 1]!.owner !== d.owner)
        d.x = p.x
        d.y = p.y
        this.emit({ type: 'meteor', side: d.owner.side, x: d.x, y: d.y })
      }
    }
    let w = 0
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i]!
      if (d.dropped && k >= d.impactStep) {
        this.meteorImpact(d)
        continue
      }
      drops[w++] = d
    }
    drops.length = w
    // Wild 4-trait sprouts.
    for (const u of this.entities) {
      if (u.sproutStep >= 0 && k >= u.sproutStep) {
        u.sproutStep = -1
        u.alive = true
        u.hp = u.maxHp * (u.sproutFrac || TRAIT_DEFS.wild.l4.reviveFrac)
        u.cd = u.interval * 0.5
        u.lock = SPAWN_LOCK
        this.emit({ type: 'revive', target: u.id })
      }
    }
  }

  statuses(k: number): void {
    const flushDot = k % DOT_FLUSH_STEPS === 0
    const flushRegen = k % REGEN_FLUSH_STEPS === 0
    for (const u of this.entities) {
      if (!u.alive) continue
      const st = u.status
      if (st.burn > 0) {
        this.dot(u, u.burnDps * DT, u.burnSrc, true)
        st.burn -= DT
        if (st.burn <= 1e-9) { st.burn = 0; u.burnDps = 0 }
      }
      if (st.poison > 0) {
        this.dot(u, u.poisonDps * DT, u.poisonSrc, false)
        st.poison -= DT
        if (st.poison <= 1e-9) { st.poison = 0; u.poisonDps = 0; u.poisonStacks = 0 }
      }
      if (st.slow > 0) st.slow = Math.max(0, st.slow - DT)
      if (st.frozen > 0) st.frozen = Math.max(0, st.frozen - DT)
      if (st.stunned > 0) st.stunned = Math.max(0, st.stunned - DT)
      if (u.knockCd > 0) u.knockCd -= DT
      if (u.ccCd > 0) u.ccCd -= DT
      // Regeneration: Wild signature, Wild 2-trait, the troll.
      let regen = u.ab.regenFrac + u.ss.regenFrac
      if (u.special && u.special.kind === 'regen') regen += u.special.frac
      if (regen > 0 && u.hp > 0 && u.hp < u.maxHp) u.regenAcc += this.heal(u, u.maxHp * regen * DT, false)
      if (flushDot) {
        if (u.burnAcc > 0) {
          this.emitDot(u, u.burnAcc, u.burnSrc, 'burn', 'fire')
          u.burnAcc = 0
        }
        if (u.poisonAcc > 0) {
          this.emitDot(u, u.poisonAcc, u.poisonSrc, 'poison', 'water')
          u.poisonAcc = 0
        }
      }
      if (flushRegen && u.regenAcc > 0) {
        if (this.rec && u.regenAcc >= 0.5) this.emit({ type: 'heal', target: u.id, amount: u.regenAcc, x: u.x, y: this.bodyY(u) })
        u.regenAcc = 0
      }
    }
  }

  // ── Units ──────────────────────────────────────────────────────────────────

  think(u: Unit): void {
    if (!u.alive) return
    const st = u.status
    if (u.lock > 0) {
      u.lock -= DT
      return
    }
    if (u.burrowLeft > 0) {
      u.burrowLeft -= DT
      if (u.burrowLeft <= 1e-9) this.erupt(u)
      return
    }
    if (st.frozen > 0 || st.stunned > 0) {
      u.windup = 0
      u.swing = null
      if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - LUNGE_DECAY)
      return
    }
    if (u.special && this.bossSpecial(u)) return
    if (u.pulseCd > 0) {
      u.pulseCd -= DT
      if (u.pulseCd <= 0) this.healPulse(u)
    }
    const slowed = st.slow > 0
    u.cd -= slowed ? DT * SLOW_ATTACK : DT
    if (u.windup > 0) {
      u.windup--
      u.lunge = 1 - u.windup / WINDUP_STEPS
      if (u.windup === 0) this.release(u)
      return
    }
    if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - LUNGE_DECAY)

    const tgt = this.pickTarget(u)
    u.target = tgt
    if (!tgt) return
    const dx = tgt.px - u.px
    const dy = tgt.py - u.py
    const d = Math.sqrt(dx * dx + dy * dy)
    const reach = this.reach(u, tgt)
    const mv = u.speed * (slowed ? SLOW_MOVE : 1) * DT

    // Periodic signature: frost nova / void black hole on the current target.
    if (u.abilityCd > 0) {
      u.abilityCd -= DT
      if (u.abilityCd <= 0) {
        if (d <= reach * 1.2) this.unitPeriodic(u, tgt)
        else u.abilityCd = 0.2
      }
    }

    if (d > reach) {
      // Advance: melee to contact, ranged until the target is in range —
      // leaning away from crowding allies so a line arrives spread out.
      const want = d - reach * STAND
      const s = want < mv ? want : mv
      if (s > 0 && d > 1e-6) {
        let ux = dx / d
        let uy = dy / d
        if (this.crowd(u)) {
          const fx = ux + this.cx * FAN_IN
          const fy = uy + this.cy * FAN_IN
          const fl = Math.sqrt(fx * fx + fy * fy)
          // never backwards: keep at least half the step toward the target
          if (fl > 1e-6 && (fx * ux + fy * uy) / fl > 0.5) { ux = fx / fl; uy = fy / fl }
        }
        u.x += ux * s
        u.y += uy * s
        this.clamp(u)
      }
      return
    }
    // In reach: spread from crowding allies; a melee unit also steps back off its
    // target to a readable stand-off (the bump lunge crosses the gap).
    if (u.windup === 0) this.spread(u, tgt, d, reach, mv)
    if (u.ranged) {
      if (d < reach - BACKOFF_SPARE && this.meleeOn(u)) {
        u.x -= u.facing * mv * 0.55
        this.clamp(u)
      } else if (dy > 12 || dy < -12) {
        u.y += (dy > 0 ? 1 : -1) * mv * 0.25
        this.clamp(u)
      }
    }
    if (u.cd <= 0) {
      if (u.ss.warcryArmed) this.warcry(u.ss)
      u.cd = u.interval
      u.windup = WINDUP_STEPS
      u.swing = tgt
    }
  }

  /**
   * Nearest valid foe; a taunting foe first; sticky to the current target. A
   * melee unit counts every ally melee already on a foe as `CROWD_PENALTY` of
   * extra distance, so a line spreads over the enemy front instead of five
   * bodies stacking on one.
   */
  pickTarget(u: Unit): Unit | null {
    const foes = u.ss.foe.units
    let best: Unit | null = null
    let bestS = Infinity
    let taunt: Unit | null = null
    let tauntD = Infinity
    const cur = u.target
    let curS = Infinity
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i]!
      if (!f.alive || f.hp <= 0 || f.burrowed) continue
      const dx = f.px - u.px
      const dy = f.py - u.py
      const d2 = dx * dx + dy * dy
      if (f.status.taunt && d2 < tauntD) { tauntD = d2; taunt = f }
      const s = Math.sqrt(d2) + (u.ranged ? 0 : CROWD_PENALTY * this.mobbing(u, f))
      if (s < bestS) { bestS = s; best = f }
      if (f === cur) curS = s
    }
    if (taunt) return taunt
    if (cur && cur !== best && curS < Infinity && cur.ss !== u.ss && curS <= bestS + STICKY) return cur
    return best
  }

  /** Ally melee units (other than `u`) currently on `f`. */
  mobbing(u: Unit, f: Unit): number {
    const allies = u.ss.units
    let n = 0
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i]!
      if (a !== u && a.alive && !a.ranged && a.target === f) n++
    }
    return n
  }

  /** Push-away vector from allies inside personal space, into `cx`/`cy` (summed
   *  falloff weights; snapshot positions, so order-free). True when any. */
  cx = 0
  cy = 0
  crowd(u: Unit): boolean {
    let x = 0
    let y = 0
    let any = false
    const allies = u.ss.units
    const foes = u.ss.foe.units
    for (let i = 0; i < foes.length; i++) {
      const a = foes[i]!
      if (a === u.target || !a.alive || a.burrowed) continue
      const ddx = u.px - a.px
      const ddy = u.py - a.py
      const room = (u.radius + a.radius) * PERSONAL_SPACE * FOE_SPACE
      const d2 = ddx * ddx + ddy * ddy
      if (d2 >= room * room || d2 < 1e-12) continue
      const dd = Math.sqrt(d2)
      const w = (room - dd) / room
      x += (ddx / dd) * w
      y += (ddy / dd) * w
      any = true
    }
    for (let i = 0; i < allies.length; i++) {
      const a = allies[i]!
      if (a === u || !a.alive || a.burrowed) continue
      const ddx = u.px - a.px
      const ddy = u.py - a.py
      const room = (u.radius + a.radius) * PERSONAL_SPACE
      const d2 = ddx * ddx + ddy * ddy
      if (d2 >= room * room) continue
      const dd = Math.sqrt(d2)
      const w = (room - dd) / room
      if (dd < 1e-6) {
        // exactly stacked: the later-listed unit steps down, the other up (deterministic)
        y += i < allies.indexOf(u) ? w : -w
      } else {
        x += (ddx / dd) * w
        y += (ddy / dd) * w
      }
      any = true
    }
    this.cx = x
    this.cy = y
    return any
  }

  /** In reach: drift away from crowding allies, held inside the reach band
   *  around the target (melee: [MELEE_NEAR, STAND] × reach). */
  spread(u: Unit, tgt: Unit, d: number, reach: number, mv: number): void {
    const crowded = this.crowd(u)
    const near = u.ranged ? 0 : reach * MELEE_NEAR
    if (!crowded && d >= near) return
    let nx = u.x
    let ny = u.y
    if (crowded) {
      const l = Math.sqrt(this.cx * this.cx + this.cy * this.cy)
      const step = mv * SPREAD_SPEED * (l < 1 ? l : 1)
      if (l > 1e-6) { nx += (this.cx / l) * step; ny += (this.cy / l) * step }
    }
    const ex = nx - tgt.px
    const ey = ny - tgt.py
    const ed = Math.sqrt(ex * ex + ey * ey)
    const hi = reach * STAND
    const lo = near
    if (ed > 1e-6 && (ed > hi || ed < lo)) {
      // back onto the band, but never more than a step per tick
      const want = ed > hi ? hi : lo
      const k = want / ed
      const tx = tgt.px + ex * k
      const ty = tgt.py + ey * k
      const mx = tx - u.x
      const my = ty - u.y
      const ml = Math.sqrt(mx * mx + my * my)
      if (ml > mv && ml > 1e-6) { nx = u.x + (mx / ml) * mv; ny = u.y + (my / ml) * mv } else { nx = tx; ny = ty }
    }
    u.x = nx
    u.y = ny
    this.clamp(u)
  }

  reach(u: Unit, tgt: Unit): number {
    return u.ranged
      ? u.range + (tgt.radius - BODY_RADIUS)
      : u.range + (u.radius - BODY_RADIUS) + (tgt.radius - BODY_RADIUS)
  }

  /** A melee foe is swinging at this ranged unit. */
  meleeOn(u: Unit): boolean {
    const foes = u.ss.foe.units
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i]!
      if (!f.alive || f.ranged || f.target !== u) continue
      const dx = f.px - u.px
      const dy = f.py - u.py
      const r = this.reach(f, u) + 1
      if (dx * dx + dy * dy <= r * r) return true
    }
    return false
  }

  clamp(u: Unit): void {
    if (u.x < X_MIN) u.x = X_MIN
    else if (u.x > X_MAX) u.x = X_MAX
    if (u.y < Y_MIN) u.y = Y_MIN
    else if (u.y > Y_MAX) u.y = Y_MAX
  }

  valid(f: Unit | null): f is Unit {
    return !!f && f.alive && f.hp > 0 && !f.burrowed
  }

  bodyY(u: Unit): number {
    return u.y - BODY_RISE * u.scale
  }

  dmgMul(ss: SideState): number {
    return this.stepIndex < ss.warcryEndStep ? 1 + RELIC_NUMBERS.warcry.dmgBonus : 1
  }

  release(u: Unit): void {
    let tgt = u.swing
    u.swing = null
    if (!this.valid(tgt)) tgt = this.valid(u.target) ? u.target : null
    if (!tgt) return
    const dmg = u.atk * this.dmgMul(u.ss)
    if (u.ranged) {
      this.fire(u, tgt, dmg)
      return
    }
    const dx = tgt.px - u.px
    const dy = tgt.py - u.py
    const r = this.reach(u, tgt) * 1.6
    if (dx * dx + dy * dy > r * r) return // knocked well out of reach mid-swing: a whiff
    let hx = tgt.x - tgt.facing * tgt.radius * 0.3
    let hy = this.bodyY(tgt)
    if (this.rec) {
      this.emit({ type: 'melee', from: u.id, to: tgt.id })
      hx += (this.fx.next() - 0.5) * 2 * tgt.scale
      hy += (this.fx.next() - 0.5) * 3 * tgt.scale
    }
    this.landHit(u, tgt, dmg, hx, hy)
  }

  fire(u: Unit, tgt: Unit, dmg: number): void {
    const p = this.pool.pop() ?? ({} as Proj)
    p.id = this.nextProj++
    p.side = u.side
    p.x = u.x + u.facing * u.radius * 0.6
    p.y = this.bodyY(u)
    p.element = u.element
    p.color = u.family ? FAMILIES[u.family].color : ELEMENT_COLOR[u.element]
    p.src = u
    p.tgt = tgt
    p.dmg = dmg
    p.speed = u.kind === 'boss' || u.family === 'void' ? PROJ_SPEED_HEAVY : PROJ_SPEED
    // Deterministic scatter over the target's body (no RNG draw: it steers flight time).
    p.jx = (((p.id * 37) % 7) - 3) * 0.45 * tgt.scale
    p.jy = (((p.id * 53) % 7) - 3) * 0.55 * tgt.scale
    this.projectiles.push(p)
    if (this.rec) this.emit({ type: 'shot', from: u.id, to: tgt.id, projId: p.id, element: p.element })
  }

  stepProjectiles(): void {
    const list = this.projectiles
    let w = 0
    for (let i = 0; i < list.length; i++) {
      const p = list[i]!
      let tgt: Unit | null = p.tgt
      if (!this.valid(tgt)) {
        // The target fell mid-flight: home on the nearest foe instead (no wasted shots).
        tgt = this.nearestTo(p.src.ss.foe, p.x, p.y)
        if (!tgt) {
          this.pool.push(p)
          continue
        }
        p.tgt = tgt
      }
      const tx = tgt.x + p.jx
      const ty = this.bodyY(tgt) + p.jy
      const dx = tx - p.x
      const dy = ty - p.y
      const d = Math.sqrt(dx * dx + dy * dy)
      const s = p.speed * DT
      if (d <= s + 1) {
        p.x = tx
        p.y = ty
        this.landHit(p.src, tgt, p.dmg, tx, ty)
        this.pool.push(p)
        continue
      }
      p.x += (dx / d) * s
      p.y += (dy / d) * s
      list[w++] = p
    }
    list.length = w
  }

  nearestTo(ss: SideState, x: number, y: number): Unit | null {
    let best: Unit | null = null
    let bestD = Infinity
    for (const f of ss.units) {
      if (!this.valid(f)) continue
      const dx = f.x - x
      const dy = f.y - y
      const d2 = dx * dx + dy * dy
      if (d2 < bestD) { bestD = d2; best = f }
    }
    return best
  }

  // ── Hits & effects ─────────────────────────────────────────────────────────

  landHit(src: Unit, tgt: Unit, base: number, x: number, y: number): void {
    const ss = src.ss
    const crit = this.rng.next() < src.critChance + ss.critBonus
    const amount = crit ? base * (ss.critMult > src.ab.critMult ? ss.critMult : src.ab.critMult) : base
    const dealt = this.damage(src, tgt, amount, 'attack', src.element, crit, x, y)
    const ab = src.ab
    // Burn: Ember signature, raised for everyone by the Ember 2-trait.
    if (ab.burnFrac > 0 || ss.burnFrac > 0) {
      this.burn(tgt, base * (ab.burnFrac + ss.burnFrac), ab.burnSecs > 0 ? ab.burnSecs : TRAIT_DEFS.ember.l2.burnSecs, src)
    }
    if (ab.slowSecs > 0) this.slow(tgt, ab.slowSecs)
    if (ab.poisonFrac > 0) this.poison(tgt, src.atk * ab.poisonFrac, ab.poisonStacks, src)
    else if (ss.poisonFrac > 0) this.poison(tgt, src.atk * ss.poisonFrac, ss.poisonStacks, src)
    const kb = src.ranged ? ab.knockback : (ab.knockback > ss.knockAll ? ab.knockback : ss.knockAll)
    if (kb > 0) this.knock(src.facing, tgt, kb)
    if (ab.stunOnHit > 0) this.stun(tgt, ab.stunOnHit)
    if (ab.splashFrac > 0) this.splash(src, tgt, amount * ab.splashFrac, ab.splashRadius, ab.splashBurns ? base * ab.burnFrac : 0)
    src.hits++
    if (ab.chainEvery > 0 && src.hits % ab.chainEvery === 0) {
      const up = ss.traitLv.curio >= 4
      this.chain(src, tgt, amount * ab.chainFrac,
        up ? Math.max(ab.chainJumps + 1, ss.chainJumps) : ab.chainJumps,
        up ? Math.max(ab.chainRadius, ss.chainRadius) : ab.chainRadius,
        ss.chainStun)
    } else if (ss.chainEvery > 0 && src.hits % ss.chainEvery === 0) {
      this.chain(src, tgt, amount * ss.chainFrac, ss.chainJumps, ss.chainRadius, ss.chainStun)
    }
    if (ab.healFrac > 0) this.healWeakest(src.ss, src.atk * ab.healFrac)
    if (ss.backHealFrac > 0 && src.backRow && dealt > 0) this.healWeakest(src.ss, dealt * ss.backHealFrac)
    if (ab.lifesteal > 0 && src.alive && src.hp > 0 && dealt > 0) this.heal(src, dealt * ab.lifesteal, true)
  }

  /**
   * Apply damage (shield first), attribute it, emit the hit, run the execute
   * check. Returns the damage actually taken (shield + HP, overkill excluded).
   */
  damage(src: Unit | null, tgt: Unit, amount: number, kind: HitKind, element: ElementKind, crit: boolean, x: number, y: number): number {
    if (!tgt.alive || tgt.hp <= 0 || tgt.burrowed || !(amount > 0)) return 0
    const taken = this.applyRaw(src, tgt, amount)
    if (this.rec) {
      this.emit({ type: 'hit', target: tgt.id, source: src ? src.id : null, amount: this.lastHp, crit, blocked: this.lastBlocked, element, x, y, kind })
    }
    this.executeCheck(tgt)
    return taken
  }

  lastHp = 0
  lastBlocked = 0

  applyRaw(src: Unit | null, tgt: Unit, amount: number): number {
    let a = amount * this.sdAmp * tgt.takenMul * tgt.armor
    if (src && src.flank && tgt.frontCentre && src.side !== tgt.side) a *= ROWS.flankVsCentreMul
    if (src && src.ss.slowVuln > 0 && src.side !== tgt.side && (tgt.status.slow > 0 || tgt.status.frozen > 0)) a *= 1 + src.ss.slowVuln
    if (tgt.status.marked) a *= RELIC_NUMBERS.executionersMark.dmgTaken
    let blocked = 0
    if (tgt.shield > 0) {
      blocked = tgt.shield < a ? tgt.shield : a
      tgt.shield -= blocked
    }
    let hpDmg = a - blocked
    // The show-off prologue is scripted to be WON (owner, 2026-12-16: "guaranteed"): its
    // side (`meteorAim`) cannot drop below SHOW_OFF_FLOOR of a unit's HP — the last
    // blows only graze. Every other fight is untouched.
    if (tgt.ss.floorHp > 0) {
      const floor = tgt.maxHp * tgt.ss.floorHp
      if (tgt.hp - hpDmg < floor) hpDmg = Math.max(0, tgt.hp - floor)
    }
    const hpTaken = hpDmg < tgt.hp ? hpDmg : tgt.hp
    tgt.hp -= hpDmg
    const taken = blocked + hpTaken
    if (src) {
      src.dealt += taken
      src.ss.dealt += taken
    } else {
      tgt.ss.foe.dealt += taken
    }
    tgt.ss.absorbed += blocked
    this.lastHp = hpDmg
    this.lastBlocked = blocked
    return taken
  }

  dot(u: Unit, amount: number, src: Unit | null, burn: boolean): void {
    if (!(amount > 0) || u.hp <= 0 || u.burrowed) return
    this.applyRaw(src, u, amount)
    if (burn) u.burnAcc += this.lastHp + this.lastBlocked
    else u.poisonAcc += this.lastHp + this.lastBlocked
    this.executeCheck(u)
  }

  emitDot(u: Unit, amount: number, src: Unit | null, kind: HitKind, element: ElementKind): void {
    if (!this.rec) return
    this.emit({ type: 'hit', target: u.id, source: src ? src.id : null, amount, crit: false, blocked: 0, element, x: u.x, y: this.bodyY(u), kind })
  }

  executeCheck(u: Unit): void {
    if (u.status.marked && u.hp > 0 && u.hp < u.maxHp * RELIC_NUMBERS.executionersMark.executeBelow) {
      const left = u.hp
      u.hp = 0
      u.ss.foe.dealt += left
      this.emit({ type: 'execute', target: u.id })
    }
  }

  heal(u: Unit, amount: number, emit: boolean): number {
    if (!u.alive) return 0
    const want = amount * this.healAmp
    const room = u.maxHp - u.hp
    const got = want < room ? want : room
    if (!(got > 0)) return 0
    u.hp += got
    u.ss.healed += got
    if (emit && this.rec && got >= 0.5) this.emit({ type: 'heal', target: u.id, amount: got, x: u.x, y: this.bodyY(u) })
    return got
  }

  /** Heal the most hurt ally — preferring one no healer has touched in the last
   *  HEAL_SPREAD s, so two healers mend the line instead of stacking on one body. */
  healWeakest(ss: SideState, amount: number): void {
    let best: Unit | null = null
    let bestF = Infinity
    const recent = this.stepIndex - HEAL_SPREAD_STEPS
    for (const a of ss.units) {
      if (!a.alive || a.hp <= 0 || a.hp >= a.maxHp) continue
      const f = a.hp / a.maxHp + (a.healedStep > recent ? 0.35 : 0)
      if (f < bestF) { bestF = f; best = a }
    }
    if (best) {
      best.healedStep = this.stepIndex
      this.heal(best, amount, true)
    }
  }

  addShield(u: Unit, amount: number): void {
    if (!(amount > 0)) return
    u.shield += amount
    if (this.rec) this.emit({ type: 'shield', target: u.id, amount })
  }

  burn(u: Unit, dps: number, secs: number, src: Unit): void {
    if (!this.valid(u) || !(dps > 0)) return
    if (u.status.burn <= 0 && this.rec) this.emit({ type: 'status', target: u.id, status: 'burn' })
    if (dps >= u.burnDps) { u.burnDps = dps; u.burnSrc = src }
    if (secs > u.status.burn) u.status.burn = secs
  }

  poison(u: Unit, perStack: number, maxStacks: number, src: Unit): void {
    if (!this.valid(u) || !(perStack > 0)) return
    if (u.status.poison <= 0 && this.rec) this.emit({ type: 'status', target: u.id, status: 'poison' })
    if (u.poisonStacks < maxStacks) u.poisonStacks++
    const dps = perStack * u.poisonStacks
    if (dps >= u.poisonDps) u.poisonDps = dps
    u.poisonSrc = src
    u.status.poison = POISON_SECS
  }

  slow(u: Unit, secs: number): void {
    if (!this.valid(u)) return
    if (u.status.slow <= 0 && this.rec) this.emit({ type: 'status', target: u.id, status: 'slow' })
    if (secs > u.status.slow) u.status.slow = secs
  }

  freeze(u: Unit, secs: number): void {
    if (!this.valid(u) || u.ccCd > 0) return
    const s = u.kind === 'boss' ? secs * BOSS_CC : secs
    if (this.rec) this.emit({ type: 'status', target: u.id, status: 'frozen' })
    u.status.frozen = s
    u.ccCd = s + CC_IMMUNE
  }

  stun(u: Unit, secs: number): void {
    if (!this.valid(u) || u.ccCd > 0) return
    const s = u.kind === 'boss' ? secs * BOSS_CC : secs
    if (this.rec) this.emit({ type: 'status', target: u.id, status: 'stunned' })
    u.status.stunned = s
    u.ccCd = s + CC_IMMUNE
  }

  knock(dir: number, u: Unit, dist: number): void {
    if (!this.valid(u) || u.knockCd > 0) return
    u.knockCd = KNOCK_IMMUNE
    const d = dist * KNOCK_REACH
    u.x += dir * (u.kind === 'boss' ? d * BOSS_KNOCK : d)
    this.clamp(u)
    if (this.rec) this.emit({ type: 'knockback', target: u.id })
  }

  splash(src: Unit, center: Unit, amount: number, radius: number, burnDps: number): void {
    const foes = center.ss.units
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i]!
      if (f === center || !this.valid(f)) continue
      const dx = f.x - center.x
      const dy = f.y - center.y
      const r = radius + f.radius * 0.5
      if (dx * dx + dy * dy > r * r) continue
      this.damage(src, f, amount, 'splash', src.element, false, f.x, this.bodyY(f))
      if (burnDps > 0) this.burn(f, burnDps, 3, src)
    }
  }

  chain(src: Unit, first: Unit, amount: number, jumps: number, radius: number, stunSecs: number): void {
    const stamp = ++this.stampSeq
    first.stamp = stamp
    const hits = this.scratch
    hits.length = 0
    let from = first
    for (let j = 0; j < jumps; j++) {
      let best: Unit | null = null
      let bestD = radius * radius
      for (const f of first.ss.units) {
        if (f.stamp === stamp || !this.valid(f)) continue
        const dx = f.x - from.x
        const dy = f.y - from.y
        const d2 = dx * dx + dy * dy
        if (d2 <= bestD) { bestD = d2; best = f }
      }
      if (!best) break
      best.stamp = stamp
      hits.push(best)
      from = best
    }
    if (!hits.length) return
    if (this.rec) {
      const points = [{ x: first.x, y: this.bodyY(first) }]
      for (const h of hits) points.push({ x: h.x, y: this.bodyY(h) })
      this.emit({ type: 'chain', points })
    }
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]!
      this.damage(src, h, amount, 'chain', 'cosmic', false, h.x, this.bodyY(h))
      if (stunSecs > 0) this.stun(h, stunSecs)
    }
    hits.length = 0
  }

  /** Every foe of `owner` within `radius` of (x, y), into the scratch list. */
  foesIn(owner: SideState, x: number, y: number, radius: number): Unit[] {
    const out = this.scratch
    out.length = 0
    for (const f of owner.foe.units) {
      if (!this.valid(f)) continue
      const dx = f.x - x
      const dy = f.y - y
      const r = radius + f.radius * 0.5
      if (dx * dx + dy * dy <= r * r) out.push(f)
    }
    return out
  }

  nova(owner: SideState, src: Unit | null, x: number, y: number, radius: number, element: ElementKind,
    dmg: number, kind: HitKind, freezeSecs: number, stunSecs: number, knockback: number): void {
    if (this.rec) this.emit({ type: 'nova', x, y, radius, element, side: owner.side })
    const hit = this.foesIn(owner, x, y, radius)
    for (let i = 0; i < hit.length; i++) {
      const f = hit[i]!
      if (dmg > 0) this.damage(src, f, dmg, kind, element, false, f.x, this.bodyY(f))
      if (freezeSecs > 0) this.freeze(f, freezeSecs)
      if (stunSecs > 0) this.stun(f, stunSecs)
      if (knockback > 0) this.knock(f.x >= x ? 1 : -1, f, knockback)
    }
    hit.length = 0
  }

  /** The foe with the most other foes round it (ties: the first in line order). */
  densest(ss: SideState, radius: number): Unit | null {
    let best: Unit | null = null
    let bestN = -1
    const r2 = radius * radius
    for (const a of ss.units) {
      if (!this.valid(a)) continue
      let n = 0
      for (const b of ss.units) {
        if (b === a || !this.valid(b)) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        if (dx * dx + dy * dy <= r2) n++
      }
      if (n > bestN) { bestN = n; best = a }
    }
    return best
  }

  centroid(ss: SideState): ArenaPoint {
    let x = 0
    let y = 0
    let n = 0
    for (const u of ss.units) if (u.alive) { x += u.x; y += u.y; n++ }
    return n ? { x: x / n, y: y / n } : { x: 50, y: 52 }
  }

  meanAtk(ss: SideState): number {
    let s = 0
    let n = 0
    for (const u of ss.units) if (u.alive && u.counts) { s += u.atk; n++ }
    return n ? s / n : 0
  }

  /** Highest-rank living unit of a family (trait VFX / damage attribution). */
  bestOf(ss: SideState, family: FamilyId): Unit | null {
    let best: Unit | null = null
    for (const u of ss.units) if (u.family === family && u.alive && (!best || u.rank > best.rank)) best = u
    return best
  }

  strongest(ss: SideState): Unit | null {
    let best: Unit | null = null
    let bestP = -1
    for (const u of ss.units) {
      if (!u.alive || !u.counts) continue
      const p = u.maxHp * (u.atk / u.interval)
      if (p > bestP) { bestP = p; best = u }
    }
    return best
  }

  unitPeriodic(u: Unit, tgt: Unit): void {
    const ab = u.ab
    if (ab.novaEvery > 0) {
      u.abilityCd = ab.novaEvery
      this.nova(u.ss, u, tgt.x, tgt.y, ab.novaRadius, 'ice', u.atk * ab.novaDmgFrac, 'nova', ab.novaFreeze, 0, 0)
    } else if (ab.holeEvery > 0) {
      u.abilityCd = ab.holeEvery
      this.blackHole(u.ss, u, tgt.x, tgt.y, ab.holeRadius, u.atk * ab.holeDmgFrac)
    }
  }

  traitFrostNova(ss: SideState): void {
    const c = TRAIT_DEFS.frost.l4
    const at = this.densest(ss.foe, c.radius * 0.6)
    if (!at) return
    this.nova(ss, this.bestOf(ss, 'frost'), at.x, at.y, c.radius, 'ice', this.meanAtk(ss) * c.dmgFrac, 'nova', c.freezeSecs, 0, 0)
  }

  traitBlackHole(ss: SideState): void {
    const c = TRAIT_DEFS.void.l2
    const at = this.densest(ss.foe, c.radius)
    if (!at) return
    const frac = ss.traitLv.void >= 4 ? TRAIT_DEFS.void.l4.dmgFrac : c.dmgFrac
    this.blackHole(ss, this.bestOf(ss, 'void'), at.x, at.y, c.radius, this.meanAtk(ss) * frac)
  }

  blackHole(owner: SideState, src: Unit | null, x: number, y: number, radius: number, totalDmg: number): void {
    this.holes.push({
      owner, src, x, y, radius,
      left: BLACK_HOLE_SECS,
      pulseIn: 0.3,
      pulsesLeft: HOLE_PULSES,
      dmgPerPulse: totalDmg / HOLE_PULSES
    })
    this.emit({ type: 'blackHole', x, y, radius, side: owner.side })
  }

  stepHoles(): void {
    const holes = this.holes
    let w = 0
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i]!
      const pull = h.radius * 1.15
      for (const f of h.owner.foe.units) {
        if (!this.valid(f)) continue
        const dx = h.x - f.x
        const dy = h.y - f.y
        const d = Math.sqrt(dx * dx + dy * dy)
        if (d > pull || d < 0.5) continue
        const s = PULL_SPEED * DT * (f.kind === 'boss' ? BOSS_PULL : 1)
        const m = s < d ? s : d
        f.x += (dx / d) * m
        f.y += (dy / d) * m
        this.clamp(f)
      }
      h.pulseIn -= DT
      if (h.pulseIn <= 1e-9 && h.pulsesLeft > 0) {
        h.pulsesLeft--
        h.pulseIn = 0.6
        const hit = this.foesIn(h.owner, h.x, h.y, h.radius)
        for (let j = 0; j < hit.length; j++) {
          const f = hit[j]!
          this.damage(h.src, f, h.dmgPerPulse, 'blackHole', 'shadow', false, f.x, this.bodyY(f))
        }
        hit.length = 0
      }
      h.left -= DT
      if (h.left > 1e-9) holes[w++] = h
    }
    holes.length = w
  }

  // ── Relics in battle ───────────────────────────────────────────────────────

  /**
   * The show-off prologue's aimed salvo: the damage multiplier that makes THIS fight,
   * with the salvo cast at `step`, end in a win with about `aim` of the player's HP
   * left. The fight is deterministic, so a handful of headless re-sims find it: a
   * doubling ladder to bracket the aim, then a bisection; the best WIN seen is kept
   * (a late tap, the line already below the aim, gets the strongest salvo).
   */
  aimMeteor(aim: number, step: number): number {
    const before = this.inputs.filter((i) => i.step <= step)
    const score = (x: number): number => {
      const r = simulateBattle(this.init, [...before, { step, action: 'meteor', scale: x }])
      return r.outcome === 'win' ? r.hpFrac.player : r.outcome === 'loss' ? -r.hpFrac.enemy : 0
    }
    let best = METEOR_SCALE_MAX
    let bestMiss = Infinity
    const note = (x: number, s: number): void => {
      if (s <= 0) return
      const miss = Math.abs(s - aim)
      if (miss < bestMiss - 1e-9) { best = x; bestMiss = miss }
    }
    let lo = 0
    let hi = -1
    for (let x = 0.5; x <= METEOR_SCALE_MAX; x *= 2) {
      const s = score(x)
      note(x, s)
      if (s >= aim) { hi = x; break }
      lo = x
    }
    if (hi > 0) {
      for (let i = 0; i < 9 && bestMiss > 0.02; i++) {
        const m = (lo + hi) / 2
        const s = score(m)
        note(m, s)
        if (s >= aim) hi = m
        else lo = m
      }
    }
    return Math.round(best * 1000) / 1000
  }

  castSideMeteor(ss: SideState, scale = 1): void {
    if (!ss.meteorOwned || ss.meteorFired) return
    if (ss.side === 'player' && this.stepIndex < this.readyStep) return
    ss.meteorFired = true
    if (ss.side === 'player') this.meteor.cast = true
    const M = RELIC_NUMBERS.meteor
    let dps = 0
    for (const u of ss.units) if (u.alive && u.counts) dps += u.atk / u.interval
    const each = (dps * M.dmgSecs * scale) / M.count
    const c = this.centroid(ss.foe)
    this.emit({ type: 'relic', side: ss.side, relic: 'meteor', x: c.x, y: c.y })
    const gap = at(M.interval)
    const fall = at(M.fallSecs)
    for (let i = 0; i < M.count; i++) {
      const dropStep = this.stepIndex + i * gap
      this.drops.push({ owner: ss, dropStep, impactStep: dropStep + fall, x: 0, y: 0, dmg: each, dropped: false })
    }
  }

  meteorPoint(owner: SideState, first: boolean): ArenaPoint {
    const foe = owner.foe
    let t: Unit | null = null
    if (first) t = this.densest(foe, RELIC_NUMBERS.meteor.radius)
    if (!t) {
      let n = 0
      for (const f of foe.units) if (this.valid(f)) n++
      if (n > 0) {
        let pick = this.rng.int(n)
        for (const f of foe.units) {
          if (!this.valid(f)) continue
          if (pick-- === 0) { t = f; break }
        }
      }
    }
    if (!t) return { x: owner.side === 'player' ? 70 : 30, y: 52 }
    return {
      x: t.x + (this.rng.next() - 0.5) * 6,
      y: t.y + (this.rng.next() - 0.5) * 6
    }
  }

  meteorImpact(d: Drop): void {
    const hit = this.foesIn(d.owner, d.x, d.y, RELIC_NUMBERS.meteor.radius)
    for (let i = 0; i < hit.length; i++) {
      const f = hit[i]!
      this.damage(null, f, d.dmg, 'meteor', 'fire', false, f.x, this.bodyY(f))
    }
    hit.length = 0
  }

  /** The line roars: +dmgBonus for `secs` from now. */
  warcry(ss: SideState): void {
    ss.warcryArmed = false
    ss.warcryEndStep = this.stepIndex + at(RELIC_NUMBERS.warcry.secs)
    const c = this.centroid(ss)
    this.emit({ type: 'relic', side: ss.side, relic: 'warcry', x: c.x, y: c.y })
  }

  legionCall(ss: SideState): void {
    const L = RELIC_NUMBERS.legionCall
    // The line's most common family (ties: the front-most), one rank below its average.
    const counts = emptyTraitLv() as unknown as Record<FamilyId, number>
    let family: FamilyId | null = null
    let rankSum = 0
    let n = 0
    for (const u of ss.units) {
      if (!u.counts || u.kind !== 'fighter' || !u.family) continue
      counts[u.family]++
      rankSum += u.rank
      n++
    }
    let bestC = 0
    for (const u of [...ss.units].sort((a, b) => a.slot - b.slot)) {
      if (!u.counts || !u.family) continue
      if (counts[u.family] > bestC) { bestC = counts[u.family]; family = u.family }
    }
    const fam: FamilyId = family ?? FAMILY_ORDER[0]!
    const rank = Math.max(1, Math.round(n ? rankSum / n : 1) - 1)
    const x = ss.side === 'player' ? 12 : 88
    const ids: number[] = []
    for (let i = 0; i < L.count; i++) {
      const y = 32 + i * 20
      const u = this.makeFighter(ss, fam, rank, -1, x, y, false, true, L.hpFrac, L.dmgFrac)
      u.lock = SPAWN_LOCK
      u.cd = u.interval * 0.5
      ids.push(u.id)
    }
    this.emit({ type: 'relic', side: ss.side, relic: 'legionCall', x, y: 52 })
    this.emit({ type: 'summon', side: ss.side, ids })
  }

  healRelics(): void {
    for (const ss of this.sides) {
      if (!ss.healArmed) continue
      let trigger: Unit | null = null
      for (const u of ss.units) {
        if (u.alive && u.counts && u.hp < u.maxHp * RELIC_NUMBERS.heal.threshold) { trigger = u; break }
      }
      if (!trigger) continue
      ss.healArmed = false
      this.emit({ type: 'relic', side: ss.side, relic: 'heal', x: trigger.x, y: this.bodyY(trigger) })
      for (const u of ss.units) if (u.alive) this.heal(u, u.maxHp * RELIC_NUMBERS.heal.healFrac, true)
    }
  }

  // ── Walkers & bosses ───────────────────────────────────────────────────────

  healPulse(u: Unit): void {
    const pulse = u.walkerId ? WALKER_DEFS[u.walkerId].healPulse : undefined
    if (!pulse) return
    u.pulseCd = pulse.every
    let any = false
    const r2 = pulse.radius * pulse.radius
    for (const a of u.ss.units) {
      if (!a.alive || a.hp <= 0 || a.hp >= a.maxHp) continue
      const dx = a.x - u.x
      const dy = a.y - u.y
      if (dx * dx + dy * dy > r2) continue
      if (!any) {
        any = true
        this.emit({ type: 'nova', x: u.x, y: this.bodyY(u), radius: pulse.radius, element: 'water', side: u.side })
      }
      this.heal(a, a.maxHp * pulse.frac, true)
    }
    if (!any) u.pulseCd = 0.5
  }

  /** Boss special state machine. True = it consumed this step (a tell). */
  bossSpecial(u: Unit): boolean {
    const sp = u.special!
    if (sp.kind === 'regen') return false
    if (u.telling > 0) {
      u.telling -= DT
      u.tell = u.telling > 1e-9 ? 1 - u.telling / u.tellTotal : 1
      if (u.telling <= 1e-9) {
        u.telling = 0
        u.tell = 0
        this.releaseSpecial(u)
      }
      return true
    }
    u.specialCd -= DT
    if (u.specialCd > 0 || !this.specialReady(u)) return false
    u.telling = sp.tell
    u.tellTotal = sp.tell
    u.tell = 0
    u.windup = 0
    u.swing = null
    const t = u.target
    if (this.valid(t)) {
      u.aimX = t.x
      u.aimY = t.y
    }
    return true
  }

  specialReady(u: Unit): boolean {
    const sp = u.special!
    if (sp.kind === 'spawn') {
      let n = 0
      for (const a of u.ss.units) if (a.parent === u && a.alive) n++
      return n < sp.maxAlive
    }
    const t = this.valid(u.target) ? u.target : this.pickTarget(u)
    if (!t) return false
    u.target = t
    const dx = t.x - u.x
    const dy = t.y - u.y
    const d = Math.sqrt(dx * dx + dy * dy)
    if (sp.kind === 'slam') return d <= sp.radius + t.radius
    if (sp.kind === 'breath') return d <= sp.length
    return true // burrow: any target
  }

  releaseSpecial(u: Unit): void {
    const sp = u.special!
    switch (sp.kind) {
      case 'spawn': {
        u.specialCd = sp.every
        let n = 0
        for (const a of u.ss.units) if (a.parent === u) n++
        const x = u.x + u.facing * (u.radius + 3)
        const y = u.y + (n % 2 === 0 ? 9 : -9)
        const c = this.makeWalker(u.ss, 'slime', u.level, -1, x, y, sp.hpFrac, sp.atkFrac)
        c.parent = u
        c.summoned = true
        c.lock = SPAWN_LOCK
        this.clamp(c)
        this.emit({ type: 'summon', side: u.side, ids: [c.id] })
        break
      }
      case 'slam': {
        u.specialCd = sp.every
        const x = u.x + u.facing * u.radius * 0.6
        this.nova(u.ss, u, x, u.y, sp.radius, 'stone', u.atk * sp.dmgMult, 'nova', 0, sp.stunSecs, sp.knockback)
        u.lunge = 1
        break
      }
      case 'breath': {
        u.specialCd = sp.every
        const t = this.valid(u.target) ? u.target : null
        const ax = (t ? t.x : u.aimX) - u.x
        const ay = (t ? t.y : u.aimY) - u.y
        const al = Math.sqrt(ax * ax + ay * ay) || 1
        const nx = ax / al
        const ny = ay / al
        this.emit({
          type: 'nova', x: u.x + nx * sp.length * 0.55, y: this.bodyY(u) + ny * sp.length * 0.55,
          radius: sp.length * 0.45, element: sp.element, side: u.side
        })
        for (const f of u.ss.foe.units) {
          if (!this.valid(f)) continue
          const dx = f.x - u.x
          const dy = f.y - u.y
          const d = Math.sqrt(dx * dx + dy * dy)
          if (d > sp.length + f.radius) continue
          if (d > 1e-6 && (dx * nx + dy * ny) / d < sp.cosHalfAngle) continue
          this.damage(u, f, u.atk * sp.dmgMult, 'splash', sp.element, false, f.x, this.bodyY(f))
          if (sp.burnFrac > 0) this.burn(f, u.atk * sp.burnFrac, sp.burnSecs, u)
          if (sp.slowSecs > 0) this.slow(f, sp.slowSecs)
        }
        u.lunge = 1
        break
      }
      case 'burrow': {
        u.specialCd = sp.every
        u.burrowed = true
        u.burrowLeft = sp.secs
        u.target = null
        break
      }
      case 'regen':
        break
    }
  }

  /** The worm surfaces under the foe that hits hardest. */
  erupt(u: Unit): void {
    const sp = u.special
    u.burrowLeft = 0
    u.burrowed = false
    if (!sp || sp.kind !== 'burrow') return
    let best: Unit | null = null
    let bestA = -1
    for (const f of u.ss.foe.units) {
      if (!this.valid(f)) continue
      const a = f.atk / f.interval
      if (a > bestA) { bestA = a; best = f }
    }
    if (best) {
      u.x = best.x - u.facing * 3
      u.y = best.y
      this.clamp(u)
      u.target = best
    }
    this.nova(u.ss, u, u.x, u.y, sp.radius, 'stone', u.atk * sp.dmgMult, 'nova', 0, sp.stunSecs, sp.knockback)
    u.cd = u.interval * 0.5
    u.lunge = 1
  }

  // ── Space ──────────────────────────────────────────────────────────────────

  /** Soft separation: overlapping bodies ease apart (big bodies move less).
   *  Pushes are accumulated over every pair first, then applied — order-free. */
  separate(): void {
    const ents = this.entities
    const n = ents.length
    for (let i = 0; i < n; i++) {
      const a = ents[i]!
      if (!a.alive || a.burrowed) continue
      for (let j = i + 1; j < n; j++) {
        const b = ents[j]!
        if (!b.alive || b.burrowed) continue
        let dx = b.x - a.x
        let dy = b.y - a.y
        const min = a.radius + b.radius
        const d2 = dx * dx + dy * dy
        if (d2 >= min * min) continue
        let d = Math.sqrt(d2)
        if (d < 1e-6) {
          // Exactly stacked: part them vertically, the older body upward.
          dx = 0
          dy = 1
          d = 1
        }
        const push = (min - d) * 0.5
        const ma = a.radius * a.radius
        const mb = b.radius * b.radius
        const wa = mb / (ma + mb)
        const ux = dx / d
        const uy = dy / d
        a.sx -= ux * push * wa
        a.sy -= uy * push * wa
        b.sx += ux * push * (1 - wa)
        b.sy += uy * push * (1 - wa)
      }
    }
    for (let i = 0; i < n; i++) {
      const u = ents[i]!
      if (u.sx !== 0 || u.sy !== 0) {
        u.x += u.sx
        u.y += u.sy
        u.sx = 0
        u.sy = 0
        this.clamp(u)
      }
    }
  }

  // ── Deaths & the end ───────────────────────────────────────────────────────

  deaths(): void {
    const ents = this.entities
    for (let i = 0; i < ents.length; i++) {
      const u = ents[i]!
      if (!u.alive || u.hp > 0) continue
      const ss = u.ss
      if (u.status.revivePending) {
        for (const a of ss.units) a.status.revivePending = false
        u.hp = u.maxHp * RELIC_NUMBERS.reviveGuard.hpFrac
        this.clearStatus(u)
        this.emit({ type: 'relic', side: ss.side, relic: 'reviveGuard', x: u.x, y: this.bodyY(u) })
        this.emit({ type: 'revive', target: u.id })
        continue
      }
      const burning = u.status.burn > 0
      u.alive = false
      u.hp = 0
      u.shield = 0
      u.lunge = 0
      u.tell = 0
      u.windup = 0
      u.swing = null
      u.telling = 0
      this.clearStatus(u)
      this.emit({ type: 'death', target: u.id, side: u.side, x: u.x, y: u.y })
      if (u.counts && !u.backRow) this.promoteBackRow(ss)
      // Ember 4-trait: a burning enemy bursts onto its own neighbours.
      if (burning && ss.foe.explode) {
        const E = TRAIT_DEFS.ember.l4
        this.nova(ss.foe, u.burnSrc, u.x, this.bodyY(u), E.explodeRadius * ss.foe.explodeRadiusMul, 'fire', u.maxHp * E.explodeFrac, 'explode', 0, 0, 0)
      }
      // Wild 4 / 5, Phoenix, Grovewarden: the first of that line to fall sprout back.
      const sp = u.family ? ss.sprouts[u.family] : undefined
      if (sp && sp.left > 0 && !u.summoned) {
        sp.left--
        u.sproutFrac = sp.frac
        u.sproutStep = this.stepIndex + at(TRAIT_DEFS.wild.l4.delay)
      }
    }
  }

  clearStatus(u: Unit): void {
    const st = u.status
    st.burn = 0
    st.poison = 0
    st.slow = 0
    st.frozen = 0
    st.stunned = 0
    u.burnDps = 0
    u.poisonDps = 0
    u.poisonStacks = 0
    u.burnAcc = 0
    u.poisonAcc = 0
  }

  standing(ss: SideState): boolean {
    for (const u of ss.units) if (u.alive || u.sproutStep >= 0) return true
    return false
  }

  hpFrac(ss: SideState): number {
    if (!(ss.startHp > 0)) return 0
    let s = 0
    for (const u of ss.units) if (u.counts && u.alive && u.hp > 0) s += u.hp + u.shield
    const f = s / ss.startHp
    return f > 1 ? 1 : f < 0 ? 0 : f
  }

  checkEnd(): void {
    if (this.over) return
    const p = this.standing(this.player)
    const e = this.standing(this.enemy)
    if (!p || !e) {
      this.finish(p ? 'win' : e ? 'loss' : 'draw')
      return
    }
    if (this.stepIndex >= MAX_STEPS) {
      const hp = this.hpFrac(this.player)
      const he = this.hpFrac(this.enemy)
      this.finish(hp > he + 1e-9 ? 'win' : he > hp + 1e-9 ? 'loss' : 'draw')
    }
  }

  finish(outcome: 'win' | 'loss' | 'draw'): void {
    this.over = true
    for (const p of this.projectiles) this.pool.push(p)
    this.projectiles.length = 0
    this.drops.length = 0
    this.holes.length = 0
    const survivors = (ss: SideState): number => {
      let n = 0
      for (const u of ss.units) if (u.counts && u.alive) n++
      return n
    }
    const mvp = (ss: SideState): BattleResult['mvp']['player'] => {
      let best: Unit | null = null
      for (const u of ss.units) if (u.dealt > 0 && (!best || u.dealt > best.dealt)) best = u
      return best ? { entityId: best.id, look: best.look, damage: best.dealt } : null
    }
    this.result = {
      outcome,
      duration: this.stepIndex / BATTLE_HZ,
      steps: this.stepIndex,
      hpFrac: { player: this.hpFrac(this.player), enemy: this.hpFrac(this.enemy) },
      survivors: { player: survivors(this.player), enemy: survivors(this.enemy) },
      damageDealt: { player: this.player.dealt, enemy: this.enemy.dealt },
      healed: { player: this.player.healed, enemy: this.enemy.healed },
      shieldAbsorbed: { player: this.player.absorbed, enemy: this.enemy.absorbed },
      mvp: { player: mvp(this.player), enemy: mvp(this.enemy) },
      traits: { player: this.player.traitList.slice(), enemy: this.enemy.traitList.slice() },
      suddenDeath: this.suddenDeath
    }
    this.emit({ type: 'end', result: this.result })
  }

  emit(e: BattleEvent): void {
    if (this.rec) this.events.push(e)
  }
}

