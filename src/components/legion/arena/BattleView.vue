<script setup lang="ts">
import { runeIconSrc } from '@/use/useRuneKit'
/**
 * BattleView — plays ONE deterministic legion battle (plan §3.1 / §3.2c).
 *
 * Hot path (MIW's BattleArena rules, kept):
 *   • ONE rAF drives everything: `director.frame()` steps the sim at
 *     speed × realDt (frozen while `paused`), then transforms / HP bars are
 *     written straight to the DOM. Vue only mounts entities (start, summons).
 *   • Sim steps are 30 Hz; the screen interpolates between the last two steps,
 *     so units and projectiles glide at 60+ fps and at the lab's 0.25×.
 *   • Events drained each frame become juice: lunges (wind-up → strike, ranged
 *     recoil), pooled projectiles (animated flight sheets > static sprites >
 *     glowing dot; water rides a tinted ice shard), impact splitter sheets,
 *     pooled damage numbers, hit flashes, status overlays, chain bolts, novas,
 *     black holes, meteors, shields, revive wings, spectral summons, slime
 *     births, executes, knockbacks, MIW's shatter-on-death, boss tells (slam /
 *     breath / burrow / birth), throttled SFX and screenshake.
 *   • Delayed effects run on a pausable FX clock, sim-timed ones (meteor
 *     impacts, black holes) on the sim clock, and every animation is paused
 *     with the game — an ad never lets the fight tick on underneath.
 *   • PAINTED ART (art-todo.md): every effect the arena draws in CSS has a
 *     painted stand-in slot — 3×3 sheets for the heal burst, Wild's regrowth,
 *     the frost nova, revive, the Legion Call portal, execute and Tide's
 *     water flight + splash; single sprites for the black-hole vortex (spun
 *     here), the melee slash, the heal plus and the ground decals. Each one plays its painting once it
 *     lands and keeps its CSS drawing until then, in the same box, animated by
 *     transform / opacity / stepped background-position only (PERF-LEDGER).
 *
 * Sim geometry (battle.ts RENDERER NOTES): entity (x, y) is the FEET; hits,
 * projectiles, chains and heals are at body height (y − BODY_RISE × scale).
 *
 * The view is keyed by its battle: a new battle = a fresh component.
 */
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import useSounds from '@/use/useSound'
import { artSrc, shippedSrc } from '@/use/useArtOverrides'
import type { ElementKind } from '@/game/ingredients'
import type { ArtKey } from '@/game/artCatalogue'
import { isVfxSprite, paintVfxSheet, paintVfxSprite } from '@/game/vfxPainters'
import type { BattleEntity, BattleEvent, BattleInput, BattleResult, BattleOutcome, FamilyId, RelicId, Side } from '@/game/legion/types'
import { PLAYER_SLOT_POS } from '@/game/legion/layout'
import { BLACK_HOLE_SECS, METEOR_FALL_SECS, BODY_RISE } from '@/game/legion/battle'
import { RELIC_NUMBERS } from '@/game/legion/relics'
import { BOSS_DEFS, type BossSpecial } from '@/game/legion/enemies'
import { ArenaUnitLayer, CanvasUnit, NO_POSE, img as canvasImg, pose as mkPose, type Pose } from '@/components/legion/arena/arenaCanvas'
import { runeKitSrc } from '@/use/useRuneKit'
import IconMovie from '@/components/icons/IconMovie.vue'
import { canPick2x, speedAdGated, speedBoostMs, speedGiftPending, SPEED_BOOST_MS, tickSpeedBoost, twoXNeedsAd } from '@/use/useBattleSpeed'
import { lowFx, lowRes, noteBattleFrame } from '@/use/useQuality'
import VsBanner from '@/components/legion/arena/VsBanner.vue'
import ResultBanner from '@/components/legion/arena/ResultBanner.vue'
import FamilyGlyph from '@/components/legion/FamilyGlyph.vue'
import { BattleDirector, type DirectorPhase } from '@/components/legion/arena/battleDirector'
import { FxClock } from '@/components/legion/arena/fxClock'
import { ArenaParticles } from '@/components/legion/arena/arenaParticles'
import { createArenaSfx, impactKindFor } from '@/components/legion/arena/arenaSfx'
import { FOURTH_DOWN, FOURTH_UP } from '@/use/legionSfxPitch'
import { publishBattleEvents } from '@/use/lessons/battleTap'
import TapFinger from '@/components/atoms/TapFinger.vue'
import { adChordAvailable, registerArmyBarChordTap } from '@/use/useAdDebugChord'
import type { ArenaBattle, ArenaOpponent, CreateBattleFn, PortalState } from '@/components/legion/arena/arenaTypes'
import {
  PORTAL_POS, SLOWMO_SECS, SLOWMO_RATE, SLOWMO_WIN_SECS, SLOWMO_WIN_RATE, WALK_BACK_SECS, RELIC_ART, RELIC_ACCENT,
  ELEMENT_GLOW, familyColor, projectileArt, impactArt, ownProjectileArt, ownImpactArt, hitVariant, fmtAmount, introProgress,
  easeOutCubic, easeOutBack, easeInOutCubic, clamp01, bossArt, type NumVariant,
  lookArtKey, isMirrored, lookVariant, familyColorDeep
} from '@/components/legion/arena/arenaLook'

const props = withDefaults(defineProps<{
  battle: ArenaBattle
  /** Sim speed multiplier (1 / 2; the lab also uses 0.25). */
  speed?: number
  /** Freeze everything (ads, hidden tab, modals, the lab's pause). */
  paused?: boolean
  opponent?: ArenaOpponent | null
  /** Enables the look-ahead copy that plays the killing blow in slow motion. */
  factory?: CreateBattleFn | null
  /** Inputs the battle was created with (reload replays) — for the look-ahead. */
  replay?: readonly BattleInput[]
  /** Reload in recap: jump to the final frame, no intro, no banner, no finish. */
  hold?: boolean
  skipIntro?: boolean
  showSpeed?: boolean
  speedFresh?: boolean
  /** The meteor input is already recorded (replay): the button only shows its state. */
  meteorLocked?: boolean
  /** Render the in-arena HUD (speed toggle, meteor, side HP bars). */
  hud?: boolean
  /** The show-off prologue's one-time meteor: the button bounces hard and a hand taps it. */
  meteorCoach?: boolean
}>(), {
  speed: 1, paused: false, opponent: null, factory: null, replay: () => [], hold: false, skipIntro: false,
  showSpeed: false, speedFresh: false, meteorLocked: false, hud: true, meteorCoach: false
})

const emit = defineEmits<{
  (e: 'finished', result: BattleResult): void
  (e: 'portal', state: PortalState): void
  (e: 'pickSpeed', speed: 1 | 2): void
  (e: 'meteorCast', input: BattleInput): void
  (e: 'phase', phase: DirectorPhase): void
}>()

const { t } = useI18n()
const { playSound } = useSounds()
const sfx = createArenaSfx((name, vol, pitch) => { playSound(name, vol, pitch) })

const rootEl = ref<HTMLElement | null>(null)
const worldEl = ref<HTMLElement | null>(null)
const fxEl = ref<HTMLElement | null>(null)
const decalEl = ref<HTMLElement | null>(null)
const chainSvg = ref<SVGSVGElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
/** The arena's unit layer: every battle unit drawn on one canvas (arenaCanvas.ts). */
const unitCanvasEl = ref<HTMLCanvasElement | null>(null)
const layer = new ArenaUnitLayer()
const unitSrc = (u: CanvasUnit): string | null => artSrc(lookArtKey(u.look))

// ─── The portal (owner, 2026-12-15) ─────────────────────────────────────────
// Its vortex is drawn on the unit canvas, depth-sorted at its ground line, so
// back-row enemies stand behind it. It opens while the enemies come out (the
// intro's flare) and while they walk back, and shrinks away for the fight.
let portalState: PortalState = 'dormant'
const PORTAL_K: Record<PortalState, number> = { dormant: 0, flare: 1, open: 0, closing: 0.7 }
const PORTAL_ALPHA: Record<PortalState, number> = { dormant: 0, flare: 1, open: 0.72, closing: 0.6 }
const setPortal = (s: PortalState): void => {
  portalState = s
  emit('portal', s)
}
const tickPortal = (dt: number): void => {
  const p = layer.portal ?? (layer.portal = { x: 0, y: 0, img: null, k: 0, alpha: 0, boss: false })
  p.x = X(PORTAL_POS.x)
  p.y = Y(PORTAL_POS.y)
  p.img = canvasImg(artSrc('arena-portal'))
  p.boss = !!props.opponent?.boss
  // ~0.5 s to open (an overshooting pop on the way up), ~0.6 s to shrink away
  const want = PORTAL_K[portalState]
  const e = 1 - Math.exp(-dt * (want > p.k ? 7 : 5))
  p.k += (want - p.k) * e
  if (p.k < 0.01 && want === 0) p.k = 0
  p.alpha += (PORTAL_ALPHA[portalState] - p.alpha) * e
}
const refreshLayerArt = (): void => {
  layer.art = {
    portrait: null,
    // kit 16 (images/legion/fx) first; the older status paintings while a file is absent
    flame: shippedSrc('images/legion/fx/ember.webp') ?? artSrc('status-flame'),
    bubble: shippedSrc('images/legion/fx/bubble-poison.webp') ?? artSrc('status-bubble'),
    ice: artSrc('status-ice'),
    shield: shippedSrc('images/legion/fx/status-shield.webp') ?? artSrc('status-shield'),
    stun: artSrc('status-stun'),
    frozenCrust: shippedSrc('images/legion/fx/status-frozen.webp'),
    dizzy: shippedSrc('images/legion/fx/status-dizzy.webp'),
    wings: artSrc('revive-wings'), crest: artSrc('spell-defender'),
    hpFrame: runeKitSrc('unitbar-frame'), hpFill: runeKitSrc('hp-fill'),
    // kit 17 (owner 2026-12-16): the fancier per-side frames, laid OVER the fill
    hpFrameHero: runeKitSrc('unitbar-frame-hero'), hpFrameFoe: runeKitSrc('unitbar-frame-foe'),
    rankGem: runeKitSrc('rank-gem'), rankGemRing: runeKitSrc('rank-gem-ring'), rankCapsule: runeKitSrc('rank-capsule')
  }
}
/** Health as a clip: keep the left part (`cutRight`) or the right part (`cutLeft`). */
const cutRight = (f: number): string => `inset(0 ${((1 - Math.min(1, Math.max(0, f))) * 100).toFixed(2)}% 0 0)`
const cutLeft = (f: number): string => `inset(0 0 0 ${((1 - Math.min(1, Math.max(0, f))) * 100).toFixed(2)}%)`
const barPFill = ref<HTMLElement | null>(null)
const barPTrail = ref<HTMLElement | null>(null)
const barEFill = ref<HTMLElement | null>(null)
const barETrail = ref<HTMLElement | null>(null)

const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The sim's render hints beyond the contract entity (battle.ts `SimEntity`). */
type SimLike = BattleEntity & { tell?: number; burrowed?: boolean }

// ─── Timeline ────────────────────────────────────────────────────────────────
const clock = new FxClock()
const particles = new ArenaParticles(240)
particles.thin = reduced || lowFx.value
// #perf-1: weak devices (or Options → Reduced) still the unit layer's idle
// motion and thin the particles; LegionScene pauses the ambient CSS around it.
watch(lowFx, (on) => {
  particles.thin = reduced || on
  layer.reduced = reduced || on
  if (oneCanvas.value !== (reduced || on)) {
    oneCanvas.value = reduced || on
    ctx?.clearRect(0, 0, boxW, boxH)
  }
})
watch(lowRes, () => cacheRect())

const outcome = ref<BattleOutcome | null>(null)
const bannerGone = ref(false)
const vsShown = ref(false)
const fightPop = ref(false)
const sdBanner = ref(false)
const suddenDeath = ref(false)
const slowmo = ref(false)
/** A WIN's bullet time: the camera pushes in on the last foe (`--zo-x/y`). */
const slowmoWin = ref(false)
const zoomOrigin = ref({ x: 50, y: 55 })
const returning = ref(false)
const warcrySide = ref<Record<Side, boolean>>({ player: false, enemy: false })
let started = false

const director = new BattleDirector(props.battle, {
  onFight: () => onFight(),
  onEvents: (evs) => handleEvents(evs),
  onSlowmo: (win) => onSlowmo(win),
  onOver: () => onOver(),
  onBanner: (r) => onBanner(r),
  onFinish: (r) => onFinish(r)
}, { skipIntro: props.skipIntro, hold: props.hold, factory: props.factory, replay: props.replay })

// ─── Entities (Vue mounts them; the rAF moves them) ─────────────────────────
const ents = shallowRef<BattleEntity[]>([...props.battle.entities])
const entById = new Map<number, BattleEntity>()
const indexEntities = (): void => { for (const e of props.battle.entities) entById.set(e.id, e) }
indexEntities()

type SpecialKind = BossSpecial['kind']

interface EntView {
  e: SimLike
  /** The empty lesson anchor box (the unit itself is drawn on the canvas). */
  root: HTMLElement
  cu: CanvasUnit
  special: SpecialKind | null
  /** Sim position at the previous / latest observed step (interpolation). */
  px: number
  py: number
  cx: number
  cy: number
  /** Last drawn position (arena units). */
  dx: number
  dy: number
  z: number
  hpW: number
  shW: number
  lunge: number
  /** The lunge is in its wind-up (rising) rather than the strike / recoil (decaying). */
  rising: boolean
  pose: Pose
  tell: number
  tellEl: HTMLElement | null
  burrowed: boolean
  moundEl: HTMLElement | null
  bits: number
  vel: number
  moving: boolean
  hidden: boolean
  landed: boolean
  opa: number
  flashAt: number
  healAt: number
}
const views = new Map<number, EntView>()
const refFns = new Map<number, (el: unknown) => void>()

const attach = (id: number, el: HTMLElement): void => {
  const cur = views.get(id)
  if (cur && cur.root === el) return
  const e = entById.get(id) as SimLike | undefined
  if (!e) return
  if (cur) layer.units = layer.units.filter((u) => u !== cur.cu)
  const cu = new CanvasUnit({
    look: e.look, side: e.side, family: e.family, rank: e.rank, scale: e.scale,
    summoned: e.summoned && e.look.kind === 'fighter', variant: lookVariant(e.look, e.side),
    color: e.family ? familyColor(e.family) : e.side === 'enemy' ? '#ff5a5a' : '#8fd3ff',
    colorDeep: e.family ? familyColorDeep(e.family) : '#3a0c10', showPips: true
  })
  cu.anchor = el.querySelector<HTMLElement>('.au')
  cu.pipsAnchor = el.querySelector<HTMLElement>('[data-rank-pips]')
  cu.x = X(e.x)
  cu.y = Y(e.y)
  cu.facing = e.facing
  cu.mirrored = isMirrored(e.look, e.facing)
  layer.units.push(cu)
  views.set(id, {
    e, root: el, cu,
    special: e.look.kind === 'boss' ? BOSS_DEFS[e.look.boss]?.special.kind ?? null : null,
    px: e.x, py: e.y, cx: e.x, cy: e.y, dx: e.x, dy: e.y,
    z: -1, hpW: -1, shW: -1, lunge: 0, rising: false, pose: { ...NO_POSE }, tell: 0, tellEl: null, burrowed: false, moundEl: null,
    bits: 0, vel: 0, moving: false, hidden: false, landed: false, opa: -1, flashAt: -1e9, healAt: -1e9
  })
  if (started && e.summoned) {
    if (e.look.kind === 'fighter') cu.rise(clock.now)
    else cu.birth(clock.now)
  }
  dirty = true
}
const entRef = (id: number): ((el: unknown) => void) => {
  let fn = refFns.get(id)
  if (!fn) {
    fn = (el: unknown) => {
      if (el instanceof HTMLElement) attach(id, el)
      else {
        const v = views.get(id)
        if (v) layer.units = layer.units.filter((u) => u !== v.cu)
        views.delete(id)
      }
    }
    refFns.set(id, fn)
  }
  return fn
}

// ─── Geometry ────────────────────────────────────────────────────────────────
let boxW = 0
let boxH = 0
/** One unit's box edge in px — mirrors the CSS `--u`. */
let uPx = 56
let ctx: CanvasRenderingContext2D | null = null
/** #perf-2: on the reduced tier the particles draw into the unit canvas (one
 *  canvas and one composited layer fewer); the particle canvas sits empty. */
const oneCanvas = ref(reduced || lowFx.value)
let dirty = true

const cacheRect = (): void => {
  const el = rootEl.value
  if (!el) return
  boxW = el.clientWidth
  boxH = el.clientHeight
  uPx = Math.max(36, Math.min(120, Math.min(boxW * 0.175, boxH * 0.21)))
  const c = canvasEl.value
  if (c && boxW && boxH) {
    // Native up to 3× (never under the display's ratio); 1× only as the weak tier's
    // second step (`lowRes`). The 2× cap measured no faster on a 3× phone (see ParticleCanvas).
    const dpr = lowRes.value ? 1 : Math.min(3, window.devicePixelRatio || 1)
    c.width = Math.round(boxW * dpr)
    c.height = Math.round(boxH * dpr)
    ctx = c.getContext('2d')
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  layer.u = uPx
  const uc = unitCanvasEl.value
  if (uc && boxW && boxH) layer.attach(uc, boxW, boxH, lowRes.value)
  dirty = true
}
const X = (x: number): number => (x / 100) * boxW
const Y = (y: number): number => (y / 100) * boxH
/** Arena-units from the feet to the sim's body point. */
const rise = (scale = 1): number => BODY_RISE * scale
/** Arena-units from the feet to just above the painted head. */
const headDy = (scale = 1): number => Math.max(rise(scale) * 1.9, boxH ? (0.98 * uPx * scale / boxH) * 100 : 14)
const pxToX = (px: number): number => (boxW ? (px / boxW) * 100 : 0)
const shakeScale = (): number => Math.max(0.6, Math.min(1.8, uPx / 56))

// ─── Status classes ──────────────────────────────────────────────────────────
// Status bits, in arenaCanvas.ts's `ST` order (burn poison slow frozen stun marked taunt revive shield warcry).
const warcryUntil: Record<Side, number> = { player: -1, enemy: -1 }
const statusBits = (e: SimLike): number => {
  if (!e.alive || e.burrowed || returning.value) return 0
  const s = e.status
  let b = 0
  if (s.burn > 0) b |= 1
  if (s.poison > 0) b |= 2
  if (s.slow > 0) b |= 4
  if (s.frozen > 0) b |= 8
  if (s.stunned > 0) b |= 16
  if (s.marked) b |= 32
  if (s.taunt) b |= 64
  if (s.revivePending) b |= 128
  if (e.shield > 0.5) b |= 256
  if (warcryUntil[e.side] > props.battle.t) b |= 512
  return b
}
const applyBits = (v: EntView, b: number): void => {
  const diff = b ^ v.bits
  if (!diff) return
  v.cu.bits = b
  v.bits = b
}

// ─── WAAPI helper (DOM effects, numbers): new animations honour bullet time ──
let animRate = 1
const anim = (el: Element | null | undefined, kf: Keyframe[], opts: KeyframeAnimationOptions): Animation | null => {
  if (!el || typeof (el as HTMLElement).animate !== 'function') return null
  const a = (el as HTMLElement).animate(kf, opts)
  if (animRate !== 1) a.playbackRate = animRate
  return a
}
const setAnimRate = (r: number): void => {
  animRate = r
  const root = rootEl.value
  if (!root || typeof root.getAnimations !== 'function') return
  for (const a of root.getAnimations({ subtree: true })) a.playbackRate = r
}

// ─── Dynamic FX elements (unscoped `.lgx-*` styles at the bottom) ────────────
let liveFx = 0
const FX_CAP = 90
/**
 * The battle effects painted in the Rune Forge hand (art-todo PAINT QUEUE,
 * kit sheet 15, 2026-12-16): an effect whose class is listed here wears its
 * painting the moment the file ships — `lgx-painted` drops the CSS drawing,
 * `lgx-tinted` fills a WHITE painting with the effect's own `--c` through a
 * mask (a radial white-hot core, or a linear one for the breath cone). The
 * last listed class of an element wins (`lgx-flash-ring lgx-taunt`).
 */
const PAINTED_FX: Record<string, { art: string; tint?: 'radial' | 'linear' }> = {
  'lgx-traitring': { art: 'fx/ring-trait', tint: 'radial' },
  'lgx-flash-ring': { art: 'fx/ring-trait', tint: 'radial' },
  'lgx-taunt': { art: 'ui/ground/taunt' },
  'lgx-nova': { art: 'fx/ring-nova', tint: 'radial' },
  'lgx-nova-dome': { art: 'fx/ring-nova', tint: 'radial' },
  'lgx-meteor-target': { art: 'fx/ring-meteor' },
  'lgx-tell': { art: 'fx/ring-boss-tell' },
  'lgx-warcry': { art: 'fx/ring-warcry' },
  'lgx-stunpop': { art: 'fx/burst-stun' },
  'lgx-ko-flash': { art: 'fx/burst-ko' },
  'lgx-pop': { art: 'fx/burst-hit', tint: 'radial' },
  'lgx-breath': { art: 'fx/cone-breath', tint: 'linear' },
  // kit 16
  'lgx-tell-orb': { art: 'fx/orb-charge', tint: 'radial' },
  'lgx-tell-goo': { art: 'fx/goo-glow' },
  'lgx-bh-ground': { art: 'fx/ring-void' }
}
const paintedFx = (cls: string): { cls: string; art: string } | null => {
  const tokens = cls.split(' ')
  for (let i = tokens.length - 1; i >= 0; i--) {
    const p = PAINTED_FX[tokens[i]!]
    if (!p) continue
    const src = shippedSrc(`images/legion/${p.art}.webp`)
    if (!src) return null
    return { cls: `lgx-painted${p.tint ? ` lgx-tinted lgx-tinted--${p.tint}` : ''}`, art: `url("${src}")` }
  }
  return null
}

const makeFx = (cls: string, x: number, y: number, style?: Record<string, string>, html?: string, layer?: HTMLElement | null): HTMLElement | null => {
  const host = layer ?? fxEl.value
  if (!host || liveFx >= FX_CAP) return null
  const el = document.createElement('div')
  const paint = paintedFx(cls)
  el.className = paint ? `lgx ${cls} ${paint.cls}` : `lgx ${cls}`
  el.style.left = `${x.toFixed(2)}%`
  el.style.top = `${y.toFixed(2)}%`
  if (paint) el.style.setProperty('--art', paint.art)
  if (style) for (const k in style) el.style.setProperty(k, style[k]!)
  if (html) el.innerHTML = html
  host.appendChild(el)
  liveFx++
  if (animRate !== 1 && typeof el.getAnimations === 'function') for (const a of el.getAnimations()) a.playbackRate = animRate
  return el
}
const dropFx = (el: HTMLElement | null): void => {
  if (!el || !el.isConnected) return
  el.remove()
  liveFx--
}
const spawnFx = (cls: string, x: number, y: number, lifeMs: number, style?: Record<string, string>, html?: string): HTMLElement | null => {
  const el = makeFx(cls, x, y, style, html)
  if (el) clock.after(lifeMs, () => dropFx(el))
  return el
}
const px = (n: number): string => `${n.toFixed(0)}px`

/** `url(...)` for a CSS background. */
const cssUrl = (src: string): string => `url(${src})`

/**
 * Play a painted 3×3 effect sheet once at (x, y), `size` px square, stepping
 * its nine frames over `ms` (stepped `background-position`, the shipped
 * impact sheets' own path) — or return null while the painting is missing,
 * and the caller draws its CSS effect instead. `cls` adds placement classes.
 */
const playSheet = (key: ArtKey, x: number, y: number, size: number, ms: number, cls = ''): HTMLElement | null => {
  const src = artSrc(key)
  if (!src) return null
  return spawnFx(`lgx-sheetfx ${cls}`, x, y, ms, {
    width: px(size), height: px(size), 'background-image': cssUrl(src), 'animation-duration': `${ms}ms`
  })
}

/**
 * Tide's water has no painting yet, and no drawing either — only a hue-rotated
 * ICE shard borrowed from Frost. Its procedural painters (the very references
 * the paintings will be made from, `vfxPainters.ts`) are the better stand-in,
 * so each is baked once per page into a 384 × 384 sheet and used instead. A data: URL, not a blob:
 * one — the CSP allows `img-src data:` only. A painting at the key still wins;
 * a context that cannot bake leaves the ice borrow.
 */
const bakedSheets = new Map<ArtKey, string | null>()
const bakedSheet = (key: ArtKey): string | null => {
  if (bakedSheets.has(key)) return bakedSheets.get(key)!
  let url: string | null = null
  try {
    const sprite = isVfxSprite(key)
    const cv = document.createElement('canvas')
    cv.width = cv.height = sprite ? 128 : 384
    const g = cv.getContext('2d')
    if (g && (sprite ? paintVfxSprite(g, key, 128) : paintVfxSheet(g, key, 128))) url = cv.toDataURL('image/png')
  } catch {
    url = null
  }
  bakedSheets.set(key, url)
  return url
}

/** A painted single sprite for a CSS effect's box: the style overrides that
 *  put the painting in, or null to keep the CSS drawing. */
const spriteStyle = (key: ArtKey, style: Record<string, string> = {}): Record<string, string> | null => {
  const src = artSrc(key)
  return src ? { ...style, 'background-image': cssUrl(src) } : null
}

// ─── Damage-number pool ──────────────────────────────────────────────────────
const NUM_POOL = 40
const numEls: (HTMLElement | null)[] = Array.from({ length: NUM_POOL }, () => null)
const numFree: boolean[] = Array.from({ length: NUM_POOL }, () => true)
const numRefs = Array.from({ length: NUM_POOL }, (_, i) => (el: unknown) => { numEls[i] = el instanceof HTMLElement ? el : null })

/** Arena-y just below the army bars — numbers and pops stay clear of the HUD. */
const topClear = (): number => (boxH ? (Math.max(40, Math.min(60, boxH * 0.105)) + 22) / boxH * 100 : 15)

const popNumber = (x: number, rawY: number, amount: number, variant: NumVariant): void => {
  if (!(amount >= 0.5)) return
  const y = Math.max(topClear(), rawY)
  const i = numFree.indexOf(true)
  if (i < 0) return
  const el = numEls[i]
  if (!el) return
  numFree[i] = false
  el.textContent = (variant === 'heal' ? '+' : '') + fmtAmount(amount) + (variant === 'crit' || variant === 'execute' ? '!' : '')
  el.className = `bv-num num-${variant}`
  el.style.left = `${x.toFixed(2)}%`
  el.style.top = `${y.toFixed(2)}%`
  // Spread stacked numbers: a brawl pops several on one head in a beat.
  const drift = (Math.random() - 0.5) * uPx * 0.7
  el.style.marginTop = `${((Math.random() - 0.5) * uPx * 0.25).toFixed(1)}px`
  const big = variant === 'crit' || variant === 'execute' || variant === 'blast'
  const dur = variant === 'heal' ? 1000 : big ? 950 : 780
  const s0 = big ? 0.4 : 0.55
  const s1 = big ? 1.35 : 1.1
  const lift = variant === 'heal' ? uPx * 0.9 : uPx * 0.75
  anim(el, [
    { opacity: 0, transform: `translate(-50%, -50%) scale(${s0})` },
    { opacity: 1, transform: `translate(calc(-50% + ${(drift * 0.3).toFixed(1)}px), calc(-50% - ${(lift * 0.3).toFixed(1)}px)) scale(${s1})`, offset: 0.16 },
    { opacity: 1, transform: `translate(calc(-50% + ${(drift * 0.7).toFixed(1)}px), calc(-50% - ${(lift * 0.7).toFixed(1)}px)) scale(${big ? 1.2 : 1})`, offset: 0.62 },
    { opacity: 0, transform: `translate(calc(-50% + ${drift.toFixed(1)}px), calc(-50% - ${lift.toFixed(1)}px)) scale(${big ? 1.05 : 0.9})` }
  ], { duration: dur, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' })
  clock.after(dur, () => { numFree[i] = true })
}

// ─── Projectile pool ─────────────────────────────────────────────────────────
const PROJ_POOL = 24
interface ProjSlot { el: HTMLElement | null; art: HTMLElement | null; id: number; gen: number; px: number; py: number; cx: number; cy: number; rot: number }
const projSlots: ProjSlot[] = Array.from({ length: PROJ_POOL }, () => ({ el: null, art: null, id: -1, gen: 0, px: 0, py: 0, cx: 0, cy: 0, rot: 0 }))
const projRefs = Array.from({ length: PROJ_POOL }, (_, i) => (el: unknown) => {
  const s = projSlots[i]!
  s.el = el instanceof HTMLElement ? el : null
  s.art = s.el ? s.el.querySelector<HTMLElement>('.bv-proj-art') : null
})
const projById = new Map<number, ProjSlot>()
/** Shooter scale per projectile (from its `shot`): a dragon's fireball is big. */
const projScale = new Map<number, number>()
let projGen = 0

const setupProj = (s: ProjSlot, element: ElementKind, scale: number): void => {
  if (!s.el || !s.art) return
  const a = projectileArt(element)
  // An element's OWN painted flight (water) wins over the tinted borrow.
  const own = ownProjectileArt(element)
  const ownSrc = own ? artSrc(own) ?? bakedSheet(own) : null
  const animSrc = ownSrc ?? (a.anim ? artSrc(a.anim) : null)
  const stillSrc = !animSrc && a.still ? artSrc(a.still) : null
  s.el.className = `bv-proj ${animSrc ? 'pk-anim' : stillSrc ? 'pk-still' : 'pk-dot'}`
  s.el.style.setProperty('--pc', a.glow)
  s.el.style.setProperty('--ps', String(Math.max(0.8, Math.min(1.9, scale))))
  s.art.style.backgroundImage = animSrc ? `url(${animSrc})` : stillSrc ? `url(${stillSrc})` : ''
  s.art.style.filter = ownSrc ? '' : a.tint ?? ''
  s.el.style.display = ''
}

const renderProjectiles = (alpha: number, stepped: boolean): void => {
  projGen++
  for (const p of props.battle.projectiles) {
    let s = projById.get(p.id)
    if (!s) {
      s = projSlots.find((q) => q.id < 0 && q.el)
      if (!s) continue
      s.id = p.id
      s.px = s.cx = p.x
      s.py = s.cy = p.y
      s.rot = p.side === 'player' ? 0 : Math.PI
      setupProj(s, p.element, projScale.get(p.id) ?? 1)
      projById.set(p.id, s)
    } else if (stepped) {
      s.px = s.cx
      s.py = s.cy
      s.cx = p.x
      s.cy = p.y
    }
    s.gen = projGen
    if (s.cx !== s.px || s.cy !== s.py) s.rot = Math.atan2((s.cy - s.py) * boxH, (s.cx - s.px) * boxW)
    const x = s.px + (s.cx - s.px) * alpha
    const y = s.py + (s.cy - s.py) * alpha
    if (s.el) s.el.style.transform = `translate3d(${X(x).toFixed(1)}px, ${Y(y).toFixed(1)}px, 0) rotate(${s.rot.toFixed(3)}rad)`
  }
  for (const s of projSlots) {
    if (s.id >= 0 && s.gen !== projGen) {
      if (s.el) s.el.style.display = 'none'
      projById.delete(s.id)
      projScale.delete(s.id)
      s.id = -1
    }
  }
}

// ─── Side HP bars ────────────────────────────────────────────────────────────
let fracP = -1
let fracE = -1
let trailP = 1
let trailE = 1
const renderBars = (dt: number): void => {
  let hpP = 0, maxP = 0, hpE = 0, maxE = 0
  for (const e of props.battle.entities) {
    if (e.summoned) continue
    if (e.side === 'player') {
      maxP += e.maxHp
      if (e.alive) hpP += e.hp + e.shield
    } else {
      maxE += e.maxHp
      if (e.alive) hpE += e.hp + e.shield
    }
  }
  const fp = maxP > 0 ? clamp01(hpP / maxP) : 0
  const fe = maxE > 0 ? clamp01(hpE / maxE) : 0
  // The pale damage trail catches up with the bar; a held / finished frame snaps it.
  const snap = dt <= 0 || director.phase === 'done'
  const lag = Math.min(1, dt * 2.6)
  trailP = !snap && trailP > fp ? trailP + (fp - trailP) * lag : fp
  trailE = !snap && trailE > fe ? trailE + (fe - trailE) * lag : fe
  // A CUT, not a squeeze: the fill keeps its full-width painting and is clipped
  // at the health line, so the edge is flat and only a full bar shows the
  // rounded cap (scaleX shrank the whole rounded capsule).
  if (Math.abs(fp - fracP) > 0.0005 && barPFill.value) { fracP = fp; barPFill.value.style.clipPath = cutRight(fp) }
  if (Math.abs(fe - fracE) > 0.0005 && barEFill.value) { fracE = fe; barEFill.value.style.clipPath = cutLeft(fe) }
  if (barPTrail.value) barPTrail.value.style.clipPath = cutRight(trailP)
  if (barETrail.value) barETrail.value.style.clipPath = cutLeft(trailE)
}

// ─── Meteor button (reactive, written only on change) ───────────────────────
const METEOR_READY_AT = RELIC_NUMBERS.meteor.readyAt
const meteorUi = shallowRef({ owned: false, ready: false, cast: false, charge: 0, auto: 1 })
const readMeteor = (): void => {
  const m = props.battle.meteor
  const tt = props.battle.t
  const charge = m.ready || m.cast ? 1 : clamp01(tt / Math.max(0.1, METEOR_READY_AT))
  // Once charged, a thin inner ring counts down to the auto-cast.
  const auto = m.ready ? clamp01((m.autoAt - tt) / Math.max(0.1, m.autoAt - METEOR_READY_AT)) : 1
  const q = Math.round(charge * 60) / 60
  const qa = Math.round(auto * 60) / 60
  const cur = meteorUi.value
  if (cur.owned !== m.owned || cur.ready !== m.ready || cur.cast !== m.cast || cur.charge !== q || cur.auto !== qa) {
    if (m.ready && !cur.ready && !m.cast && !props.meteorLocked) sfx.once('ult-ready', 0.045)
    meteorUi.value = { owned: m.owned, ready: m.ready, cast: m.cast, charge: q, auto: qa }
  }
}
readMeteor()
const RING = 2 * Math.PI * 21
const RING_IN = 2 * Math.PI * 16.5
const meteorArt = computed(() => artSrc('meteor-button'))
const canCast = computed(() => meteorUi.value.ready && !meteorUi.value.cast && !props.meteorLocked && !returning.value)
/** The prologue's coach: shown while the one-time meteor can be cast. */
const coaching = computed(() => props.meteorCoach && canCast.value)

const onMeteorTap = (): void => {
  if (!canCast.value || props.paused) return
  if (!props.battle.castMeteor()) return
  const input = props.battle.inputs[props.battle.inputs.length - 1]
  if (input) emit('meteorCast', input)
  director.inputsChanged()
  sfx.once('ult-cast', 0.05)
  shake('strong')
  readMeteor()
}

// ─── Screenshake (world layer only; the HUD stays put) ──────────────────────
let shakeT = 0
let shakeDur = 0
let shakeForce = 0
let lastSmallShake = 0
// `kill`: every enemy destroyed (owner, 2026-12-15) — very small and short, and with its
// own throttle so a hit's `small` never swallows it.
const SHAKE: Record<'kill' | 'small' | 'strong' | 'big', [number, number]> = { kill: [0.14, 1.8], small: [0.22, 3], strong: [0.38, 6.5], big: [0.6, 11] }
let lastKillShake = 0
const shake = (lvl: 'kill' | 'small' | 'strong' | 'big'): void => {
  if (reduced) return
  const [dur, force] = SHAKE[lvl]
  const now = performance.now()
  if (lvl === 'kill' && now - lastKillShake < 50) return
  if (lvl === 'kill') lastKillShake = now
  if (lvl === 'small' && now - lastSmallShake < 160) return
  if (lvl === 'small') lastSmallShake = now
  const curForce = shakeDur > 0 ? shakeForce * (shakeT / shakeDur) : 0
  if (force * shakeScale() < curForce) return
  shakeT = shakeDur = dur
  shakeForce = force * shakeScale()
}
const tickShake = (dt: number): void => {
  const w = worldEl.value
  if (!w || shakeT <= 0) return
  shakeT -= dt
  if (shakeT <= 0) { w.style.transform = ''; shakeT = 0; return }
  const f = shakeForce * (shakeT / shakeDur)
  w.style.transform = `translate3d(${((Math.random() - 0.5) * 2 * f).toFixed(1)}px, ${((Math.random() - 0.5) * 2 * f).toFixed(1)}px, 0)`
}

// ─── Effects ─────────────────────────────────────────────────────────────────
const flashHit = (v: EntView | undefined, strong: boolean): void => {
  if (!v) return
  if (clock.now - v.flashAt < 70) return
  v.flashAt = clock.now
  v.cu.flash(clock.now, strong)
  v.cu.facing = v.e.facing
  v.cu.hurt(clock.now, strong)
}

const impact = (element: ElementKind, x: number, y: number, size = 1): void => {
  const ia = impactArt(element)
  const own = ownImpactArt(element)
  const ownSrc = own ? artSrc(own) ?? bakedSheet(own) : null
  const src = ownSrc ?? (ia.key ? artSrc(ia.key) : null)
  const glow = ELEMENT_GLOW[element] ?? '#fff'
  if (src) {
    spawnFx('lgx-impact', x, y, 480, {
      'background-image': `url(${src})`,
      '--sz': String(size),
      ...(ia.tint && !ownSrc ? { filter: ia.tint } : {})
    })
  } else {
    spawnFx('lgx-pop', x, y, 320, { '--c': glow, '--sz': String(size) })
  }
  particles.burst('spark', X(x), Y(y), glow, { count: Math.round(5 * size), speed: 0.9 * size })
}

const slash = (x: number, y: number, dir: 1 | -1, color: string): void => {
  const base = { '--c': color, '--dir': String(dir) }
  // the Rune Forge slash (kit 15) over the older Merge Idle War crescent
  const runeSlash = shippedSrc('images/legion/fx/slash.webp')
  const art = runeSlash ? { ...base, 'background-image': cssUrl(runeSlash) } : spriteStyle('fx-slash', base)
  spawnFx(art ? 'lgx-slash lgx-art' : 'lgx-slash', x, y, 260, art ?? base)
}

/** A unit breaks into 16 tumbling shards of its own portrait (canvas debris). */
const shatter = (v: EntView, big: boolean): boolean => layer.shatter(v.cu, unitSrc(v.cu), clock.now, big)

/** A spectral warrior (or a withdrawing summon) thins out and rises away. */
const dissolve = (v: EntView): void => { layer.dissolve(v.cu, unitSrc(v.cu), clock.now) }

const hide = (v: EntView): void => {
  if (v.hidden) return
  v.hidden = true
  v.cu.hidden = true
  v.root.classList.add('bv-dead')
  applyBits(v, 0)
  clearTell(v)
}
const show = (v: EntView): void => {
  if (!v.hidden) return
  v.hidden = false
  v.cu.hidden = false
  v.root.classList.remove('bv-dead')
}

const hop = (v: EntView, height = 0.28, delay = 0): void => { v.cu.hop(clock.now, height, delay) }

const chainNS = 'http://www.w3.org/2000/svg'
const jagged = (pts: { x: number; y: number }[]): string => {
  const out: string[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!
    out.push(`${a.x.toFixed(2)},${a.y.toFixed(2)}`)
    const b = pts[i + 1]
    if (!b) break
    const nx = -(b.y - a.y)
    const ny = b.x - a.x
    const len = Math.hypot(nx, ny) || 1
    for (const f of [0.33, 0.66]) {
      const j = (Math.random() - 0.5) * 7
      out.push(`${(a.x + (b.x - a.x) * f + (nx / len) * j).toFixed(2)},${(a.y + (b.y - a.y) * f + (ny / len) * j).toFixed(2)}`)
    }
  }
  return out.join(' ')
}
const addChain = (pts: { x: number; y: number }[]): void => {
  const svg = chainSvg.value
  if (!svg || pts.length < 2) return
  // the painted bolt (kit 15): one stretched along every hop of the chain
  const bolt = shippedSrc('images/legion/fx/bolt-chain.webp')
  if (bolt) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!
      const dx = ((b.x - a.x) / 100) * boxW, dy = ((b.y - a.y) / 100) * boxH
      spawnFx('lgx-bolt', (a.x + b.x) / 2, (a.y + b.y) / 2, 320, {
        width: px(Math.hypot(dx, dy)), height: px(uPx * 0.34), '--ang': `${Math.atan2(dy, dx).toFixed(3)}rad`,
        '--flip': Math.random() < 0.5 ? '-1' : '1', '--art': `url("${bolt}")`
      })
    }
    for (const p of pts) particles.burst('spark', X(p.x), Y(p.y), '#9ff6ff', { count: 4, speed: 0.8 })
    sfx.throttled('chain', 'chain-zap', 0.025, 1, 140)
    return
  }
  const d = jagged(pts)
  const glow = document.createElementNS(chainNS, 'polyline')
  glow.setAttribute('points', d)
  glow.setAttribute('class', 'lgx-chain-glow')
  const core = document.createElementNS(chainNS, 'polyline')
  core.setAttribute('points', d)
  core.setAttribute('class', 'lgx-chain-core')
  svg.append(glow, core)
  clock.after(320, () => { glow.remove(); core.remove() })
  for (const p of pts) particles.burst('spark', X(p.x), Y(p.y), '#9ff6ff', { count: 4, speed: 0.8 })
  sfx.throttled('chain', 'chain-zap', 0.025, 1, 140)
}

/** A nova's ground ring + dome. `radius` is in arena units. */
const ringFx = (x: number, y: number, radius: number, color: string, cls = 'lgx-nova', life = 700): void => {
  const w = Math.max(uPx * 1.1, (2 * radius / 100) * boxW)
  spawnFx(cls, x, y, life, { width: px(w), height: px(w * 0.42), '--c': color })
}

const addNova = (ev: Extract<BattleEvent, { type: 'nova' }>): void => {
  const color = ELEMENT_GLOW[ev.element] ?? '#bfe6ff'
  // Which boss (if any) just released a special into this nova?
  const boss = releasedBoss()
  if (ev.element === 'water' && !boss) {
    // A dryad's healing pulse.
    ringFx(ev.x, ev.y, ev.radius, '#6fe0a0', 'lgx-nova lgx-healring', 800)
    playSheet('vfx-heal-burst', ev.x, ev.y - rise(1) * 0.4, uPx * 1.3, 640)
    particles.burst('spark', X(ev.x), Y(ev.y), '#9bffc0', { count: 10, speed: 0.9, up: 1.4 })
    sfx.throttled('pulse', 'heal-wave', 0.02, 1, 300)
    return
  }
  if (boss && boss.special === 'breath') {
    breathCone(boss, ev.x, ev.y, ev.element)
    return
  }
  if (boss && (boss.special === 'slam' || boss.special === 'burrow')) {
    ringFx(ev.x, ev.y, ev.radius, '#ffb07a', 'lgx-nova lgx-quake', 760)
    const crack = { width: px(Math.max(uPx * 1.6, (2 * ev.radius / 100) * boxW * 0.8)), height: px(uPx * 0.5) }
    const crackArt = spriteStyle('decal-crack', crack)
    spawnFx(crackArt ? 'lgx-crack lgx-art lgx-decal' : 'lgx-crack', ev.x, ev.y, 1400, crackArt ?? crack)
    particles.burst('dust', X(ev.x), Y(ev.y), 'rgba(120, 100, 82, 1)', { count: 16, speed: 1.8, size: uPx * 0.14 })
    particles.burst('shard', X(ev.x), Y(ev.y), '#6a5a4a', { count: 10, speed: 1.5, size: uPx * 0.07 })
    sfx.once('stone-cut', 0.055, 0.65)
    sfx.throttled('boom', 'explosion-1', 0.045, 0.7, 150)
    shake('strong')
    return
  }
  ringFx(ev.x, ev.y, ev.radius, color)
  const dome = Math.max(uPx * 1.1, (2 * ev.radius / 100) * boxW) * 0.7
  const frosty = ev.element === 'ice'
  // A frost nova plays its painted burst in place of the dome flash.
  if (!(frosty && playSheet('vfx-frost-nova', ev.x, ev.y - rise(1) * 0.6, dome * 1.25, 560))) {
    spawnFx('lgx-nova-dome', ev.x, ev.y - rise(1) * 0.6, 520, { width: px(dome), height: px(dome), '--c': color })
  }
  particles.burst(frosty ? 'snow' : 'spark', X(ev.x), Y(ev.y) - uPx * 0.3, frosty ? '#e8f8ff' : color, { count: 16, speed: 1.6 })
  if (frosty) sfx.throttled('nova', 'frost-nova', 0.035, 1, 200)
  else sfx.throttled('boom', 'explosion-1', 0.035, 1.05, 160)
  shake('small')
}

// Black holes live for BLACK_HOLE_SECS of SIM time (they pull on the sim clock).
interface Hole { el: HTMLElement | null; ground: HTMLElement | null; x: number; y: number; size: number; endT: number; nextFeed: number }
const holes: Hole[] = []
const addBlackHole = (x: number, y: number, radius: number): void => {
  const size = Math.max(uPx * 1.3, (2 * radius / 100) * boxW * 0.9)
  const cy = y - rise(1)
  // The painted hole is ONE front-on vortex: squashed to a tilted disk by its
  // wrapper and spun inside it (compositor-only `rotate`, ~1 turn / 1.8 s),
  // under the same pull-in / close-out as the CSS drawing — which stays the
  // fallback. The soft glow sits under either.
  const art = artSrc('vfx-black-hole')
  const el = art
    ? makeFx('lgx-bh lgx-bh--art', x, cy, { width: px(size), height: px(size) },
      `<i class="bh-glow"></i><i class="bh-tilt"><i class="bh-spin" style="background-image:url(${art})"></i></i>`)
    : makeFx('lgx-bh', x, cy, { width: px(size), height: px(size) },
      '<i class="bh-glow"></i><i class="bh-disc"></i><i class="bh-swirl"></i><i class="bh-core"></i>')
  const ground = makeFx('lgx-bh-ground', x, y, { width: px(size * 1.3), height: px(size * 0.4) })
  holes.push({ el, ground, x, y: cy, size, endT: props.battle.t + BLACK_HOLE_SECS, nextFeed: props.battle.t })
  sfx.throttled('bh', 'black-hole', 0.045, 1, 400)
  shake('small')
}
const closeHole = (h: Hole): void => {
  for (const el of [h.el, h.ground]) {
    if (!el) continue
    el.classList.add('lgx-out')
    clock.after(320, () => dropFx(el))
  }
}
const tickHoles = (): void => {
  if (!holes.length) return
  const tt = props.battle.t
  const over = props.battle.over
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i]!
    if (over || tt >= h.endT) {
      closeHole(h)
      holes.splice(i, 1)
      continue
    }
    if (tt >= h.nextFeed) {
      h.nextFeed = tt + 0.3
      particles.swirl(X(h.x), Y(h.y), h.size * 0.75, Math.random() < 0.5 ? '#c89bff' : '#7a3cff', 10, 850)
    }
  }
}

// Meteors: the event marks the START of a fall; the hits land METEOR_FALL_SECS later (sim time).
interface Fall { x: number; y: number; landT: number }
const falls: Fall[] = []
const addMeteor = (side: Side, x: number, y: number): void => {
  const art = artSrc('vfx-meteor')
  const from = side === 'player' ? -1 : 1
  const ms = Math.max(120, (METEOR_FALL_SECS * 1000) / Math.max(0.25, props.speed))
  spawnFx('lgx-meteor-target', x, y, ms + 100, { width: px(uPx * 1.4), height: px(uPx * 0.5), 'animation-duration': `${ms}ms` })
  const m = spawnFx('lgx-meteor', x, y - rise(1), ms + 30, {
    width: px(uPx * 1.05), height: px(uPx * 1.05), '--from': String(from), 'animation-duration': `${ms}ms`,
    ...(art ? { 'background-image': `url(${art})` } : {})
  })
  if (m && !art) m.classList.add('lgx-meteor-fallback')
  falls.push({ x, y, landT: props.battle.t + METEOR_FALL_SECS - 1e-6 })
}
const meteorImpact = (x: number, y: number): void => {
  impact('fire', x, y - rise(1), 1.9)
  ringFx(x, y, 9, '#ff8a1f', 'lgx-flash-ring', 520)
  const decal = decalEl.value
  if (decal) {
    const box = { width: px(uPx * 1.5), height: px(uPx * 0.5) }
    const art = spriteStyle('decal-scorch', box)
    const s = makeFx(art ? 'lgx-scorch lgx-art lgx-decal' : 'lgx-scorch', x, y, art ?? box, undefined, decal)
    if (s) clock.after(2600, () => dropFx(s))
  }
  particles.burst('dust', X(x), Y(y), 'rgba(90, 70, 60, 1)', { count: 10, speed: 1.4, size: uPx * 0.12 })
  particles.burst('ember', X(x), Y(y) - uPx * 0.3, '#ffb13b', { count: 12, speed: 1.3 })
  particles.burst('spark', X(x), Y(y) - uPx * 0.3, '#ffd23c', { count: 12, speed: 2.2 })
  sfx.throttled('meteor', 'meteor-impact', 0.05, 0.9 + Math.random() * 0.3, 60)
  shake('strong')
}
const tickFalls = (): void => {
  if (!falls.length) return
  const tt = props.battle.t
  for (let i = falls.length - 1; i >= 0; i--) {
    const f = falls[i]!
    if (props.battle.over) { falls.splice(i, 1); continue }
    if (tt >= f.landT) {
      meteorImpact(f.x, f.y)
      falls.splice(i, 1)
    }
  }
}

// ── Boss specials: the tell (charge-up) and what it releases ──
const mouthOf = (v: EntView): { x: number; y: number } => ({
  x: v.dx + pxToX(v.e.facing * uPx * v.e.scale * 0.3),
  y: v.dy - rise(v.e.scale) * 1.15
})
const tellPose = (kind: SpecialKind, k: number, facing: number): Pose => {
  switch (kind) {
    case 'slam': return mkPose(0, k * 0.05, 0, 1 + 0.06 * k, 1 - 0.1 * k)
    case 'breath': return mkPose(-facing * k * 0.07, 0, -facing * k * 7)
    case 'burrow': return mkPose(0, k * 0.16, 0, 1 + 0.05 * k, 1 - 0.12 * k)
    case 'spawn': return mkPose(0, 0, 0, 1 + 0.12 * k, 1 + 0.06 * k)
    default: return NO_POSE
  }
}
const updateTell = (v: EntView, k: number): void => {
  const kind = v.special
  if (!kind || kind === 'regen') return
  if (!v.tellEl) {
    const cls = kind === 'breath' ? `lgx-tell-orb lgx-el-${v.e.element}` : kind === 'spawn' ? 'lgx-tell-goo' : 'lgx-tell'
    v.tellEl = makeFx(cls, v.dx, v.dy, kind === 'breath' ? { '--c': ELEMENT_GLOW[v.e.element] ?? '#ff8a1f' } : undefined)
    if (kind === 'slam') sfx.throttled('tell', 'enrage-roar', 0.035, 1.1, 600)
    else if (kind === 'breath') sfx.throttled('tell', 'boss-charge', 0.035, 1, 600)
  }
  const el = v.tellEl
  if (!el) return
  let x = v.dx
  let y = v.dy
  let w = uPx
  let h = uPx * 0.4
  if (kind === 'slam') {
    x = v.dx + pxToX(v.e.facing * uPx * v.e.scale * 0.35)
    const r = BOSS_DEFS[v.e.look.kind === 'boss' ? v.e.look.boss : 'orc'].special
    w = Math.max(uPx * 1.4, (2 * ('radius' in r ? r.radius : 15) / 100) * boxW)
    h = w * 0.42
  } else if (kind === 'burrow') {
    w = uPx * v.e.scale * 1.1
    h = w * 0.38
  } else if (kind === 'breath') {
    const m = mouthOf(v)
    x = m.x
    y = m.y
    w = h = uPx * 0.55 * v.e.scale
  } else if (kind === 'spawn') {
    y = v.dy - rise(v.e.scale)
    w = h = uPx * v.e.scale * 1.1
  }
  el.style.left = `${x.toFixed(2)}%`
  el.style.top = `${y.toFixed(2)}%`
  el.style.width = px(w)
  el.style.height = px(h)
  el.style.setProperty('--k', k.toFixed(3))
  if (kind === 'burrow' && Math.random() < 0.25) particles.burst('dust', X(v.dx), Y(v.dy), 'rgba(120, 100, 82, 1)', { count: 1, speed: 0.6, size: uPx * 0.08 })
}
const clearTell = (v: EntView): void => {
  if (v.tellEl) { dropFx(v.tellEl); v.tellEl = null }
}
/** The boss whose special resolved in the step just drained (its tell reset). */
const releasedBoss = (): EntView | null => {
  for (const v of views.values()) {
    if (!v.special) continue
    if (v.tell > 0 && !((v.e.tell ?? 0) > 0)) return v
    if (v.burrowed && !v.e.burrowed) return v
  }
  return null
}
const breathCone = (v: EntView, cx: number, cy: number, element: ElementKind): void => {
  const m = mouthOf(v)
  const len = Math.hypot(X(cx) - X(m.x), Y(cy) - Y(m.y)) * 1.8
  const ang = Math.atan2(Y(cy) - Y(m.y), X(cx) - X(m.x))
  const color = element === 'ice' ? '#bfe6ff' : ELEMENT_GLOW[element] ?? '#ff8a1f'
  spawnFx(`lgx-breath lgx-el-${element}`, m.x, m.y, 720, { width: px(len), height: px(uPx * 1.25 * v.e.scale * 0.6), '--ang': `${ang.toFixed(3)}rad`, '--c': color })
  particles.burst(element === 'ice' ? 'snow' : 'ember', X(cx), Y(cy), color, { count: 18, speed: 1.8 })
  if (element === 'ice') sfx.once('frost-nova', 0.05, FOURTH_DOWN)
  else sfx.once('explosion-1', 0.05, 0.7)
  shake('strong')
}

const healPlus = (x: number, y: number): void => {
  const art = artSrc('icon-heal')
  spawnFx('lgx-heal', x, y, 1100, undefined, art
    ? `<img src="${art}" alt="" draggable="false">`
    : '<svg viewBox="0 0 24 24"><path d="M9.5 3 h5 v6.5 h6.5 v5 h-6.5 v6.5 h-5 v-6.5 h-6.5 v-5 h6.5 Z" fill="#5cff8a" stroke="#0a5a2a" stroke-width="1.3" stroke-linejoin="round"/></svg>')
}

// ─── Trait chips (enemy side; the scene's TraitChips shows the player's) ─────
interface Chip { id: number; side: Side; family: FamilyId; level: 2 | 4 }
/** The painted family medallions (the shop's trait chips wear them too). */
const medalFor = (f: FamilyId): string | null => shippedSrc(`images/legion/ui/families/${f}.webp`)
interface RelicPop { id: number; relic: RelicId; art: string | null; accent: string; x: number; y: number }
const chips = ref<Chip[]>([])
const relicPops = ref<RelicPop[]>([])
let seq = 0
const addChip = (side: Side, family: FamilyId, level: 2 | 4): void => {
  if (chips.value.some((c) => c.side === side && c.family === family)) return
  const id = ++seq
  chips.value = [...chips.value, { id, side, family, level }]
  clock.after(2800, () => { chips.value = chips.value.filter((c) => c.id !== id) })
}
const addRelicPop = (side: Side, relic: RelicId, x?: number, y?: number): void => {
  let cx = x
  let cy = y
  if (cx === undefined || cy === undefined) {
    let sx = 0, sy = 0, n = 0
    for (const v of views.values()) {
      if (v.e.side !== side || v.hidden) continue
      sx += v.dx
      sy += v.dy
      n++
    }
    cx = n ? sx / n : side === 'player' ? 25 : 75
    cy = n ? sy / n : 55
  }
  const id = ++seq
  relicPops.value = [...relicPops.value, { id, relic, art: artSrc(RELIC_ART[relic]), accent: RELIC_ACCENT[relic], x: Math.max(8, Math.min(92, cx)), y: Math.max(topClear() + 6, cy - headDy(1) - 2) }]
  clock.after(1300, () => { relicPops.value = relicPops.value.filter((p) => p.id !== id) })
}

// ─── The event sink ──────────────────────────────────────────────────────────
const refreshEntities = (): void => {
  indexEntities()
  if (ents.value.length !== props.battle.entities.length) ents.value = [...props.battle.entities]
}

/** Last drained batch held a death that emptied a side (fallback bullet time). */
let koInBatch = false

const onDeath = (ev: Extract<BattleEvent, { type: 'death' }>): void => {
  const v = views.get(ev.target)
  if (!v) return
  const boss = v.e.look.kind === 'boss'
  const color = v.e.family ? familyColor(v.e.family) : ev.side === 'enemy' ? '#ff8a6a' : '#ffffff'
  const bx = v.dx
  const by = v.dy - rise(v.e.scale)
  if (v.e.summoned && v.e.look.kind === 'fighter') dissolve(v)
  else if (!shatter(v, boss)) particles.burst('shard', X(bx), Y(by), color, { count: 10, speed: 1.4 })
  hide(v)
  particles.burst('spark', X(bx), Y(by), color, { count: boss ? 22 : 10, speed: boss ? 2 : 1.3 })
  if (boss) {
    sfx.once('boss-death', 0.07)
    sfx.once('explosion-1', 0.06, 0.8)
    shake('big')
  } else if (ev.side === 'enemy') {
    const stone = v.e.look.kind === 'walker' && v.e.look.walker === 'ogre'
    if (stone) sfx.throttled('death-stone', 'stone-cut', 0.03, 0.85 + Math.random() * 0.25, 80)
    else sfx.throttled('death', 'enemy-death', 0.022, 1 + Math.random() * 0.3, 80)
    shake('kill')
  } else {
    sfx.throttled('death-p', 'fighter-death', 0.03, 1, 90)
    shake('small')
  }
}

const onEvent = (ev: BattleEvent): void => {
  switch (ev.type) {
    case 'start':
    case 'end':
      break
    case 'trait': {
      const color = familyColor(ev.family)
      let order = 0
      for (const v of views.values()) {
        if (v.e.side !== ev.side || v.e.family !== ev.family || v.hidden) continue
        const d = order++ * 80
        v.cu.ringPulse(clock.now, d, color)
        clock.after(d, () => {
          if (!lowFx.value) spawnFx('lgx-traitring', v.dx, v.dy, 800, { width: px(uPx * 1.2), height: px(uPx * 0.38), '--c': color })
          particles.burst('spark', X(v.dx), Y(v.dy) - uPx * 0.1, color, { count: ev.level === 4 ? 8 : 5, speed: 0.8, up: 1.6 })
        })
      }
      if (ev.side === 'enemy') addChip(ev.side, ev.family, ev.level)
      sfx.throttled('trait', 'trait-ignite', 0.03, ev.level === 4 ? FOURTH_UP : 1, 150)
      break
    }
    case 'relic': {
      if (ev.relic === 'meteor') {
        addRelicPop(ev.side, ev.relic, ev.x, ev.y)
        sfx.once('ult-cast', 0.045, ev.side === 'player' ? 1 : FOURTH_DOWN)
        break
      }
      addRelicPop(ev.side, ev.relic, ev.x, ev.y)
      if (ev.relic === 'warcry') {
        warcryUntil[ev.side] = props.battle.t + RELIC_NUMBERS.warcry.secs
        warcrySide.value = { ...warcrySide.value, [ev.side]: true }
        spawnFx('lgx-warcry', ev.x ?? 25, (ev.y ?? 55) - rise(1), 950)
        sfx.once('skill-warcry', 0.06)
        shake('strong')
      } else if (ev.relic === 'executionersMark') sfx.once('skill-mark', 0.05)
      else if (ev.relic === 'shieldCrest') sfx.once('shield-up', 0.04, FOURTH_DOWN)
      else if (ev.relic === 'heal') {
        sfx.once('heal-wave', 0.045)
        for (const v of views.values()) {
          if (v.e.side !== ev.side || v.hidden) continue
          if (!playSheet('vfx-heal-burst', v.dx, v.dy - rise(v.e.scale) * 0.6, uPx * 1.2 * v.e.scale, 640)) {
            spawnFx('lgx-healwave', v.dx, v.dy, 700, { width: px(uPx * 1.2), height: px(uPx * 0.4) })
          }
        }
      } else if (ev.relic === 'legionCall') sfx.once('skill-legion-call', 0.06)
      // Revive Guard stays silent here: the `revive` event in the same batch
      // plays `rally-revive` (a second fanfare on that beat only stacked two).
      break
    }
    case 'melee': {
      const a = views.get(ev.from)
      const d = views.get(ev.to)
      if (!a) break
      // A family's blow sounds as its element (the `hit` that follows); only
      // walkers and bosses swing weapons.
      if (!a.e.family) sfx.clash(a.e.rank)
      if (a.e.look.kind === 'boss' && d) {
        // A boss's normal blow is heavy: dust at the target's feet.
        particles.burst('dust', X(d.dx), Y(d.dy), 'rgba(110, 95, 80, 1)', { count: 5, speed: 1, size: uPx * 0.1 })
        shake('small')
      }
      if (d) slash(d.dx - a.e.facing * 1.2, d.dy - rise(d.e.scale), a.e.facing, a.e.family ? familyColor(a.e.family) : '#ffffff')
      break
    }
    case 'shot': {
      const a = views.get(ev.from)
      if (a) projScale.set(ev.projId, a.e.look.kind === 'boss' ? 1.7 : a.e.scale)
      sfx.shot()
      break
    }
    case 'hit': {
      const tv = views.get(ev.target)
      const src = ev.source != null ? entById.get(ev.source) : undefined
      // Damage the player's own units take reads warmer than the damage they deal.
      const variant: NumVariant = ev.kind === 'attack' && !ev.crit && tv?.e.side === 'player' ? 'hurt' : hitVariant(ev.kind, ev.crit)
      const numX = tv ? tv.dx : ev.x
      const numY = tv ? tv.dy - headDy(tv.e.scale) : ev.y - rise(1)
      if (ev.blocked >= 0.5) popNumber(numX + 3, numY + 3, ev.blocked, 'absorb')
      popNumber(numX, numY, ev.amount, variant)
      if (ev.kind !== 'burn' && ev.kind !== 'poison') flashHit(tv, ev.crit || ev.kind === 'execute')
      switch (ev.kind) {
        case 'attack':
          if (src?.ranged) {
            impact(ev.element, ev.x, ev.y, (ev.crit ? 1.35 : 1) * (src.look.kind === 'boss' ? 1.5 : 1))
          } else {
            particles.burst('spark', X(ev.x), Y(ev.y), ev.crit ? '#ffe23a' : '#ffffff', { count: ev.crit ? 10 : 5, speed: ev.crit ? 1.6 : 1 })
          }
          // Every family hit, melee or ranged, lands with its element's sound
          // (and a walker's / boss's shot with its element's); the hits your
          // own units take read a touch softer than the ones they deal.
          if (src && (src.family || src.ranged)) sfx.impact(impactKindFor(src.family, ev.element), tv?.e.side === 'player' ? 0.8 : 1)
          if (ev.crit) {
            shake('small')
            sfx.throttled('crit', 'crit', 0.025, 1, 120)
          }
          break
        case 'splash':
          impact(ev.element, ev.x, ev.y, 0.8)
          sfx.throttled('boom', 'explosion-1', 0.022, 1.15, 150)
          break
        case 'burn':
          particles.burst('ember', X(ev.x), Y(ev.y), '#ff9a3c', { count: 3 })
          break
        case 'poison':
          particles.burst('bubble', X(ev.x), Y(ev.y), '#b6ff5c', { count: 3 })
          break
        case 'explode': {
          const dome = uPx * 1.6
          spawnFx('lgx-nova-dome', ev.x, ev.y, 520, { width: px(dome), height: px(dome), '--c': '#ff8a1f' })
          particles.burst('ember', X(ev.x), Y(ev.y), '#ffb13b', { count: 8, speed: 1.6 })
          sfx.throttled('boom', 'explosion-1', 0.04, 0.95, 150)
          shake('small')
          break
        }
        case 'blackHole':
          particles.burst('spark', X(ev.x), Y(ev.y), '#c89bff', { count: 4, speed: 0.8 })
          break
        case 'chain':
          particles.burst('spark', X(ev.x), Y(ev.y), '#9ff6ff', { count: 3, speed: 0.7 })
          break
        default:
          break
      }
      break
    }
    case 'heal': {
      const tv = views.get(ev.target)
      const x = tv ? tv.dx : ev.x
      const y = tv ? tv.dy - headDy(tv.e.scale) : ev.y - rise(1)
      popNumber(x, y, ev.amount, 'heal')
      if (tv && clock.now - tv.healAt > 350) {
        tv.healAt = clock.now
        healPlus(x + 3, y + 4)
        particles.burst('spark', X(ev.x), Y(ev.y), '#6fe08a', { count: 5, speed: 0.7, up: 1.4 })
      }
      sfx.throttled('heal', 'heal-tick', 0.016, 1, 260)
      break
    }
    case 'shield': {
      const tv = views.get(ev.target)
      if (!tv) break
      tv.cu.shieldPop(clock.now)
      particles.burst('spark', X(tv.dx), Y(tv.dy - rise(tv.e.scale)), '#cfeaff', { count: 6, speed: 0.9 })
      if (started) sfx.throttled('shield', 'shield-up', 0.02, 1, 250)
      break
    }
    case 'status': {
      const tv = views.get(ev.target)
      if (!tv) break
      const bx = tv.dx
      const by = tv.dy - rise(tv.e.scale)
      switch (ev.status) {
        case 'burn': particles.burst('ember', X(bx), Y(by), '#ff8a1f', { count: 6 }); break
        case 'poison': particles.burst('bubble', X(bx), Y(by), '#b6ff5c', { count: 5 }); break
        // reduced tier: the canvas already rings a slowed unit; skip the DOM echo
        case 'slow': if (!lowFx.value) spawnFx('lgx-traitring', tv.dx, tv.dy, 600, { width: px(uPx * 1.1), height: px(uPx * 0.34), '--c': '#8fd3ff' }); break
        case 'frozen':
          particles.burst('snow', X(bx), Y(by), '#e8f8ff', { count: 10, speed: 1.2 })
          sfx.throttled('freeze', 'freeze', 0.03, 1, 150)
          break
        case 'stunned':
          spawnFx('lgx-stunpop', bx, by - rise(tv.e.scale), 420)
          sfx.throttled('stun', 'stun', 0.022, 1, 150)
          break
        case 'marked': {
          const s = uPx * 1.5 * tv.e.scale
          // the painted hunter's target (kit 14) spinning in; the dashed CSS ring without it
          const markArt = shippedSrc('images/legion/ui/ground/mark.webp')
          spawnFx(markArt ? 'lgx-markcast lgx-markcast--art' : 'lgx-markcast', bx, by, 520,
            markArt ? { width: px(s), height: px(s), 'background-image': `url("${markArt}")` } : { width: px(s), height: px(s) })
          break
        }
        case 'taunt':
          spawnFx('lgx-flash-ring lgx-taunt', tv.dx, tv.dy, 520, { width: px(uPx * 1.8), height: px(uPx * 0.6), '--c': '#ffb13b' })
          particles.burst('spark', X(bx), Y(by), '#9fd8ff', { count: 10, speed: 1.2 })
          break
      }
      break
    }
    case 'chain':
      addChain(ev.points)
      break
    case 'nova':
      addNova(ev)
      break
    case 'blackHole':
      addBlackHole(ev.x, ev.y, ev.radius)
      break
    case 'meteor':
      addMeteor(ev.side, ev.x, ev.y)
      break
    case 'knockback': {
      const tv = views.get(ev.target)
      if (!tv) break
      particles.burst('dust', X(tv.dx), Y(tv.dy), 'rgba(120, 105, 90, 1)', { count: 6, speed: 1, size: uPx * 0.1 })
      tv.cu.facing = tv.e.facing
      tv.cu.knock(clock.now)
      sfx.throttled('knock', 'stone-cut', 0.022, 1.2, 150)
      break
    }
    case 'death': {
      onDeath(ev)
      const side = props.battle.entities.filter((e) => e.side === ev.side && !e.summoned)
      if (side.length && side.every((e) => !e.alive)) koInBatch = true
      break
    }
    case 'revive': {
      const v = views.get(ev.target)
      if (!v) break
      const wasDown = v.hidden
      show(v)
      const bx = v.dx
      const by = v.dy - rise(v.e.scale)
      const s = uPx * 1.6 * v.e.scale
      // A fallen Wild unit springing back (the 4-trait) regrows; Revive Guard
      // (the unit never fell) flares gold. Painted when the sheets exist.
      const sprout = wasDown && v.e.family === 'wild'
      if (!(sprout ? playSheet('vfx-regrow', bx, by, s, 720) : null) && !playSheet('vfx-revive', bx, by, s, 700)) {
        spawnFx('lgx-revive', bx, by, 700, { width: px(s), height: px(s) })
      }
      particles.burst('spark', X(bx), Y(by), wasDown ? '#9bff8a' : '#ffe27a', { count: 16, speed: 1.5 })
      v.cu.revive(clock.now, wasDown)
      sfx.once('rally-revive', 0.05)
      break
    }
    case 'summon': {
      const ids = ev.ids
      void nextTick(() => {
        for (const id of ids) {
          const e = entById.get(id)
          if (!e) continue
          if (e.look.kind === 'fighter') {
            // The painted portal lies low in its square panel (its centre ~66%
            // down): `lgx-on-ground` lifts the box so that line sits on the feet.
            if (!playSheet('vfx-summon', e.x, e.y, uPx * 1.35, 1100, 'lgx-on-ground')) {
              spawnFx('lgx-legion', e.x, e.y, 1100, { width: px(uPx * 1.3), height: px(uPx * 0.45) })
            }
            particles.burst('spark', X(e.x), Y(e.y) - uPx * 0.2, '#8ff3ff', { count: 10, speed: 1, up: 1.5 })
          } else {
            // A boss births a slime: a goo splash where it lands (and, once it
            // is painted, a puddle of goo on the ground under it).
            const goo = spriteStyle('decal-goo', { width: px(uPx * 1.2), height: px(uPx * 0.42) })
            if (goo && decalEl.value) {
              const d = makeFx('lgx-goo lgx-art lgx-decal', e.x, e.y, goo, undefined, decalEl.value)
              if (d) clock.after(1400, () => dropFx(d))
            }
            particles.burst('bubble', X(e.x), Y(e.y) - uPx * 0.2, '#8fe08a', { count: 8, speed: 1 })
            particles.burst('spark', X(e.x), Y(e.y) - uPx * 0.2, '#6fd66f', { count: 8, speed: 1.2 })
          }
        }
      })
      const fighter = ids.some((id) => entById.get(id)?.look.kind === 'fighter')
      // Spectral warriors only arrive with Legion Call, whose `relic` event (same
      // batch) already plays its cast — its three bells are timed to these
      // portals — so they add no second copy. A boss's slime is born wet.
      if (!fighter) sfx.throttled('birth', 'slime-birth', 0.035, 1, 200)
      break
    }
    case 'execute': {
      const tv = views.get(ev.target)
      if (!tv) break
      const boss = tv.e.look.kind === 'boss'
      const s = uPx * 1.9 * tv.e.scale
      if (!playSheet('vfx-execute', tv.dx, tv.dy - rise(tv.e.scale), s, 640)) {
        spawnFx('lgx-execute', tv.dx, tv.dy - rise(tv.e.scale), 640, { width: px(s), height: px(s) })
      }
      particles.burst('spark', X(tv.dx), Y(tv.dy - rise(tv.e.scale)), '#ff2d4a', { count: boss ? 24 : 14, speed: 1.8 })
      sfx.once('skill-execute', 0.065)
      shake(boss ? 'big' : 'strong')
      break
    }
    case 'suddenDeath':
      suddenDeath.value = true
      sdBanner.value = true
      clock.after(1700, () => { sdBanner.value = false })
      sfx.once('sudden-death', 0.045)
      shake('strong')
      break
  }
}

const handleEvents = (events: BattleEvent[]): void => {
  // Summons first, so later events in the same batch find the new bodies' data.
  for (const ev of events) if (ev.type === 'summon') { refreshEntities(); break }
  // The lesson layer reads the same batch (trait payoff) — a no-op without listeners.
  publishBattleEvents(events, props.battle.entities)
  koInBatch = false
  for (const ev of events) {
    try {
      onEvent(ev)
    } catch (err) {
      console.error('[legion-arena] effect failed for', ev.type, err)
    }
  }
}

// ─── Director beats ──────────────────────────────────────────────────────────
const onFight = (): void => {
  started = true
  setPortal('open')
  fightPop.value = true
  clock.after(760, () => { fightPop.value = false })
  clock.after(420, () => { vsShown.value = false })
  sfx.once('fight-horn', 0.05)
  let i = 0
  for (const v of views.values()) if (v.e.side === 'player' && !v.hidden) hop(v, 0.18, (i++) * 40)
}

let slowmoTimer = 0
/** The foe the killing blow lands on: the weakest one still standing (the
 *  look-ahead arms the bullet time just BEFORE the knockout), else the middle
 *  of the enemy side (the fallback arms it after). Arena %. */
const lastFoe = (): { x: number; y: number } => {
  let best: EntView | null = null
  let sx = 0, sy = 0, n = 0
  for (const v of views.values()) {
    if (v.e.side !== 'enemy') continue
    sx += v.dx; sy += v.dy; n++
    if (v.e.alive && (!best || v.e.hp < best.e.hp)) best = v
  }
  if (best) return { x: best.dx, y: best.dy - rise(best.e.scale) }
  return n ? { x: sx / n, y: sy / n } : { x: 50, y: 55 }
}

const onSlowmo = (win: boolean): void => {
  slowmo.value = true
  slowmoWin.value = win
  setAnimRate(win ? SLOWMO_WIN_RATE : SLOWMO_RATE)
  sfx.once('slowmo', win ? 0.045 : 0.03, win ? 0.8 : 1)
  if (win) {
    const f = lastFoe()
    zoomOrigin.value = { x: Math.max(15, Math.min(85, f.x)), y: Math.max(20, Math.min(80, f.y)) }
    // Effect time runs at the bullet-time rate, i.e. with the sim: the blow
    // lands SLOWMO_LEAD_SECS (0.13 s) in — a gold ring and a white flash on the
    // foe, then a wide shockwave as the world catches its breath.
    clock.after(130, () => {
      ringFx(f.x, f.y, 10, '#ffe27a', 'lgx-flash-ring', 620)
      spawnFx('lgx-ko-flash', f.x, f.y, 520, { width: px(uPx * 2.6), height: px(uPx * 2.6) })
      particles.burst('spark', X(f.x), Y(f.y), '#ffe27a', { count: 26, speed: 2.4 })
      shake('strong')
    })
    clock.after(210, () => ringFx(f.x, f.y + rise(1) * 0.6, 26, '#fff4c2', 'lgx-flash-ring', 760))
  }
  const secs = win ? SLOWMO_WIN_SECS : SLOWMO_SECS
  window.clearTimeout(slowmoTimer)
  slowmoTimer = window.setTimeout(() => {
    slowmo.value = false
    slowmoWin.value = false
    setAnimRate(1)
  }, secs * 1000 + 40)
}

const onOver = (): void => {
  for (const v of views.values()) clearTell(v)
  for (const h of holes.splice(0)) closeHole(h)
  falls.length = 0
}

const onBanner = (r: BattleResult): void => {
  outcome.value = r.outcome
  if (r.outcome === 'win') {
    sfx.once('victory', 0.05)
    particles.burst('confetti', X(50), Y(38), 'multi', { count: 46, speed: 1.3 })
    particles.burst('spark', X(50), Y(34), '#ffe36a', { count: 20, speed: 2 })
    let i = 0
    for (const v of views.values()) {
      if (v.e.side !== 'player' || v.hidden) continue
      const d = i * 90
      hop(v, 0.34, d)
      clock.after(560 + d, () => hop(v, 0.22))
      i++
    }
  } else if (r.outcome === 'loss') {
    sfx.once('defeat', 0.05)
    particles.burst('ember', X(50), Y(46), '#ff5a5a', { count: 14, speed: 0.8 })
    let i = 0
    for (const v of views.values()) if (v.e.side === 'enemy' && !v.hidden) hop(v, 0.26, (i++) * 90)
  } else {
    sfx.once('draw', 0.045)
  }
}

const onFinish = (r: BattleResult): void => {
  emit('finished', r)
  clock.after(900, () => { bannerGone.value = true })
}

// ─── Walk-back (shop return) ─────────────────────────────────────────────────
interface Leg { v: EntView; fx: number; fy: number; tx: number; ty: number; mode: 'walk' | 'rise' | 'leave' }
let legs: Leg[] = []
let returnT = 0
let returnResolve: (() => void) | null = null

const walkBack = (): Promise<void> => {
  if (returnResolve) {
    const prev = returnResolve
    return new Promise((res) => { returnResolve = () => { prev(); res() } })
  }
  returning.value = true
  outcome.value = null
  vsShown.value = false
  setPortal('closing')
  onOver()
  legs = []
  for (const v of views.values()) {
    applyBits(v, 0)
    clearTell(v)
    v.pose = { ...NO_POSE }
    v.cu.pose = v.pose
    const e = v.e
    if (e.summoned) {
      if (!v.hidden) {
        if (e.look.kind === 'fighter') dissolve(v)
        else legs.push({ v, fx: v.dx, fy: v.dy, tx: PORTAL_POS.x, ty: PORTAL_POS.y, mode: 'leave' })
        if (e.look.kind === 'fighter') hide(v)
      }
      continue
    }
    if (e.side === 'player') {
      const slot = PLAYER_SLOT_POS[e.slot]
      if (!slot) continue
      if (v.hidden) {
        show(v)
        v.cu.burrowed = false
        legs.push({ v, fx: slot.x, fy: slot.y, tx: slot.x, ty: slot.y, mode: 'rise' })
      } else legs.push({ v, fx: v.dx, fy: v.dy, tx: slot.x, ty: slot.y, mode: 'walk' })
    } else if (!v.hidden) {
      legs.push({ v, fx: v.dx, fy: v.dy, tx: PORTAL_POS.x, ty: PORTAL_POS.y, mode: 'leave' })
    }
  }
  returnT = 0
  return new Promise((res) => { returnResolve = res })
}

const tickReturn = (dt: number): void => {
  returnT += dt
  const k = clamp01(returnT / WALK_BACK_SECS)
  const ke = easeInOutCubic(k)
  for (const l of legs) {
    const v = l.v
    const x = l.fx + (l.tx - l.fx) * ke
    const y = l.fy + (l.ty - l.fy) * ke
    let o = 1
    let s = 1
    if (l.mode === 'rise') o = easeOutCubic(k)
    else if (l.mode === 'leave') { o = 1 - ke; s = 1 - 0.5 * ke }
    writePos(v, x, y, s)
    v.opa = o
    v.cu.opa = o
    v.cu.returning = true
    const mv = l.mode !== 'rise' && k < 1
    v.moving = mv
    v.cu.moving = mv
  }
  if (k >= 1) {
    const r = returnResolve
    returnResolve = null
    r?.()
  }
}

// ─── Per-frame render ────────────────────────────────────────────────────────
const writePos = (v: EntView, x: number, y: number, s: number): void => {
  v.dx = x
  v.dy = y
  const sc = s !== 1 ? ` scale(${s.toFixed(3)})` : ''
  v.root.style.transform = `translate3d(${X(x).toFixed(1)}px, ${Y(y).toFixed(1)}px, 0)${sc}`
  v.cu.x = X(x)
  v.cu.y = Y(y)
  v.cu.s = s
}

/**
 * The body pose from the sim's `lunge` (0..1): it RISES over the wind-up and
 * DECAYS after the blow. Melee: rock back while it rises, snap forward at the
 * strike, glide home. Ranged: lean into the aim, then recoil.
 */
const lungePose = (v: EntView, lg: number): Pose => {
  if (lg <= 0.001) return NO_POSE
  const f = v.e.facing
  const rising = v.rising
  if (v.e.ranged) {
    return rising
      ? mkPose(f * lg * 0.05, 0, 0, 1 + lg * 0.04)
      : mkPose(-f * lg * 0.12, 0, -f * lg * 4)
  }
  return rising
    ? mkPose(-f * lg * 0.09, 0, -f * lg * 7, 1 - lg * 0.04, 1 + lg * 0.03)
    : mkPose(f * lg * 0.3, 0, f * lg * 6, 1 + lg * 0.1)
}

const render = (dt: number, stepped: boolean): void => {
  if (!boxW) cacheRect()
  const alpha = director.alpha
  const intro = director.phase === 'intro'
  const it = director.introTime
  for (const v of views.values()) {
    const e = v.e
    if (stepped) {
      v.px = v.cx
      v.py = v.cy
      v.cx = e.x
      v.cy = e.y
    }
    // The worm: sink while burrowed, snap to where it erupts.
    const burrowed = !!e.burrowed
    if (burrowed !== v.burrowed) {
      v.burrowed = burrowed
      v.cu.burrowed = burrowed
      particles.burst('dust', X(v.dx), Y(v.dy), 'rgba(120, 100, 82, 1)', { count: 12, speed: 1.4, size: uPx * 0.12 })
      if (burrowed) {
        const box = { width: px(uPx * e.scale * 1.1), height: px(uPx * e.scale * 0.35) }
        const art = spriteStyle('decal-mound', box)
        v.moundEl = makeFx(art ? 'lgx-mound lgx-art lgx-decal' : 'lgx-mound', v.dx, v.dy, art ?? box)
      } else {
        dropFx(v.moundEl)
        v.moundEl = null
        v.px = v.cx = e.x
        v.py = v.cy = e.y
      }
    }
    let x = v.px + (v.cx - v.px) * alpha
    let y = v.py + (v.cy - v.py) * alpha
    let s = 1
    let o = 1
    if (intro && e.side === 'enemy') {
      const boss = e.look.kind === 'boss'
      const k = introProgress(it, e.slot, boss)
      const kk = easeOutCubic(k)
      x = PORTAL_POS.x + (x - PORTAL_POS.x) * kk
      y = PORTAL_POS.y + (y - PORTAL_POS.y) * kk
      o = k <= 0 ? 0 : Math.min(1, k * 2.5)
      s = 0.4 + 0.6 * easeOutBack(k)
      if (k >= 1 && !v.landed) {
        v.landed = true
        v.cu.land(clock.now, boss)
        particles.burst('dust', X(x), Y(y), 'rgba(120, 100, 130, 1)', { count: boss ? 14 : 5, speed: boss ? 1.6 : 0.8, size: uPx * (boss ? 0.16 : 0.09) })
        if (boss) {
          shake('strong')
          sfx.once('stone-cut', 0.05, 0.6)
          ringFx(x, y, 14, '#ff6a5a', 'lgx-flash-ring', 560)
        }
      }
    }
    // Walk bob vs idle breathe, with a little hysteresis.
    if (dt > 0) {
      const inst = Math.hypot(x - v.dx, y - v.dy) / dt
      v.vel = v.vel * 0.8 + inst * 0.2
      const mv = v.vel > (v.moving ? 1.2 : 2.2)
      v.moving = mv
      v.cu.moving = mv
    }
    writePos(v, x, y, s)
    v.opa = o
    v.cu.opa = o
    v.cu.returning = false
    v.cu.facing = e.facing
    v.cu.mirrored = isMirrored(e.look, e.facing)
    // HP + shield
    v.cu.hp = e.maxHp > 0 ? clamp01(e.hp / e.maxHp) : 0
    v.cu.sh = e.maxHp > 0 ? clamp01((e.hp + e.shield) / e.maxHp) : 0
    // Pose: a boss tell (charge-up) wins over the attack lunge.
    const tell = e.alive ? e.tell ?? 0 : 0
    if (tell > 0 && v.special) updateTell(v, tell)
    else if (v.tellEl) clearTell(v)
    const lg = Math.round(e.lunge * 1000) / 1000
    // Direction only changes when the sim stepped the value (render runs faster than 30 Hz).
    if (lg !== v.lunge) v.rising = lg > v.lunge && lg < 0.999
    v.pose = tell > 0 && v.special ? tellPose(v.special, tell, e.facing) : lungePose(v, lg)
    v.cu.pose = v.pose
    // (read by releasedBoss() on the NEXT drain, so keep the previous tell until then)
    v.tell = tell
    v.lunge = lg
    applyBits(v, statusBits(e))
    // Death safety net (an event never goes missing silently), and revive.
    if (!e.alive && !v.hidden) hide(v)
    else if (e.alive && v.hidden) show(v)
  }
  renderProjectiles(alpha, stepped)
  renderBars(dt)
}

// ─── The loop ────────────────────────────────────────────────────────────────
let raf = 0
let last = 0
let lastStep = -1
let pausedAnims: Animation[] = []

const frame = (now: number): void => {
  raf = requestAnimationFrame(frame)
  let dt = last ? (now - last) / 1000 : 0
  last = now
  if (dt > 0.1) dt = 0.1
  if (props.paused) return
  const vr = director.visualRate
  const before = director.phase
  if (!returning.value) director.frame(dt, props.speed)
  if (director.phase === 'fight') noteBattleFrame(dt)
  // A bought 2× drains only on battle time actually run at 2× (past the pause gate).
  if (director.phase === 'fight' && props.speed === 2) tickSpeedBoost(dt * 1000)
  if (director.phase !== before) emit('phase', director.phase)
  const stepped = props.battle.stepIndex !== lastStep
  if (stepped) lastStep = props.battle.stepIndex
  clock.advance(dt * 1000 * vr)
  tickFalls()
  tickHoles()

  if (director.phase === 'intro' && !vsShown.value && props.opponent && director.introTime >= 0.26) {
    vsShown.value = true
    sfx.once(props.opponent.boss ? 'boss-incoming' : 'vs-whoosh', props.opponent.boss ? 0.055 : 0.045)
  }
  if (warcrySide.value.player || warcrySide.value.enemy) {
    const tt = props.battle.t
    if ((warcrySide.value.player && warcryUntil.player <= tt) || (warcrySide.value.enemy && warcryUntil.enemy <= tt)) {
      warcrySide.value = { player: warcryUntil.player > tt, enemy: warcryUntil.enemy > tt }
    }
  }

  const idle = director.phase === 'done' && !returning.value && particles.alive === 0 && shakeT <= 0 && !dirty && clock.pending === 0
  if (!idle) {
    if (returning.value) tickReturn(dt)
    else render(dt, stepped)
    dirty = false
  }
  // the unit layer keeps drawing while idle too: units breathe on the result
  tickPortal(dt)
  layer.draw(clock.now, dt * vr, unitSrc)
  if (oneCanvas.value) {
    particles.update(dt * 1000 * vr)
    if (layer.context) particles.draw(layer.context)
  } else if (ctx && (particles.alive > 0 || dirty)) {
    particles.update(dt * 1000 * vr)
    ctx.clearRect(0, 0, boxW, boxH)
    particles.draw(ctx)
  }
  tickShake(dt)
  readMeteor()
}

watch(() => props.paused, (p) => {
  const root = rootEl.value
  last = 0
  if (!root || typeof root.getAnimations !== 'function') return
  if (p) {
    pausedAnims = root.getAnimations({ subtree: true }).filter((a) => a.playState === 'running')
    for (const a of pausedAnims) a.pause()
  } else {
    for (const a of pausedAnims) if (a.playState === 'paused') a.play()
    pausedAnims = []
  }
})

/** Lab: advance exactly one sim step (use while paused). */
const stepOnce = (): void => {
  const before = director.phase
  director.stepOnce()
  if (director.phase !== before) emit('phase', director.phase)
  const stepped = props.battle.stepIndex !== lastStep
  if (stepped) lastStep = props.battle.stepIndex
  clock.advance(1000 / 30)
  tickFalls()
  tickHoles()
  render(1 / 30, stepped)
  layer.draw(clock.now, 1 / 30, unitSrc)
  particles.update(1000 / 30)
  if (oneCanvas.value) {
    if (layer.context) particles.draw(layer.context)
  } else if (ctx) {
    ctx.clearRect(0, 0, boxW, boxH)
    particles.draw(ctx)
  }
}

let resizeObs: ResizeObserver | null = null
onMounted(() => {
  layer.reduced = reduced || lowFx.value
  refreshLayerArt()
  cacheRect()
  if (typeof ResizeObserver !== 'undefined' && rootEl.value) {
    resizeObs = new ResizeObserver(() => {
      cacheRect()
      // Keep a held / paused frame correct while the arena grows or shrinks.
      if (!returning.value) render(0, false)
      layer.draw(clock.now, 0, unitSrc)
    })
    resizeObs.observe(rootEl.value)
  }
  lastStep = props.battle.stepIndex
  // Events queued at construction (start, traits, opening relics) play as the fight begins.
  render(0, false)
  if (props.hold) setPortal('open')
  else if (director.phase === 'intro') {
    setPortal('flare')
    sfx.once('portal-open', 0.03)
  } else onFight()
  emit('phase', director.phase)
  raf = requestAnimationFrame(frame)
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  window.clearTimeout(slowmoTimer)
  resizeObs?.disconnect()
  clock.flush()
  director.dispose()
  particles.clear()
  returnResolve?.()
  returnResolve = null
})

defineExpose({
  rootEl,
  stepOnce,
  walkBack,
  /** For the lab's readout. */
  director
})

// ─── Template helpers ────────────────────────────────────────────────────────
const chipsFor = (side: Side): Chip[] => chips.value.filter((c) => c.side === side)
/** The painted crossed swords between the army bars, once they land. */
const swordsArt = computed(() => artSrc('icon-crossed-swords'))
/** The painted shield on shield-absorb numbers (a CSS var the pooled
 *  numbers' `::before` reads), else its inline SVG. */
const rootStyle = computed<Record<string, string>>(() => {
  const shield = artSrc('icon-shield')
  // Absolute: a url() inside a custom property is resolved where it is USED
  // (the component's stylesheet), not where it is set.
  const style: Record<string, string> = {}
  if (shield) style['--absorb-icon'] = cssUrl(new URL(shield, document.baseURI).href)
  return style
})
const bossName = computed(() => (props.opponent?.boss ? props.opponent.name : ''))
// Army bar portraits: the hero frame wears the player's shield, the boss frame
// a skull (the painted HUD icons; the frames themselves are kit parts).
const heroIconArt = computed(() => artSrc('icon-shield'))
// On a boss round the boss frame shows that boss's own painting (the VS card's
// portrait); every other foe a skull.
const bossIconArt = computed(() => {
  const boss = props.opponent?.boss
  return (boss && artSrc(bossArt(boss))) || artSrc('icon-skull')
})
const bossFace = computed(() => !!props.opponent?.boss && !!artSrc(bossArt(props.opponent.boss)))
// The painted lightning of the kit (sheet 7) on the 2× toggle.
const speedArt = runeIconSrc('speed')
// The 1× / 2× switch (MergeIdleWar's pattern): 2× wears the movie icon while it
// still has to be bought with a rewarded video, and is never a dead button.
const showMovie = computed(() => twoXNeedsAd.value && props.speed !== 2)
const boostMinutes = SPEED_BOOST_MS / 60_000
const speedOptions = computed(() => ([1, 2] as const).map((v) => ({
  v,
  on: props.speed === v,
  locked: v === 2 && props.speed !== 2 && !canPick2x.value,
  movie: v === 2 && showMovie.value,
  // a free minute of 2× (every 4th round) is waiting: the 2× segment bounces a few times
  gift: v === 2 && props.speed !== 2 && speedGiftPending.value
})))
const boostClock = computed(() => {
  if (!speedAdGated || speedBoostMs.value <= 0) return ''
  const sec = Math.ceil(speedBoostMs.value / 1000)
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
})
</script>

<template lang="pug">
  div.bv(
    ref="rootEl"
    :class="{ 'bv-sd': suddenDeath, 'bv-slowmo': slowmo, 'bv-slowmo-win': slowmoWin, 'bv-returning': returning, 'bv-warcry-p': warcrySide.player, 'bv-warcry-e': warcrySide.enemy, 'bv-reduced': reduced }"
    :style="rootStyle"
  )
    div.bv-zoom(:style="{ '--zo-x': zoomOrigin.x + '%', '--zo-y': zoomOrigin.y + '%' }")
      div.bv-world(ref="worldEl")
        div.bv-decals(ref="decalEl")
        //- ── Entities (direct-DOM hot path; Vue only mounts them) ──
        div.bv-ent(
          v-for="e in ents"
          :key="e.id"
          :ref="entRef(e.id)"
          :data-entity-id="e.id"
          :data-lesson="e.side === 'player' && e.slot >= 0 && !e.summoned ? 'fighter-' + e.slot : undefined"
        )
          //- An EMPTY anchor box for lessons (`.au`, `.au-body`, `[data-rank-pips]`):
          //- the unit itself is drawn on the unit canvas below.
          div.au.bv-anchor(:style="{ '--scale': e.scale }")
            div.au-body
            div.bv-anchor-pips(v-if="e.family" data-rank-pips :style="{ '--pips': Math.min(8, Math.floor(e.rank)) }")
        canvas.bv-units(ref="unitCanvasEl")
        canvas.bv-particles(ref="canvasEl" :class="{ 'is-idle': oneCanvas }")
        //- ── Projectiles (pooled) ──
        div.bv-proj(v-for="i in PROJ_POOL" :key="'p' + i" :ref="projRefs[i - 1]" style="display: none")
          div.bv-proj-trail
          div.bv-proj-art
        svg.bv-chains(ref="chainSvg" viewBox="0 0 100 100" preserveAspectRatio="none")
        div.bv-fx(ref="fxEl")
        //- ── Relic pops ──
        div.bv-relic(
          v-for="p in relicPops" :key="'r' + p.id"
          :style="{ left: p.x + '%', top: p.y + '%', '--c': p.accent }"
        )
          img(v-if="p.art" :src="p.art" alt="" draggable="false")
          div.bv-relic-dot(v-else)
        //- ── Damage numbers (pooled) ──
        div.bv-num(v-for="i in NUM_POOL" :key="'n' + i" :ref="numRefs[i - 1]")

    //- ── Screen-space overlays (never shake) ──
    div.bv-vignette-sd
    div.bv-vignette-slowmo
    div.bv-vignette-warcry

    //- Side HP bars + trait chips
    div.bv-top(v-if="hud")
      div.bv-side.bv-side-p
        div.bv-army
          span.bv-face.bv-face--hero(aria-hidden="true")
            img(v-if="heroIconArt" :src="heroIconArt" alt="" draggable="false")
          div.bv-bar(
            :aria-label="t('legionArena.yourArmy')"
            role="img"
            :class="{ 'is-chord': adChordAvailable }"
            @pointerdown="adChordAvailable && registerArmyBarChordTap()"
            @touchstart.passive="adChordAvailable && registerArmyBarChordTap()"
            @click="adChordAvailable && registerArmyBarChordTap()"
          )
            div.bv-bar-groove
              div.bv-bar-trail(ref="barPTrail")
              div.bv-bar-fill(ref="barPFill")
              span.bv-bar-marks

      div.bv-top-mid
        img(v-if="swordsArt" :src="swordsArt" alt="" draggable="false")
        svg(v-else viewBox="0 0 24 24" aria-hidden="true")
          path(d="M4 3 L13 12 L11.5 13.5 L2.5 4.5 V3 Z M20 3 L11 12 L12.5 13.5 L21.5 4.5 V3 Z M9 14 L5 18 M15 14 L19 18 M3.5 19.5 L6.5 16.5 M20.5 19.5 L17.5 16.5" fill="#dfe8f5" stroke="#10182a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round")
      div.bv-side.bv-side-e
        div.bv-army
          div.bv-bar(:aria-label="t('legionArena.enemyArmy')" role="img")
            div.bv-bar-groove
              div.bv-bar-trail(ref="barETrail")
              div.bv-bar-fill(ref="barEFill")
              span.bv-bar-marks
          span.bv-face.bv-face--boss(aria-hidden="true" :class="{ 'is-portrait': bossFace }")
            img(v-if="bossIconArt" :src="bossIconArt" alt="" draggable="false")
        //- Under the bar: above it the name sat behind the scene's relic strip.
        span.bv-boss-name.game-text(v-if="bossName") {{ bossName }}
        div.bv-chips
          TransitionGroup(name="chip")
            div.bv-chip(v-for="c in chipsFor('enemy')" :key="c.id" :style="{ '--fc': familyColor(c.family) }" :class="{ 'has-medal': !!medalFor(c.family) }")
              img.bv-chip-medal(v-if="medalFor(c.family)" :src="medalFor(c.family) ?? undefined" alt="" draggable="false")
              FamilyGlyph.bv-chip-glyph(v-else :family="c.family")
              span.bv-chip-n {{ c.level }}

    //- Banners
    Transition(name="bv-fade")
      VsBanner(v-if="vsShown && opponent" :opponent="opponent")
    Transition(name="bv-pop")
      div.bv-fight.game-text(v-if="fightPop") {{ t('legionArena.fight') }}
    Transition(name="bv-pop")
      div.bv-sd-banner.game-text(v-if="sdBanner") {{ t('legionArena.suddenDeath') }}
    Transition(name="bv-fade")
      ResultBanner(v-if="outcome && !bannerGone" :outcome="outcome")

    //- HUD
    template(v-if="hud")
      div.bv-speed(
        v-if="showSpeed"
        role="radiogroup"
        data-lesson="speed-btn"
        :aria-label="t('legionArena.speed', { n: speed })"
        :class="{ 'reveal-pop reveal-fresh': speedFresh, 'is-fast': speed > 1 }"
      )
        button.bv-speed__opt(
          v-for="o in speedOptions"
          :key="o.v"
          type="button"
          role="radio"
          :aria-checked="o.on"
          :disabled="o.locked"
          :class="{ 'is-on': o.on, 'is-locked': o.locked, 'is-gift': o.gift }"
          :aria-label="o.movie ? t('legionArena.speedAd', { m: boostMinutes }) : t('legionArena.speed', { n: o.v })"
          @click="emit('pickSpeed', o.v)"
        )
          img.bv-speed__bolt(v-if="o.v === 2 && !o.movie && speedArt" :src="speedArt" alt="" draggable="false")
          IconMovie.bv-speed__movie(v-if="o.movie")
          span.game-text {{ t('legionArena.speedValue', { n: o.v }) }}
        span.bv-speed__clock.game-text(v-if="boostClock" aria-hidden="true") {{ boostClock }}
      Transition(name="bv-fade")
        button.bv-meteor(
          v-if="meteorUi.owned && !meteorUi.cast"
          type="button"
          data-lesson="meteor-btn"
          :class="{ 'is-ready': canCast, 'is-locked': meteorLocked, 'is-coach': coaching }"
          :disabled="!canCast"
          :aria-label="t('legionArena.meteor')"
          @click="onMeteorTap"
        )
          svg.bv-meteor-ring(viewBox="0 0 48 48" aria-hidden="true")
            circle(cx="24" cy="24" r="21" fill="rgba(10, 14, 30, 0.82)" stroke="#1a0c04" stroke-width="3")
            circle(
              cx="24" cy="24" r="21" fill="none" stroke="#ff8a1f" stroke-width="3.5" stroke-linecap="round"
              :stroke-dasharray="RING" :stroke-dashoffset="RING * (1 - meteorUi.charge)"
              transform="rotate(-90 24 24)"
            )
            //- Once charged: a thin inner ring runs down to the auto-cast.
            circle(
              v-if="meteorUi.ready"
              cx="24" cy="24" r="16.5" fill="none" stroke="#ffe7a0" stroke-width="1.6" stroke-linecap="round" opacity="0.85"
              :stroke-dasharray="RING_IN" :stroke-dashoffset="RING_IN * (1 - meteorUi.auto)"
              transform="rotate(-90 24 24)"
            )
          img.bv-meteor-icon(v-if="meteorArt" :src="meteorArt" alt="" draggable="false")
          div.bv-meteor-icon.bv-meteor-fallback(v-else)
          span.bv-meteor-embers(v-if="canCast")
            i
            i
            i
      Transition(name="bv-coach")
        div.bv-coach(v-if="coaching" aria-hidden="true")
          TapFinger.bv-coach-hand
</template>

<style scoped lang="sass">
.bv
  position: absolute
  inset: 0
  // Above the backdrop (whose portal has its own z): the world layer below is a
  // stacking context of its own, so the whole view must sit on top as one.
  z-index: 1
  overflow: hidden
  // One unit's box edge — the JS mirror is `uPx` in cacheRect().
  --u: clamp(36px, min(17.5cqw, 21cqh), 120px)
.bv-zoom, .bv-world
  position: absolute
  inset: 0
.bv-zoom
  transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.3, 1)
  transform-origin: 50% 55%
.bv-slowmo .bv-zoom
  transform: scale(1.045)
// A win's push-in: deeper, centred on the last foe, eased in fast and out slow.
.bv-slowmo-win .bv-zoom
  transform-origin: var(--zo-x, 50%) var(--zo-y, 55%)
  transform: scale(1.16)
  transition: transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1)
.bv-reduced.bv-slowmo .bv-zoom
  transform: none
.bv-world
  will-change: transform

.bv-decals
  position: absolute
  inset: 0
  z-index: 5

.bv-ent
  position: absolute
  left: 0
  top: 0
  will-change: transform
  pointer-events: none
.bv-anchor
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u, 56px) * var(--scale, 1))
  height: calc(var(--u, 56px) * var(--scale, 1))
  transform: translate(-50%, -88%)
  pointer-events: none
.bv-anchor .au-body
  position: absolute
  inset: 0
.bv-anchor-pips
  position: absolute
  left: 50%
  top: 95%
  transform: translateX(-50%)
  width: calc(var(--u, 56px) * (0.155 * var(--pips, 1) + 0.06))
  height: calc(var(--u, 56px) * 0.17)
// Every battle unit, drawn (arenaCanvas.ts) — where the unit DOM used to stack.
.bv-units
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  pointer-events: none
  z-index: 1000
.bv-ent.bv-dead
  opacity: 0 !important
  visibility: hidden
  transition: none
.bv-ent.bv-rise :deep(.au)
  animation: bv-rise 0.75s 0.1s cubic-bezier(0.2, 1.2, 0.4, 1) both
@keyframes bv-rise
  0%
    translate: 0 45%
    scale: 0.4 0.2
    opacity: 0
  60%
    translate: 0 -6%
    scale: 1.08
    opacity: 1
  100%
    translate: 0 0
    scale: 1
    opacity: 1
.bv-returning :deep(.au-hp)
  opacity: 0
// The worm under ground: the body sinks away, a mound (FX layer) marks it.
.bv-ent :deep(.au-body)
  transition: translate 0.25s ease-in, opacity 0.25s ease-in
.bv-ent.bv-burrowed :deep(.au-body)
  translate: 0 55%
  opacity: 0
.bv-ent.bv-burrowed :deep(.au-hp), .bv-ent.bv-burrowed :deep(.au-shadow), .bv-ent.bv-burrowed :deep(.au-ring)
  opacity: 0
// A boss-born slime hops out of its parent.
.bv-ent.bv-birth :deep(.au)
  animation: bv-birth 0.7s cubic-bezier(0.34, 1.5, 0.5, 1) both
@keyframes bv-birth
  0%
    scale: 0
    translate: 0 -60%
  45%
    scale: 1.08
    translate: 0 -70%
  80%
    scale: 1.14 0.86
    translate: 0 4%
  100%
    scale: 1
    translate: 0 0

.bv-particles
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  pointer-events: none
  z-index: 1150
  &.is-idle
    display: none

// ── Projectiles: positioned by the rAF, art per element ──
.bv-proj
  position: absolute
  left: 0
  top: 0
  width: 0
  height: 0
  z-index: 1150
  pointer-events: none
  will-change: transform
.bv-proj-art
  position: absolute
  left: 0
  top: 0
  transform: translate(-50%, -50%) rotate(90deg)
  background-repeat: no-repeat
  background-position: center
// Glow = a soft gradient disc behind the art (a drop-shadow filter here re-blurs
// every repaint of the stepping sprite sheet — measured: the costliest raster).
.bv-proj::before
  content: ''
  position: absolute
  left: 0
  top: 0
  width: calc(var(--u) * 0.62 * var(--ps, 1))
  height: calc(var(--u) * 0.62 * var(--ps, 1))
  transform: translate(-50%, -50%)
  border-radius: 50%
  background: radial-gradient(circle, color-mix(in srgb, var(--pc) 55%, transparent) 0%, transparent 68%)
.pk-dot::before
  display: none
.pk-anim .bv-proj-art
  width: calc(var(--u) * 0.6 * var(--ps, 1))
  height: calc(var(--u) * 0.6 * var(--ps, 1))
  background-size: 300% 300%
  animation: bv-sheet 0.5s step-end infinite
.pk-still .bv-proj-art
  width: calc(var(--u) * 0.5 * var(--ps, 1))
  height: calc(var(--u) * 0.5 * var(--ps, 1))
  background-size: contain
.pk-dot .bv-proj-art
  width: calc(var(--u) * 0.2 * var(--ps, 1))
  height: calc(var(--u) * 0.2 * var(--ps, 1))
  border-radius: 50%
  background: radial-gradient(circle, #ffffff 0%, var(--pc) 45%, transparent 72%)
  box-shadow: 0 0 10px 3px var(--pc)
// A short glowing tail behind the projectile (it is rotated along the path).
.bv-proj-trail
  position: absolute
  left: calc(var(--u) * -0.62)
  top: 0
  width: calc(var(--u) * 0.62)
  height: calc(var(--u) * 0.1)
  transform: translateY(-50%)
  border-radius: 9999px
  background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--pc) 70%, transparent) 100%)
  opacity: 0.85
@keyframes bv-sheet
  0%
    background-position: 0% 0%
  11.111%
    background-position: 50% 0%
  22.222%
    background-position: 100% 0%
  33.333%
    background-position: 0% 50%
  44.444%
    background-position: 50% 50%
  55.555%
    background-position: 100% 50%
  66.666%
    background-position: 0% 100%
  77.777%
    background-position: 50% 100%
  88.888%
    background-position: 100% 100%

.bv-chains
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  pointer-events: none
  // Above the FX layer: a bolt is thin and must never vanish under a black hole.
  z-index: 1165
  overflow: visible
.bv-fx
  position: absolute
  inset: 0
  pointer-events: none
  z-index: 1160

// ── Relic pops ──
.bv-relic
  position: absolute
  width: calc(var(--u) * 0.72)
  height: calc(var(--u) * 0.72)
  transform: translate(-50%, -50%)
  z-index: 1165
  border-radius: 50%
  background: radial-gradient(circle, color-mix(in srgb, var(--c) 45%, transparent) 0%, transparent 70%)
  animation: bv-relic 1.3s cubic-bezier(0.2, 1.4, 0.4, 1) forwards
  pointer-events: none
  img
    width: 100%
    height: 100%
    object-fit: contain
    filter: drop-shadow(0 0 6px var(--c)) drop-shadow(0 2px 2px rgba(0, 0, 0, 0.6))
.bv-relic-dot
  width: 100%
  height: 100%
  border-radius: 50%
  background: var(--c)
@keyframes bv-relic
  0%
    transform: translate(-50%, -20%) scale(0.2)
    opacity: 0
  25%
    transform: translate(-50%, -50%) scale(1.25)
    opacity: 1
  70%
    transform: translate(-50%, -70%) scale(1)
    opacity: 1
  100%
    transform: translate(-50%, -110%) scale(0.85)
    opacity: 0

// ── Damage numbers (animated by WAAPI) ──
.bv-num
  position: absolute
  left: 0
  top: 0
  opacity: 0
  transform: translate(-50%, -50%)
  font-weight: 900
  font-size: clamp(11px, calc(var(--u) * 0.3), 22px)
  line-height: 1
  white-space: nowrap
  pointer-events: none
  z-index: 1170
  color: #fff
  text-shadow: 1px 1px 0 #000, -1px 1px 0 #000, 1px -1px 0 #000, -1px -1px 0 #000, 0 0 6px rgba(0, 0, 0, 0.6)
  font-variant-numeric: tabular-nums
.num-crit
  color: #ffe23a
  font-size: clamp(13px, calc(var(--u) * 0.38), 28px)
  text-shadow: 1.5px 1.5px 0 #6a2a00, -1px 1px 0 #6a2a00, 1px -1px 0 #6a2a00, -1px -1px 0 #6a2a00, 0 0 10px rgba(255, 180, 40, 0.9)
.num-heal
  color: #6fff8f
.num-hurt
  color: #ffc2b8
.num-absorb
  color: #eaf6ff
  font-size: clamp(9px, calc(var(--u) * 0.24), 17px)
  &::before
    content: ''
    display: inline-block
    width: 0.85em
    height: 0.95em
    margin-right: 0.12em
    vertical-align: -0.1em
    background: var(--absorb-icon, url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 22'><path d='M10 1 L18 4 V10 C18 15 14 19 10 21 C6 19 2 15 2 10 V4 Z' fill='%23dff1ff' stroke='%23000' stroke-width='2'/></svg>")) center / contain no-repeat
.num-burn
  color: #ffa04a
  font-size: clamp(9px, calc(var(--u) * 0.24), 17px)
.num-poison
  color: #b6ff5c
  font-size: clamp(9px, calc(var(--u) * 0.24), 17px)
.num-chain
  color: #8ff6ff
.num-blast
  color: #ffb13b
  font-size: clamp(13px, calc(var(--u) * 0.38), 28px)
.num-frost
  color: #bfe6ff
.num-void
  color: #d8b0ff
.num-execute
  color: #ff4a62
  font-size: clamp(15px, calc(var(--u) * 0.48), 34px)

// ── Overlays ──
.bv-vignette-sd, .bv-vignette-slowmo, .bv-vignette-warcry
  position: absolute
  inset: 0
  pointer-events: none
  opacity: 0
  transition: opacity 0.4s ease
.bv-vignette-sd
  z-index: 1175
  background: radial-gradient(ellipse at center, rgba(255, 0, 0, 0) 45%, rgba(200, 10, 20, 0.42) 100%)
.bv-sd .bv-vignette-sd
  opacity: 1
  animation: bv-sd 0.9s ease-in-out infinite alternate
@keyframes bv-sd
  from
    opacity: 0.55
  to
    opacity: 1
.bv-vignette-slowmo
  z-index: 1176
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0) 40%, rgba(0, 0, 0, 0.55) 100%)
  backdrop-filter: saturate(0.6)
.bv-slowmo .bv-vignette-slowmo
  opacity: 1
  transition-duration: 0.12s
// A win's vignette is warm, not grey: the moment reads as triumph.
.bv-slowmo-win .bv-vignette-slowmo
  background: radial-gradient(ellipse at var(--zo-x, 50%) var(--zo-y, 55%), rgba(255, 220, 120, 0) 35%, rgba(60, 30, 0, 0.55) 100%)
  backdrop-filter: saturate(1.15)
.bv-vignette-warcry
  z-index: 1174
  background: radial-gradient(ellipse at 25% 55%, rgba(255, 70, 30, 0) 50%, rgba(255, 50, 20, 0.26) 100%)
.bv-warcry-p .bv-vignette-warcry
  opacity: 1
  animation: bv-warcry 0.55s ease-in-out infinite alternate
@keyframes bv-warcry
  from
    opacity: 0.55
  to
    opacity: 1

// ── Top: side HP bars ──
// The scene rides its own trait chips + relic strip on the arena's top edge,
// so the army bars sit one chip-row below it.
.bv-top
  position: absolute
  left: 3%
  right: 3%
  top: var(--bv-top, clamp(40px, 10.5cqh, 60px))
  display: flex
  align-items: flex-start
  gap: 1.5%
  z-index: 1200
  pointer-events: none
.bv-side
  flex: 1
  min-width: 0
  display: flex
  flex-direction: column
  gap: 3px
.bv-side-e
  position: relative
  align-items: flex-end
// A bar row: [portrait][framed bar] for the player, mirrored for the foe.
.bv-army
  display: flex
  align-items: center
  width: 100%
  min-width: 0
.bv-side-e .bv-army
  justify-content: flex-end
// Ad builds only: the tester's interstitial chord (#ad-trigger-1) listens on
// the player's bar. Silent: no cursor, no highlight.
.bv-bar.is-chord
  pointer-events: auto
  touch-action: manipulation
  -webkit-tap-highlight-color: transparent
// Commander portraits: the painted hero / boss frames, or a drawn bronze /
// spiked-iron ring; they overlap the bar's end cap a little.
.bv-face
  --face: clamp(22px, 7.2cqmin, 40px)
  position: relative
  flex: none
  width: var(--face)
  height: var(--face)
  display: grid
  place-items: center
  z-index: 1
  border-radius: 50%
  img
    width: 58%
    height: 58%
    object-fit: contain
    filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.7))
.bv-face--hero
  margin-right: calc(var(--face) * -0.18)
  border-image: var(--rk-frame-hero) 50% fill / 50% stretch
  background: var(--rk-frame-hero-clear, radial-gradient(circle, #1a2436 55%, transparent 56%))
  box-shadow: var(--rk-frame-hero-clear, 0 0 0 2px var(--rk-bronze), 0 0 0 3.5px var(--rk-ink), inset 0 0 0 1px var(--rk-bronze-deep))
.bv-face--boss
  margin-left: calc(var(--face) * -0.18)
  // a boss portrait fills the frame's dark middle (clipped to it)
  &.is-portrait img
    width: 64%
    height: 64%
    border-radius: 50%
    object-fit: cover
    object-position: 50% 30%
  border-image: var(--rk-frame-boss) 50% fill / 50% stretch
  background: var(--rk-frame-boss-clear, radial-gradient(circle, #241018 55%, transparent 56%))
  box-shadow: var(--rk-frame-boss-clear, 0 0 0 2px #5a5f6e, 0 0 0 3.5px var(--rk-ink), 0 0 8px rgba(255, 60, 60, 0.45))
// The bar: a bronze frame (painted, or drawn) around a dark groove; the red
// gem fill and the trail run inside the groove; 25 / 50 / 75 % notches sit on
// top of the fill.
.bv-bar
  // the groove's height; the painted frame (624×100: a 25 % rim, 10 % caps)
  // adds half of it above and below and a gem cap at each end
  --bar-h: clamp(8px, 2.6cqmin, 14px)
  position: relative
  flex: 1
  min-width: 0
  height: var(--bar-h)
  border: 0 solid transparent
  border-width: calc(var(--bar-h) * 0.5) calc(var(--bar-h) * 1.1)
  border-image: var(--rk-hpbar-frame) 25% 10% fill / calc(var(--bar-h) * 0.5) calc(var(--bar-h) * 1.1) stretch
  border-radius: 9999px
  background: var(--rk-hpbar-frame-clear, linear-gradient(180deg, var(--rk-bronze-hi), var(--rk-bronze) 45%, var(--rk-bronze-deep)))
  box-shadow: var(--rk-hpbar-frame-clear, 0 0 0 1.5px var(--rk-ink), 0 2px 3px rgba(0, 0, 0, 0.55))
  box-sizing: content-box
.bv-bar-groove
  position: absolute
  inset: 0
  border-radius: 9999px
  overflow: hidden
  background: linear-gradient(180deg, #06080f, #1a1320)
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.8)
.bv-bar-fill, .bv-bar-trail
  position: absolute
  inset: 0
  border-radius: inherit
.bv-side-p .bv-bar-fill, .bv-side-p .bv-bar-trail
  transform-origin: 0 50%
.bv-side-e .bv-bar-fill, .bv-side-e .bv-bar-trail
  transform-origin: 100% 50%
.bv-bar-trail
  background: #fff3c0
  opacity: 0.8
// Red gem for both armies (the portraits say whose is whose): the painted
// fill, or a drawn glossy crimson; the foe's runs a shade deeper.
.bv-bar-fill
  background: var(--rk-hp-fill, none) center / 100% 100%, var(--rk-hp-fill-clear, linear-gradient(180deg, #ffb3a6 0%, #ff4d4d 38%, #c41e2a 72%, #7a0f1c 100%))
.bv-side-e .bv-bar-fill
  filter: saturate(1.15) brightness(0.86)
.bv-bar-marks
  position: absolute
  inset: 0
  pointer-events: none
  background: linear-gradient(90deg, transparent calc(25% - 1px), rgba(12, 8, 14, 0.85) calc(25% - 1px) calc(25% + 1px), transparent calc(25% + 1px) calc(50% - 1.5px), rgba(12, 8, 14, 0.9) calc(50% - 1.5px) calc(50% + 1.5px), transparent calc(50% + 1.5px) calc(75% - 1px), rgba(12, 8, 14, 0.85) calc(75% - 1px) calc(75% + 1px), transparent calc(75% + 1px))
  &::after
    content: ''
    position: absolute
    inset: 0 0 50% 0
    background: linear-gradient(90deg, transparent calc(25% - 1px), rgba(255, 220, 160, 0.35) calc(25% - 1px) calc(25% + 1px), transparent calc(25% + 1px) calc(50% - 1.5px), rgba(255, 220, 160, 0.4) calc(50% - 1.5px) calc(50% + 1.5px), transparent calc(50% + 1.5px) calc(75% - 1px), rgba(255, 220, 160, 0.35) calc(75% - 1px) calc(75% + 1px), transparent calc(75% + 1px))
.bv-sd .bv-bar-fill
  animation: bv-bar-sd 0.5s ease-in-out infinite alternate
@keyframes bv-bar-sd
  to
    filter: brightness(1.5) saturate(1.3)
.bv-top-mid
  flex: none
  width: clamp(14px, 4.5cqmin, 26px)
  margin-top: -2px
  svg, img
    width: 100%
    height: auto
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.8))
  img
    display: block
    aspect-ratio: 1
    object-fit: contain
.bv-boss-name
  // in the flow, right under the enemy bar, clear of the boss frame
  margin-right: calc(clamp(22px, 7.2cqmin, 40px) * 0.9)
  font-weight: 900
  font-size: clamp(9px, 2.8cqmin, 14px)
  color: #ffb0a0
  letter-spacing: 0.04em
  line-height: 1
  white-space: nowrap
  overflow: hidden
  text-overflow: ellipsis
  max-width: calc(100% - clamp(22px, 7.2cqmin, 40px) * 0.9)

// Trait chips under each bar.
.bv-chips
  display: flex
  gap: 3px
  flex-wrap: wrap
.bv-side-e .bv-chips
  justify-content: flex-end
.bv-chip
  display: inline-flex
  align-items: center
  gap: 1px
  padding: 1px 5px 1px 3px
  border-radius: 9999px
  background: linear-gradient(180deg, color-mix(in srgb, var(--fc) 55%, #10131f) 0%, #0c0f1a 100%)
  border: 1.5px solid var(--fc)
  box-shadow: 0 0 8px color-mix(in srgb, var(--fc) 70%, transparent)
  color: #fff
// Rune Forge: the painted medallion stands for the family, the level sits on
// a small slate tab beside it (no drawn pill).
.bv-chip.has-medal
  padding: 0 calc(var(--chip-m) * 0.22) 0 0
  gap: 0
  border: 0
  border-radius: 0
  background: none
  box-shadow: none
  --chip-m: clamp(18px, 5cqmin, 26px)
  .bv-chip-n
    margin-left: calc(var(--chip-m) * -0.18)
    padding: 1px 4px 1px calc(var(--chip-m) * 0.22)
    border-radius: 0 6px 6px 0
    background: linear-gradient(180deg, #2f4262, #1a2436)
    box-shadow: inset 0 0 0 1px var(--rk-bronze), 0 0 0 1px var(--rk-ink)
    color: var(--rk-cream)
.bv-chip-medal
  position: relative
  z-index: 1
  width: var(--chip-m)
  height: var(--chip-m)
  object-fit: contain
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.7))
.bv-chip-glyph
  width: clamp(10px, 3.2cqmin, 16px)
  height: clamp(10px, 3.2cqmin, 16px)
  color: var(--fc)
  filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.9))
.bv-chip-n
  font-weight: 900
  font-size: clamp(9px, 2.8cqmin, 13px)
  line-height: 1
  text-shadow: 1px 1px 0 #000
.chip-enter-active
  animation: bv-chip-in 0.45s cubic-bezier(0.2, 1.6, 0.4, 1)
.chip-leave-active
  transition: opacity 0.3s ease, transform 0.3s ease
.chip-leave-to
  opacity: 0
  transform: translateY(-40%)
@keyframes bv-chip-in
  0%
    transform: scale(0.2)
    opacity: 0
  100%
    transform: scale(1)
    opacity: 1

// ── Word banners ──
.bv-fight, .bv-sd-banner
  position: absolute
  left: 50%
  top: 33%
  transform: translate(-50%, -50%)
  z-index: 1220
  pointer-events: none
  font-weight: 900
  font-style: italic
  white-space: nowrap
.bv-fight
  font-size: clamp(26px, 12cqmin, 72px)
  color: #fff4c8
  text-shadow: 2px 2px 0 #3a1a00, -1px -1px 0 #3a1a00, 0 0 20px #ff9a2e
.bv-sd-banner
  top: 30%
  font-size: clamp(18px, 7.5cqmin, 44px)
  color: #ff6a6a
  text-shadow: 2px 2px 0 #2a0000, -1px -1px 0 #2a0000, 0 0 16px rgba(255, 30, 30, 0.9)
  letter-spacing: 0.04em

.bv-fade-enter-active, .bv-fade-leave-active
  transition: opacity 0.3s ease
.bv-fade-enter-from, .bv-fade-leave-to
  opacity: 0
.bv-pop-enter-active
  animation: bv-pop-in 0.38s cubic-bezier(0.2, 1.6, 0.4, 1)
.bv-pop-leave-active
  transition: opacity 0.25s ease, transform 0.25s ease
.bv-pop-leave-to
  opacity: 0
  transform: translate(-50%, -80%) scale(1.2)
@keyframes bv-pop-in
  0%
    transform: translate(-50%, -50%) scale(2.4)
    opacity: 0
  100%
    transform: translate(-50%, -50%) scale(1)
    opacity: 1

// ── HUD: speed switch (bottom-left), meteor (bottom-right) ──
// One kit slab (slate gem) holding two segments, 1× and 2×; the picked one is
// the amber gem set into it (MergeIdleWar's switch, in Rune Forge). 2× wears
// the movie icon while it still costs a rewarded video. --b is its height.
.bv-speed
  --b: clamp(38px, 11cqmin, 50px)
  position: absolute
  left: 2.5%
  bottom: 3%
  z-index: 1240
  height: var(--b)
  display: inline-flex
  align-items: stretch
  gap: calc(var(--b) * 0.06)
  padding: calc(var(--b) * 0.1) calc(var(--b) * 0.14)
  border-style: solid
  border-color: var(--rk-bronze)
  border-width: calc(var(--b) * 0.16) calc(var(--b) * 0.3)
  border-radius: calc(var(--b) * 0.3)
  border-image: var(--rk-btn-secondary) 26% 19% fill / calc(var(--b) * 0.16) calc(var(--b) * 0.3) stretch
  background: var(--rk-btn-secondary-clear, linear-gradient(180deg, #4d6a8e, #263850))
  box-shadow: var(--rk-btn-secondary-clear, inset 0 0 0 2px var(--rk-rune), 0 0 0 1.5px var(--rk-ink))
  pointer-events: auto
  filter: drop-shadow(0 3px 0 rgba(3, 6, 12, 0.6))
  // the invitation at 1×: a pre-drawn rune glow whose OPACITY breathes
  &::before
    content: ''
    position: absolute
    inset: calc(var(--b) * -0.12) calc(var(--b) * -0.3)
    border-radius: 40%
    box-shadow: 0 0 calc(var(--b) * 0.35) rgba(95, 230, 255, 0.55)
    opacity: 0
    pointer-events: none
    animation: bv-speed-invite 2.4s ease-in-out infinite
.bv-speed__opt
  position: relative
  display: inline-flex
  align-items: center
  justify-content: center
  gap: calc(var(--b) * 0.06)
  min-width: calc(var(--b) * 0.95)
  margin: calc(var(--b) * -0.06) 0
  padding: 0 calc(var(--b) * 0.12)
  border: 0 solid transparent
  border-radius: calc(var(--b) * 0.2)
  background: none
  color: rgba(244, 236, 216, 0.62)
  font-weight: 900
  font-size: calc(var(--b) * 0.34)
  line-height: 1
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  transition: transform 0.1s ease, color 0.15s ease
  > span
    text-shadow: 0 2px 0 var(--rk-ink), 0 0 2px var(--rk-ink)
  &:active:not(:disabled)
    transform: translateY(1px) scale(0.95)
  // the picked segment: the amber gem, set into the slab
  &.is-on
    color: #fffaf0
    border-width: calc(var(--b) * 0.12) calc(var(--b) * 0.2)
    border-image: var(--rk-btn-primary) 26% 19% fill / calc(var(--b) * 0.12) calc(var(--b) * 0.2) stretch
    background: var(--rk-btn-primary-clear, linear-gradient(180deg, #ffcd00, #f7a000))
    > span
      text-shadow: 0 2px 0 #7a3a00, 0 0 2px #5a2a00
  &.is-locked
    opacity: 0.45
    cursor: default
  // a free gift waits: three bounces (transform only — no paint)
  &.is-gift
    animation: bv-speed-gift 0.9s ease-in-out 0.4s 3
@keyframes bv-speed-gift
  0%, 100%
    transform: none
  40%
    transform: translateY(calc(var(--b) * -0.08)) scale(1.12)
.bv-speed__bolt
  flex: none
  width: calc(var(--b) * 0.36)
  height: calc(var(--b) * 0.36)
  object-fit: contain
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.6))
.bv-speed__movie
  flex: none
  width: calc(var(--b) * 0.32)
  height: calc(var(--b) * 0.32)
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.7))
// what is left of a bought 2× (m:ss), over the switch (it sits on the
// arena's bottom edge: below it the clock was clipped by the frame)
.bv-speed__clock
  position: absolute
  left: 50%
  bottom: 100%
  translate: -50% 0
  margin-bottom: calc(var(--b) * 0.12)
  color: var(--rk-gold-hi)
  font-weight: 900
  font-size: calc(var(--b) * 0.24)
  font-variant-numeric: tabular-nums
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9)
  pointer-events: none
@keyframes bv-speed-invite
  0%, 100%
    opacity: 0
  50%
    opacity: 1
.bv-speed.is-fast::before
  animation: none
@media (prefers-reduced-motion: reduce)
  .bv-speed::before
    animation: none

.bv-meteor
  position: absolute
  right: 2.5%
  bottom: 3%
  z-index: 1240
  width: clamp(52px, 16cqmin, 76px)
  height: clamp(52px, 16cqmin, 76px)
  padding: 0
  border: none
  background: none
  cursor: pointer
  pointer-events: auto
  -webkit-tap-highlight-color: transparent
  transition: transform 0.1s ease, filter 0.2s ease
  &:disabled
    cursor: default
  &:active:not(:disabled)
    transform: scale(0.9)
.bv-meteor-ring
  position: absolute
  inset: 0
  width: 100%
  height: 100%
.bv-meteor-icon
  position: absolute
  inset: 17%
  width: 66%
  height: 66%
  object-fit: contain
  filter: grayscale(0.7) brightness(0.7)
  transition: filter 0.25s ease
.bv-meteor-fallback
  border-radius: 50%
  background: radial-gradient(circle at 40% 35%, #fff07a, #ff8a1f 55%, #d43a00)
.bv-meteor.is-ready
  animation: bv-meteor-ready 0.9s ease-in-out infinite
  .bv-meteor-icon
    filter: none
@keyframes bv-meteor-ready
  0%, 100%
    transform: scale(1)
    filter: drop-shadow(0 0 4px rgba(255, 140, 30, 0.7))
  50%
    transform: scale(1.08)
    filter: drop-shadow(0 0 14px rgba(255, 160, 40, 1))
.bv-meteor.is-locked
  opacity: 0.7
// The prologue's one-time meteor: a big, springy bounce that cannot be missed —
// a hop with squash and stretch, the "tap me" of the scene (no extra box or frame).
.bv-meteor.is-coach
  animation: bv-meteor-coach 0.75s cubic-bezier(0.3, 0, 0.4, 1) infinite
  transform-origin: 50% 100%
@keyframes bv-meteor-coach
  0%, 100%
    transform: translateY(0) scale(1.12, 0.9)
  18%
    transform: translateY(-4%) scale(0.94, 1.1)
  42%
    transform: translateY(-30%) scale(1.06, 1.06) rotate(-6deg)
  60%
    transform: translateY(-34%) scale(1.08, 1.04) rotate(5deg)
  82%
    transform: translateY(0) scale(1.16, 0.86)
// The hand stands over the button, its fingertip on the button's centre.
.bv-coach
  position: absolute
  right: 2.5%
  bottom: 3%
  z-index: 1241
  width: clamp(52px, 16cqmin, 76px)
  height: clamp(52px, 16cqmin, 76px)
  pointer-events: none
.bv-coach-hand
  position: absolute
  left: 50%
  bottom: 50%
  width: 120%
  height: auto
  aspect-ratio: 120 / 190
  transform: translateX(-50%)
.bv-coach-enter-active
  transition: opacity 0.3s ease, transform 0.35s cubic-bezier(0.2, 1.3, 0.4, 1)
.bv-coach-leave-active
  transition: opacity 0.2s ease
.bv-coach-enter-from
  opacity: 0
  transform: translateY(-30%)
.bv-coach-leave-to
  opacity: 0
.bv-meteor-embers
  position: absolute
  inset: 0
  pointer-events: none
  i
    position: absolute
    bottom: 30%
    width: 5px
    height: 5px
    border-radius: 50%
    background: #ffcf5a
    box-shadow: 0 0 6px #ff8a1f
    animation: bv-ember 1.1s ease-out infinite
    &:nth-child(1)
      left: 22%
    &:nth-child(2)
      left: 48%
      animation-delay: -0.4s
    &:nth-child(3)
      left: 72%
      animation-delay: -0.75s
@keyframes bv-ember
  0%
    transform: translateY(0) scale(1)
    opacity: 0
  20%
    opacity: 1
  100%
    transform: translateY(-160%) scale(0.3)
    opacity: 0

@media (prefers-reduced-motion: reduce)
  .bv-meteor.is-ready, .bv-meteor-embers i, .bv-sd .bv-vignette-sd, .bv-warcry-p .bv-vignette-warcry
    animation: none
  .bv-meteor.is-coach.is-ready
    animation: bv-meteor-coach 1.5s ease-in-out infinite
</style>

<style lang="sass">
// ─── Dynamic arena FX (created with document.createElement → unscoped) ─────
.lgx
  position: absolute
  pointer-events: none
  transform: translate(-50%, -50%)
  z-index: 1
// ── The painted effects (PAINTED_FX): the class's own size and animation
// stay; its drawing (border, glow, gradient, clip) gives way to the painting.
.lgx.lgx-painted
  border: none
  border-radius: 0
  box-shadow: none
  clip-path: none
  filter: none
  mix-blend-mode: normal
  background: var(--art) center / 100% 100% no-repeat
  &::before, &::after
    display: none
.lgx.lgx-tinted
  -webkit-mask: var(--art) center / 100% 100% no-repeat
  mask: var(--art) center / 100% 100% no-repeat
.lgx.lgx-tinted--radial
  background: radial-gradient(circle, #ffffff 0%, var(--c, #ffffff) 34%, var(--c, #ffffff) 100%)
.lgx.lgx-tinted--linear
  background: linear-gradient(90deg, #fff6c0 0%, var(--c, #ffffff) 32%, var(--c, #ffffff) 100%)
// the breath cone is anchored at its mouth (transform-origin 0 50 %), not centred
.lgx-breath.lgx-painted
  mix-blend-mode: screen
// chain lightning, painted: one bolt per hop, centred on the hop and turned along it
.lgx-bolt
  background: var(--art) center / 100% 100% no-repeat
  transform: translate(-50%, -50%) rotate(var(--ang)) scaleY(var(--flip, 1))
  animation: lgx-bolt 0.32s ease-out forwards
@keyframes lgx-bolt
  0%, 45%
    opacity: 1
  100%
    opacity: 0
.lgx-shatter
  position: absolute
  pointer-events: none
  z-index: 1180

// Projectile impact splitter — a 3×3 sheet stepped once.
.lgx-impact
  width: calc(var(--u) * 0.95 * var(--sz, 1))
  height: calc(var(--u) * 0.95 * var(--sz, 1))
  background-size: 300% 300%
  background-repeat: no-repeat
  animation: lgx-sheet 0.48s step-end forwards
@keyframes lgx-sheet
  0%
    background-position: 0% 0%
  11.111%
    background-position: 50% 0%
  22.222%
    background-position: 100% 0%
  33.333%
    background-position: 0% 50%
  44.444%
    background-position: 50% 50%
  55.555%
    background-position: 100% 50%
  66.666%
    background-position: 0% 100%
  77.777%
    background-position: 50% 100%
  88.888%
    background-position: 100% 100%
  100%
    background-position: 100% 100%
    opacity: 0
// A painted 3×3 effect sheet, stepped once (`playSheet`).
.lgx-sheetfx
  background-size: 300% 300%
  background-repeat: no-repeat
  animation: lgx-sheet 0.6s step-end forwards
// A ground-lying sheet (the Legion Call portal): its centre is ~66% down its
// panel, so the box is lifted to put that line on the feet.
.lgx-sheetfx.lgx-on-ground
  transform: translate(-50%, -66%)
// A painted sprite standing in for a CSS shape: the painting fills the box the
// CSS drew into; every gradient, mask, border and clip of the CSS goes.
.lgx.lgx-art
  background-color: transparent
  background-position: center
  background-size: contain
  background-repeat: no-repeat
  border: 0
  border-radius: 0
  box-shadow: none
  clip-path: none
  mask-image: none
  -webkit-mask-image: none
// Ground decals fill the ellipse the game computed (a 2:1 painting on a
// ~3:1 footprint).
.lgx.lgx-decal
  background-size: 100% 100%
.lgx-goo
  z-index: 0
  animation: lgx-scorch 1.4s ease-in forwards

// Painting-less impact: a soft coloured pop.
.lgx-pop
  width: calc(var(--u) * 0.7 * var(--sz, 1))
  height: calc(var(--u) * 0.7 * var(--sz, 1))
  border-radius: 50%
  background: radial-gradient(circle, #fff 0%, var(--c) 35%, transparent 70%)
  animation: lgx-pop 0.32s ease-out forwards
@keyframes lgx-pop
  from
    transform: translate(-50%, -50%) scale(0.3)
    opacity: 1
  to
    transform: translate(-50%, -50%) scale(1.3)
    opacity: 0

// Melee slash — a bright crescent swept across the target.
.lgx-slash
  width: calc(var(--u) * 0.9)
  height: calc(var(--u) * 0.9)
  border-radius: 50%
  border-right: calc(var(--u) * 0.07) solid #fff
  box-shadow: 6px 0 10px -4px var(--c)
  transform: translate(-50%, -50%) scaleX(var(--dir, 1)) rotate(-30deg)
  animation: lgx-slash 0.26s ease-out forwards
@keyframes lgx-slash
  0%
    transform: translate(-50%, -50%) scaleX(var(--dir, 1)) rotate(-60deg) scale(0.6)
    opacity: 0
  30%
    opacity: 1
  100%
    transform: translate(-50%, -50%) scaleX(var(--dir, 1)) rotate(40deg) scale(1.05)
    opacity: 0

// Chain lightning (SVG polylines in a 0..100 viewBox).
.lgx-chain-glow
  fill: none
  stroke: #5cf0ff
  stroke-width: 6
  stroke-opacity: 0.45
  stroke-linejoin: round
  stroke-linecap: round
  vector-effect: non-scaling-stroke
  filter: blur(1.5px)
  animation: lgx-fade 0.32s ease-out forwards
.lgx-chain-core
  fill: none
  stroke: #ffffff
  stroke-width: 2
  stroke-linejoin: round
  stroke-linecap: round
  vector-effect: non-scaling-stroke
  animation: lgx-fade 0.32s ease-out forwards
@keyframes lgx-fade
  0%, 40%
    opacity: 1
  100%
    opacity: 0

// Nova — a ground ring racing out + a dome flash.
.lgx-nova
  border-radius: 50%
  border: 3px solid var(--c)
  box-shadow: 0 0 14px 3px var(--c), inset 0 0 18px color-mix(in srgb, var(--c) 60%, transparent)
  animation: lgx-ring 0.7s cubic-bezier(0.2, 0.8, 0.3, 1) forwards
.lgx-nova-dome
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 255, 255, 0.9) 0%, color-mix(in srgb, var(--c) 70%, transparent) 35%, transparent 70%)
  animation: lgx-dome 0.52s ease-out forwards
@keyframes lgx-ring
  0%
    transform: translate(-50%, -50%) scale(0.1)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(1)
    opacity: 0
@keyframes lgx-dome
  0%
    transform: translate(-50%, -50%) scale(0.2)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(1.1)
    opacity: 0

// Generic ground flash ring (slams, taunts, meteor, boss landing).
.lgx-flash-ring
  border-radius: 50%
  border: 3px solid var(--c)
  box-shadow: 0 0 16px 4px var(--c)
  animation: lgx-ring 0.55s ease-out forwards
.lgx-ko-flash
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 255, 255, 0.95) 0%, rgba(255, 230, 140, 0.6) 30%, rgba(255, 200, 80, 0) 70%)
  animation: lgx-ko 0.5s ease-out forwards
@keyframes lgx-ko
  0%
    transform: translate(-50%, -50%) scale(0.3)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(1.5)
    opacity: 0
.lgx-traitring
  border-radius: 50%
  border: 2px solid var(--c)
  box-shadow: 0 0 12px 3px var(--c), inset 0 0 10px var(--c)
  animation: lgx-trait 0.8s ease-out forwards
@keyframes lgx-trait
  0%
    transform: translate(-50%, -50%) scale(0.4)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(1.9)
    opacity: 0

// Black hole — dark core, accretion disc, swirl and a violet glow.
.lgx-bh
  animation: lgx-bh-in 0.3s cubic-bezier(0.2, 1.4, 0.4, 1) both
  z-index: 2
  &.lgx-out
    animation: lgx-bh-out 0.3s ease-in forwards
  i
    position: absolute
    inset: 0
    border-radius: 50%
  .bh-glow
    inset: -35%
    background: radial-gradient(circle, rgba(150, 80, 255, 0.55) 0%, rgba(90, 30, 200, 0.25) 40%, transparent 70%)
  .bh-disc
    background: conic-gradient(from 0deg, #d9b8ff, #7a3cff, #1a0636, #c08bff, #5a1fd0, #1a0636, #d9b8ff)
    mask-image: radial-gradient(circle, transparent 34%, #000 38%, #000 58%, transparent 66%)
    -webkit-mask-image: radial-gradient(circle, transparent 34%, #000 38%, #000 58%, transparent 66%)
    transform: scaleY(0.42)
    animation: lgx-spin 0.9s linear infinite
  .bh-swirl
    background: conic-gradient(from 90deg, transparent 0deg, rgba(210, 170, 255, 0.7) 40deg, transparent 110deg, transparent 180deg, rgba(160, 100, 255, 0.6) 220deg, transparent 290deg)
    mask-image: radial-gradient(circle, transparent 20%, #000 30%, #000 50%, transparent 62%)
    -webkit-mask-image: radial-gradient(circle, transparent 20%, #000 30%, #000 50%, transparent 62%)
    animation: lgx-spin 0.6s linear infinite reverse
  .bh-core
    inset: 30%
    background: radial-gradient(circle, #000 0%, #05010c 60%, rgba(40, 10, 80, 0.8) 80%, transparent 100%)
    box-shadow: 0 0 12px 4px rgba(120, 60, 255, 0.8)
// The painted hole: the tilt is a static squash on the wrapper; the spin is
// the image's own `rotate` (composited) — so the vortex turns in its plane
// and THEN reads as a tilted disk. Nothing animates a filter.
.lgx-bh--art .bh-tilt
  transform: scaleY(0.5)
.lgx-bh--art .bh-spin
  border-radius: 0
  background-size: contain
  background-position: center
  background-repeat: no-repeat
  animation: lgx-spin 1.8s linear infinite
@keyframes lgx-bh-in
  0%
    transform: translate(-50%, -50%) scale(0) rotate(-90deg)
    opacity: 0
  100%
    transform: translate(-50%, -50%) scale(1) rotate(0deg)
    opacity: 1
@keyframes lgx-bh-out
  0%
    transform: translate(-50%, -50%) scale(1)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(0) rotate(160deg)
    opacity: 0
// kit 16: the painted void ring keeps a dark core under it (its painted black centre is
// cut to transparent), so the hole still reads as a hole in the ground
.lgx.lgx-bh-ground.lgx-painted
  background: var(--art) center / 100% 100% no-repeat, radial-gradient(ellipse at center, rgba(12, 0, 26, 0.85) 0%, rgba(12, 0, 26, 0.55) 26%, transparent 44%)
.lgx-bh-ground
  border-radius: 50%
  background: radial-gradient(ellipse at center, rgba(20, 0, 40, 0.75) 0%, rgba(90, 40, 180, 0.3) 45%, transparent 70%)
  animation: lgx-bhg 0.3s ease-out both
  &.lgx-out
    animation: lgx-bhg-out 0.3s ease-in forwards
@keyframes lgx-bhg
  from
    opacity: 0
  to
    opacity: 1
@keyframes lgx-bhg-out
  from
    opacity: 1
  to
    opacity: 0
@keyframes lgx-spin
  to
    rotate: 360deg

// Meteor — telegraph ring, the fall, a scorch mark.
.lgx-meteor-target
  border-radius: 50%
  border: 2px dashed rgba(255, 140, 40, 0.95)
  background: radial-gradient(ellipse at center, rgba(255, 120, 30, 0.35) 0%, transparent 70%)
  animation: lgx-target 0.36s ease-in forwards
@keyframes lgx-target
  0%
    transform: translate(-50%, -50%) scale(1.5)
    opacity: 0
  60%
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(0.85)
    opacity: 0.8
.lgx-meteor
  background-size: contain
  background-position: center
  background-repeat: no-repeat
  filter: drop-shadow(0 0 10px rgba(255, 140, 30, 0.95))
  animation: lgx-meteor 0.28s cubic-bezier(0.5, 0, 0.9, 0.6) forwards
  z-index: 5
.lgx-meteor-fallback
  border-radius: 50%
  background: radial-gradient(circle at 40% 35%, #fff07a, #ff8a1f 55%, #d43a00)
@keyframes lgx-meteor
  0%
    transform: translate(calc(-50% + var(--from, 1) * 360%), -520%) scale(0.7) rotate(0deg)
    opacity: 0.4
  100%
    transform: translate(-50%, -50%) scale(1.2) rotate(calc(var(--from, 1) * -40deg))
    opacity: 1
.lgx-scorch
  border-radius: 50%
  background: radial-gradient(ellipse at center, rgba(20, 8, 2, 0.8) 0%, rgba(60, 20, 5, 0.5) 40%, rgba(255, 110, 30, 0.2) 55%, transparent 72%)
  animation: lgx-scorch 2.6s ease-in forwards
@keyframes lgx-scorch
  0%
    opacity: 1
  70%
    opacity: 0.8
  100%
    opacity: 0

// Dragon breath — a flickering cone from the mouth to the target.
.lgx-breath
  height: calc(var(--u) * 0.9)
  transform-origin: 0 50%
  transform: translate(0, -50%) rotate(var(--ang))
  background: radial-gradient(ellipse 100% 60% at 0% 50%, #fff6c0 0%, var(--c) 30%, color-mix(in srgb, var(--c) 40%, transparent) 60%, transparent 75%)
  clip-path: polygon(0% 44%, 100% 0%, 100% 100%, 0% 56%)
  filter: blur(1px)
  mix-blend-mode: screen
  animation: lgx-breath 0.62s ease-out forwards
@keyframes lgx-breath
  0%
    transform: translate(0, -50%) rotate(var(--ang)) scaleX(0.1)
    opacity: 0.2
  25%
    transform: translate(0, -50%) rotate(var(--ang)) scaleX(1)
    opacity: 1
  60%
    opacity: 0.9
  100%
    transform: translate(0, -50%) rotate(var(--ang)) scaleX(1.05) scaleY(1.3)
    opacity: 0

// Boss tells — driven per frame by the sim's `tell` (0 → 1) through --k.
.lgx-tell
  --k: 0
  border-radius: 50%
  border: 2px solid rgba(255, 60, 40, 0.95)
  background: radial-gradient(ellipse at center, rgba(255, 50, 30, 0.45) 0%, rgba(255, 50, 30, 0.12) 55%, transparent 72%)
  box-shadow: 0 0 12px rgba(255, 50, 30, 0.6)
  transform: translate(-50%, -50%) scale(calc(0.3 + 0.7 * var(--k)))
  opacity: calc(0.35 + 0.65 * var(--k))
  z-index: 0
  &::after
    content: ''
    position: absolute
    inset: 0
    border-radius: 50%
    border: 2px solid rgba(255, 200, 160, 0.9)
    animation: lgx-tell-pulse 0.3s ease-out infinite
@keyframes lgx-tell-pulse
  from
    transform: scale(0.3)
    opacity: 1
  to
    transform: scale(1)
    opacity: 0
.lgx-tell-orb
  --k: 0
  border-radius: 50%
  background: radial-gradient(circle, #fffbe0 0%, var(--c) 35%, color-mix(in srgb, var(--c) 30%, transparent) 60%, transparent 72%)
  transform: translate(-50%, -50%) scale(calc(0.2 + 1.1 * var(--k)))
  opacity: calc(0.4 + 0.6 * var(--k))
  mix-blend-mode: screen
  animation: lgx-orb 0.12s linear infinite alternate
  z-index: 4
@keyframes lgx-orb
  from
    filter: blur(0.5px) brightness(1)
  to
    filter: blur(1px) brightness(1.35)
.lgx-tell-goo
  --k: 0
  border-radius: 45% 45% 40% 40%
  background: radial-gradient(ellipse at center, rgba(140, 240, 120, 0.55) 0%, rgba(80, 200, 90, 0.25) 45%, transparent 70%)
  transform: translate(-50%, -50%) scale(calc(0.6 + 0.6 * var(--k)))
  opacity: var(--k)
  z-index: 0
.lgx-mound
  border-radius: 50% 50% 40% 40%
  background: radial-gradient(ellipse at 50% 70%, #6a5038 0%, #4a3624 45%, rgba(60, 40, 25, 0.6) 65%, transparent 74%)
  animation: lgx-mound 0.35s ease-in-out infinite alternate
  z-index: 0
@keyframes lgx-mound
  from
    transform: translate(-50%, -50%) scale(0.95, 0.9)
  to
    transform: translate(-50%, -50%) scale(1.05, 1.08)
.lgx-crack
  border-radius: 50%
  background: repeating-conic-gradient(from 12deg, rgba(20, 12, 6, 0.85) 0deg 3deg, transparent 3deg 29deg), radial-gradient(ellipse at center, rgba(30, 18, 8, 0.7) 0%, transparent 70%)
  mask-image: radial-gradient(ellipse at center, #000 20%, transparent 70%)
  -webkit-mask-image: radial-gradient(ellipse at center, #000 20%, transparent 70%)
  animation: lgx-crack 1.4s ease-in forwards
  z-index: 0
@keyframes lgx-crack
  0%
    transform: translate(-50%, -50%) scale(0.4)
    opacity: 1
  15%
    transform: translate(-50%, -50%) scale(1)
  70%
    opacity: 0.9
  100%
    transform: translate(-50%, -50%) scale(1)
    opacity: 0
.lgx-quake
  border-width: 5px
.lgx-healring
  border-width: 2px
  background: radial-gradient(ellipse at center, rgba(120, 255, 170, 0.18) 0%, transparent 70%)
.lgx-healwave
  border-radius: 50%
  border: 2px solid #6fe0a0
  box-shadow: 0 0 14px 3px rgba(110, 230, 160, 0.8), inset 0 0 10px rgba(110, 230, 160, 0.6)
  animation: lgx-trait 0.7s ease-out forwards

// Heal "+" floating up with a wobble (MIW).
.lgx-heal
  width: calc(var(--u) * 0.36)
  height: calc(var(--u) * 0.36)
  filter: drop-shadow(0 0 5px rgba(90, 255, 140, 0.8))
  animation: lgx-heal 1.1s ease-out forwards
  svg, img
    width: 100%
    height: 100%
  img
    display: block
    object-fit: contain
@keyframes lgx-heal
  0%
    opacity: 0
    transform: translate(-50%, -50%) scale(0.5)
  15%
    opacity: 1
    transform: translate(-42%, -74%) scale(1.15)
  45%
    transform: translate(-64%, -128%) scale(1.05)
  72%
    transform: translate(-42%, -190%) scale(1)
  100%
    opacity: 0
    transform: translate(-56%, -262%) scale(0.9)

// Stun pop, mark cast, revive burst, execute, legion portal, warcry rings (MIW).
.lgx-stunpop
  width: calc(var(--u) * 0.5)
  height: calc(var(--u) * 0.5)
  background: radial-gradient(circle, #fff9c0 0%, #ffe23a 30%, transparent 65%)
  clip-path: polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)
  animation: lgx-pop 0.42s ease-out forwards
.lgx-markcast
  border-radius: 50%
  border: 3px dashed #ff2d4a
  box-shadow: 0 0 14px rgba(255, 45, 74, 0.8)
  animation: lgx-mark 0.52s cubic-bezier(0.5, 0, 0.2, 1) forwards
.lgx-markcast--art
  border: none
  box-shadow: none
  background: center / 100% 100% no-repeat
@keyframes lgx-mark
  0%
    transform: translate(-50%, -50%) scale(2.6) rotate(-120deg)
    opacity: 0
  25%
    opacity: 1
  80%
    transform: translate(-50%, -50%) scale(0.95) rotate(0deg)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(1) rotate(0deg)
    opacity: 0
.lgx-revive
  border-radius: 50%
  border: 3px solid #ffe27a
  background: radial-gradient(circle, rgba(255, 240, 180, 0.8) 0%, rgba(255, 210, 90, 0.3) 40%, transparent 70%)
  box-shadow: 0 0 20px 6px rgba(255, 220, 110, 0.8)
  animation: lgx-dome 0.7s ease-out forwards
.lgx-execute
  border-radius: 50%
  background: radial-gradient(circle, rgba(255, 255, 255, 0.95) 0%, rgba(255, 80, 100, 0.7) 22%, rgba(255, 45, 74, 0) 60%)
  animation: lgx-execute 0.64s ease-out forwards
  &::before, &::after
    content: ''
    position: absolute
    left: -12%
    right: -12%
    top: 46%
    height: 8%
    border-radius: 50%
    background: linear-gradient(90deg, rgba(255, 45, 74, 0), #ffffff 45%, #ff2d4a 58%, rgba(255, 45, 74, 0))
    box-shadow: 0 0 10px rgba(255, 45, 74, 0.9)
  &::before
    rotate: -34deg
    animation: lgx-execute-slash 0.42s cubic-bezier(0.2, 0.9, 0.3, 1) forwards
  &::after
    rotate: 34deg
    animation: lgx-execute-slash 0.42s 0.09s cubic-bezier(0.2, 0.9, 0.3, 1) both
@keyframes lgx-execute
  0%
    transform: translate(-50%, -50%) scale(0.3)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(1.25)
    opacity: 0
@keyframes lgx-execute-slash
  0%
    scale: 0 1
    opacity: 1
  60%
    scale: 1 1
    opacity: 1
  100%
    scale: 1.1 0.3
    opacity: 0
.lgx-legion
  border-radius: 50%
  background: radial-gradient(ellipse at center, #021a2a 0%, #0b5f86 45%, rgba(63, 216, 255, 0.95) 68%, rgba(184, 246, 255, 0) 74%)
  box-shadow: 0 0 16px 4px rgba(92, 225, 255, 0.7)
  animation: lgx-legion 1.1s ease-in-out forwards
@keyframes lgx-legion
  0%
    transform: translate(-50%, -50%) scale(0)
    opacity: 0
  18%
    transform: translate(-50%, -50%) scale(1.15)
    opacity: 1
  70%
    transform: translate(-50%, -50%) scale(1)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(0.2, 0.1)
    opacity: 0
.lgx-warcry
  width: calc(var(--u) * 1.4)
  height: calc(var(--u) * 1.4)
  border-radius: 50%
  border: 4px solid #ff5a2a
  box-shadow: 0 0 18px 4px rgba(255, 90, 42, 0.75), inset 0 0 14px rgba(255, 190, 70, 0.8)
  animation: lgx-warcry 0.95s cubic-bezier(0.2, 0.7, 0.3, 1) forwards
@keyframes lgx-warcry
  0%
    transform: translate(-50%, -50%) scale(0.2)
    opacity: 1
  100%
    transform: translate(-50%, -50%) scale(4.4)
    opacity: 0

@media (prefers-reduced-motion: reduce)
  .lgx-bh .bh-disc, .lgx-bh .bh-swirl, .lgx-bh--art .bh-spin
    animation: none
</style>
