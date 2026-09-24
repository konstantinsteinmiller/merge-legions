# Merge Legions — Implementation Plan (resume point)

> Read `GDD.md` first. This file is the contract between parallel workstreams: who owns which
> file, and the exact APIs they call on each other. If a session dies, resume from §8.

## 1. Architecture at a glance

```
src/game/legion/            PURE (no Vue/DOM/import.meta.env) — runs in Vitest, Node and the Worker
  families.ts   [contract]  8 families → 50 portrait tiers
  types.ts      [contract]  every shared type
  constants.ts  [contract]  economy + sizes
  layout.ts     [contract]  arena slot positions
  events.ts     [contract]  gameplay event bus (emit / on)
  rng.ts        [contract]  seeded PRNG (mulberry32) + hashSeed — the ONLY randomness in game logic
  leagues.ts    [contract]  LEAGUES, leagueFor(trophies), arenaArtKey(leagueIndex, boss), trophyBracket
  shop.ts       [core]      offer rolls, reroll, freeze
  run.ts        [core]      pure run state machine (buy / move / merge / sell / fight / result)
  profile.ts    [core]      trophies, leagues, unlocks
  bots.ts       [core]      bot armies, scripted FTUE rounds, boss rounds
  opponents.ts  [core]      resolveOpponent() + ghost-provider hook
  stats.ts      [battle]    unit combat stats, unitPower(), lineTraits()
  traits.ts     [battle]    trait definitions + numbers
  relics.ts     [battle]    relic definitions + numbers + art keys
  enemies.ts    [battle]    walker / boss stats
  battle.ts     [battle]    deterministic 2-sided sim: createBattle / simulateBattle
  tuning.ts     [battle]    tunePower(): search an opponent's power for a target outcome band
src/use/
  useLegionRun.ts        [core]    Vue singleton over run.ts + persistence + hydration
  useLegionDragState.ts  [contract] shared drag refs
  useFeatureReveal.ts    [contract→lessons] reveal state (rules added by lessons)
  useLessons.ts          [lessons]
  useLegionDrag.ts       [scene-ui] pointer pipeline (drag + tap-to-select)
  useGhosts.ts           [ghost]   ghost client
  useGarrison.ts         [meta]    garrison record + report
  useLegionMeta.ts       [meta]    run-end rewards, leagues, war-chest unlocks
src/views/LegionScene.vue                [scene-ui]
src/components/legion/*.vue              [scene-ui]  HUD, ShopBar, OfferCard, BenchGrid, FightButton, RecapCard, TraitChips, RelicStrip, UnitToken
src/components/legion/LegionArena.vue    [arena]     line view (shop) + battle renderer
src/components/legion/arena/*            [arena]
src/components/legion/LessonLayer.vue    [lessons]
src/components/legion/meta/*.vue         [meta]      RunEndModal, GarrisonReportModal, SecondChanceOffer, AdRerollButton, LeagueBadge, MetaButtons, LegionCodexModal
worker/                                   [ghost]     + ghost routes & D1 table
```

The predecessor game's modules (`useBattle`, `usePrismGame`, `GameScene.vue`, `BattleArena.vue`,
`TutorialOverlay`, …) stay in the tree, dormant — nothing routes to them. Reuse their CODE by
copying patterns; do not import `useBattle` / `usePrismGame` from new code (they carry module-
level state for the old wave game).

## 2. Shared contract (already written — change only with a note in §8)

`families.ts`, `types.ts`, `constants.ts`, `layout.ts`, `events.ts`, `rng.ts`, `leagues.ts`,
`useLegionDragState.ts`,
`useFeatureReveal.ts`, keys `LEGION_*` in `src/keys.ts`, art keys `legion-*` in
`src/game/artCatalogue.ts`, i18n namespaces in `src/i18n/locales/en.ts`.

## 3. Cross-workstream APIs

### 3.1 battle → everyone (`src/game/legion/battle.ts`, `stats.ts`, `traits.ts`, `relics.ts`, `tuning.ts`)

```ts
export interface BattleInit { seed: number; round: number; player: BattleSideSpec; enemy: BattleSideSpec }
export interface Battle {
  readonly init: BattleInit
  readonly t: number                         // sim seconds
  readonly stepIndex: number
  readonly entities: readonly BattleEntity[] // SAME object identities all battle (mutated in place); dead stay with alive=false
  readonly projectiles: readonly BattleProjectile[]
  readonly over: boolean
  readonly result: BattleResult | null
  readonly inputs: readonly BattleInput[]
  readonly meteor: { owned: boolean; ready: boolean; cast: boolean; autoAt: number }  // PLAYER side
  step(dtSeconds: number): void              // accumulator → whole 1/30 s steps, max 6 per call
  drainEvents(): BattleEvent[]
  castMeteor(): boolean                      // player tap; recorded into inputs
}
export function createBattle(init: BattleInit, replay?: readonly BattleInput[]): Battle
export function simulateBattle(init: BattleInit, inputs?: readonly BattleInput[]): BattleResult

// stats.ts
export interface CombatStats { hp: number; atk: number; attackInterval: number; range: number; speed: number; ranged: boolean; critChance: number }
export function unitStats(u: UnitRef): CombatStats
export function unitPower(u: UnitRef): number            // monotone in rank; used by bots + garrison
export function lineTraits(units: readonly (UnitRef | null)[]): { family: FamilyId; count: number; level: 0 | 2 | 4 }[]
// traits.ts
export const TRAIT_DEFS: Record<FamilyId, { l2: {...}; l4: {...} }>   // i18n: legionData.traits.<family>.l2 / .l4
// relics.ts
export const RELIC_DEFS: Record<RelicId, { id: RelicId; artKey: ArtKey; activatable: boolean; shopOnly: boolean }>
export const ALL_RELICS: readonly RelicId[]
// tuning.ts
export function tunePower(o: { init: BattleInit; want: 'win' | 'loss'; hpBand: [number, number] }): number
//   returns the ENEMY power multiplier that makes simulateBattle land the player's outcome = want
//   with the winner's hpFrac inside hpBand (best effort, bounded search, deterministic)
```

### 3.2 core → scene / meta / lessons / ghost (`src/use/useLegionRun.ts`)

```ts
export default function useLegionRun(): {
  run: Readonly<Ref<RunState>>
  profile: Readonly<Ref<LegionProfile>>
  // derived (computed)
  phase; round; wins; lives; gold; bench; line; relics; offers; isFirstRun
  lineTraits      // ComputedRef<{ family; count; level }[]>
  canFight        // line has ≥ 1 unit and phase === 'shop'
  benchFull       // bench AND line have no empty slot
  mergeTargets    // ComputedRef<Set<string>> drop keys holding a twin of some owned unit (for glow)
  // shop actions — return false when blocked (UI shakes), never throw
  buy(offerIndex: number, to?: UnitLoc): boolean            // default: first empty bench slot, else line
  buyRelic(offerIndex: number): boolean
  soulPact(offerIndex: number, target: UnitLoc): boolean
  moveUnit(from: UnitLoc, to: UnitLoc): 'moved' | 'swapped' | 'merged' | 'invalid'
  sell(from: UnitLoc): boolean
  reroll(opts?: { ad?: boolean }): boolean
  toggleFreeze(offerIndex: number): boolean
  // battle flow
  fight(): Promise<boolean>                // rolls the opponent (ghost/bot/boss/scripted) → phase 'battle'
  battleInit: ComputedRef<BattleInit | null>   // non-null in 'battle' (and 'recap')
  recordMeteor(input: BattleInput): void
  finishBattle(result: BattleResult): RoundRecord  // → phase 'recap'
  lastRound: ComputedRef<RoundRecord | null>
  lastResult: Ref<BattleResult | null>     // in-memory only
  closeRecap(): void                       // → next 'shop', or 'ended' if crowned / hearts 0
  grantSecondChance(): boolean             // rewarded: +1 heart, keeps the run alive (only in 'recap' at 0 hearts)
  startNextRun(): void                     // from 'ended'
}
// opponents.ts
export type GhostQuery = { round: number; trophies: number; wins: number; lives: number; runIndex: number }
export type GhostProvider = (q: GhostQuery) => Promise<OpponentInfo | null>
export function setGhostProvider(p: GhostProvider | null): void   // called by useGhosts.installGhostService()
```

Every action emits the matching `LegionEvent` on the bus (`events.ts`). Discovery: a merge that
creates a portrait tier never seen before emits `merge{discovered:true}` + `discover{tier}`.

### 3.2b ghost → meta / scene (`src/use/useGhosts.ts`)

```ts
export function installGhostService(): void                       // idempotent; no-op on zero-request builds
export function fetchGarrisonTally(): Promise<{ defended: number; won: number } | null>
```

### 3.2c LegionArena is SELF-DRIVING

`<LegionArena/>` takes no required props. It reads `useLegionRun()`: in `shop` it draws the line
(drop targets per §3.3); when `phase` turns `battle` it builds `createBattle(battleInit)`, plays
the portal intro, steps the sim (speed 1×/2×, paused by `isGamePaused`), forwards meteor taps via
`recordMeteor`, shows the end banner, then calls `finishBattle(result)` itself; in `recap` it
holds the final frame; back in `shop` survivors walk back to their slots. A reload in `battle`
replays the fight from t = 0. `defineExpose({ rootEl })`.

### 3.3 DOM anchors (scene-ui + arena render them; drag, lessons, reveal FX read them)

| Attribute | On | Values |
| :-- | :-- | :-- |
| `data-drop` | every drop target | `bench-<i>`, `line-<i>`, `sell` (the shop area while dragging an owned unit) |
| `data-drag-src` | every draggable | `bench-<i>`, `line-<i>`, `shop-<i>` |
| `data-lesson` | lesson targets | see `LessonAnchor` in `types.ts` |
| `data-reveal-key` | unit holders | `bench-<i>`, `line-<i>` — TierRevealFx target kind `{ kind: 'el', key }` |
| `data-entity-id` | battle entities | sim entity id |

LegionArena renders the line slots in the SHOP phase at `PLAYER_SLOT_POS`, each carrying
`data-drop="line-i"`, `data-drag-src="line-i"` (when occupied), `data-lesson="line-i"`,
`data-reveal-key="line-i"`, and reads `useLegionDragState` to light valid targets. It never
handles pointer events itself — `useLegionDrag` (scene-ui) owns input.

### 3.4 Reveal + lessons (lessons workstream)

`useFeatureReveal.ts` API (see its header) + global classes `.reveal-pop` / `.reveal-fresh` /
`.lesson-breathe` in `src/assets/css/legion-lessons.sass` (imported once from `index.sass`).
Components gate controls with `v-if="featureVisible('reroll')"`, add
`:class="{ 'reveal-pop reveal-fresh': featureFresh('reroll') }"` and call
`markFeatureSeen('reroll')` on first use. `LessonLayer.vue` is mounted once by the scene.

### 3.5 Meta components (meta workstream; the scene mounts them)

| Component | Where | Contract |
| :-- | :-- | :-- |
| `RunEndModal` | scene root | self-shows on `phase === 'ended'`; owns interstitial-before-screen, rewards, 2×, next run |
| `GarrisonReportModal` | scene root | self-shows once per return when a report is pending |
| `SecondChanceOffer` | inside RecapCard | renders only at 0 hearts & not used; calls `grantSecondChance()` |
| `AdRerollButton` | ShopBar, after reroll | renders only when eligible (§GDD 10) |
| `LeagueBadge` | HUD | `v-if="featureVisible('league')"` inside the component |
| `MetaButtons` | scene corner stack | codex / achievements / battle pass / daily / leaderboard, each self-gated |
| `LegionCodexModal` | opened by MetaButtons | families × forms, silhouettes until discovered |

## 4. i18n

Namespaces in `en.ts`: `legion` (scene-ui), `legionArena` (arena), `legionData` (battle),
`legionMeta` (meta), `legionLessons` (lessons). Add English only during the build; the i18n
workstream propagates every key to all 20 other locales at the end (vue-i18n falls back to `en`
meanwhile). Reuse existing keys (`battle.codex.names.t<n>`, options, etc.) before adding.

## 5. Workstreams (phase 1 runs in parallel)

| Id | Owner files | Deliverable |
| :-- | :-- | :-- |
| core | §1 [core] + `SaveMergePolicy.computeMeta` legion progress + `tests/legion/core/*` | run model, shop, bots, profile, composable, persistence, hydration |
| battle | §1 [battle] + `tests/legion/battle/*` + `scripts/legion/balance.mjs` | deterministic sim, stats, traits, relics, tuning, balance tests |
| scene-ui | LegionScene + components/legion/* (not arena/meta/LessonLayer) + useLegionDrag + TierReveal 'el' target | the mobile-first scene, drag & tap, juice |
| arena | LegionArena + components/legion/arena/* + dev route `/legion-arena-lab` | line view + battle renderer + battle HUD (speed, meteor, banners) |
| lessons | useLessons, useFeatureReveal rules, LessonLayer, legion-lessons.sass, tests | wordless lessons + progressive reveal |
| meta | components/legion/meta/*, useGarrison, useLegionMeta, achievements/battle-pass/leaderboard re-pointing, monetization | retention + ads |
| ghost | useGhosts, worker ghost routes + D1 migration, tests | async PvP backend + client |
| logo | public/images/logo/*, src/assets/art/logo/*, public/favicon.ico, FLogoProgress, index.html splash | new logo |
| art-prompts | art-sheets/PROMPTS-LEGIONS-BACKGROUNDS.md, artSheet.ts drawables for `legion-*` | Gemini background prompts |
| i18n (phase 2) | all 20 non-en locale files | translations |

Rules for every workstream: edit only files you own (+ the shared files your row names); if a
contract must change, change it minimally, keep it backward compatible, and log it in §8.
Type errors / failing tests in files you don't own are not yours — don't "fix" them.

## 6. Verification

- `npx vitest run tests/legion` green; `npx vue-tsc --build` clean for owned files.
- Real-browser pass on the dev server (own Chrome, private `--user-data-dir`, check the served
  `<title>` is Merge Legions) at 390×844, 320×658, 764×385 landscape and 1280×800.

## 7. Follow-ups (not in v1)

Daily Challenge (fixed shop seed + board), Hall of Crowns, cosmetic arena unlocks, league badge
paintings (8), heart/crown icon paintings, water & nature VFX sheets for Tide / Wild.

## 8. Log

- 2026-09-23 — contract written; rename merge-idle-war → merge-legions (state key
  `merge-legions_state`); router → LegionScene; tutorial pause gate removed from App.vue.
- 2026-09-23 — core: shop/run/profile/bots/opponents + useLegionRun (§3.2 API + unlockFamily/unlockRelic, fightPending, canAdReroll, stats, lastRunEnd) + SaveMergePolicy legion score; contract: optional `RunState.adRerolls` (3 ad rerolls/run); boss names use `legionData.bosses.<id>`; tests/legion/core green (run 1: R1/R2 win, R3 forgiven near-miss, boss5 won 100% over 60 seeds).
- 2026-09-23 — ghost: Worker routes POST /ghosts, GET /ghosts/sample, POST /ghosts/result (server re-sims with the bundled `simulateBattle` via wrangler `[alias] "@" = "../src"`; credits the SERVER outcome), GET /garrison; D1 `migrations/0001_ghosts.sql` (ring-buffer pool, 20 slots/(round,bracket), no pruning needed; `ghost_garrison` claim = DELETE…RETURNING); shared helpers → `worker/src/shared.ts`; `wrangler.toml` database_id reset to REPLACE_ME (was MIW's LIVE D1 — see SETUP.md); `useGhosts.ts` (provider w/ 1.5 s abort, post on `fight` / report on `battleEnd` deduped via LEGION_GHOST_POSTED_KEY = {runId, posted, reported}, `fetchGarrisonTally`, extra exports `ghostServiceEnabled`, `sampleGhost`, `isGhostRound`); main.ts lazy install; csp.ts ghost origin; VITE_GHOST_URL in .env, emptied in poki/poki-playtest/yandex/playgama/development; tests/legion/ghost green (143). NOT deployed.
- 2026-09-23 — battle: stats/traits/relics/enemies/battle/tuning + tests/legion/battle (54 green) + `scripts/legion/balance.mjs` (full report). §3.1 API as specified; additive: `SimEntity` (= BattleEntity + `tell` 0..1 boss wind-up, `burrowed` worm) as the `entities` element type, `MeteorState`, consts `DT`/`MAX_STEPS`/`BODY_RISE`/`BLACK_HOLE_SECS`/`METEOR_FALL_SECS`, `RELIC_NUMBERS`, `BATTLE_RELICS`, `isRelicId`, `unitAbility`, `specPower`/`sidePower`, `bossLevelForRound`/`bossForRound`/`bossNameKey`. No contract file touched. Relic numbers deviate from GDD §5 on purpose (balance cap ≤ ~25 % swing ⇒ each ≈ +4 % power: warcry +20 % for 3 s from the line's first strike, revive at 20 %, heal 20 %, mark +10 %); `unitPower` is calibrated to 50 at rank 1 for every family. Bosses ~2× stronger than the first draft — core's BOSS_LEVEL_BONUS still passes its suite, but the boss dial is a cliff (+0.5 level ≈ ×2.4 strength).
- 2026-09-23 — (main) user-painted backgrounds converted from art-sheets/painted/legion-*.png
  (JPEG data, centre-cropped to slot aspect, no upscaling, WebP q0.85) into public/images/legion/;
  splash + static splash + preload → images/legion/splash-bg.webp, fallback colour #121831;
  VITE_LEADERBOARD_URL / VITE_GHOST_URL blanked in .env until the merge-legions Worker is deployed;
  preview-video title check → 'Merge Legions'; vite PROMPTS-*.md save filter accepts hyphens.
- 2026-09-23 — lessons: `useLessons` + `src/use/lessons/*` (engine, 17 GDD §9 lessons, world adapter, geometry, anchors, reveal rules) + `LessonLayer` (arc/echo/spark/halo/ripple/glint/sparks/coin-zone/thread/heart/crown/boss + reveal-pop star burst; installs lessons AND `installFeatureRevealRules` itself) + `legion-lessons.sass` (`.reveal-pop` / `.reveal-fresh` / `.lesson-breathe` / `[data-lesson-beckon]`, all combos) + `/legion-lessons-lab` + tests/legion/lessons (96 green); verified on the real scene (fresh profile: buy 0.9 s → merge → deploy → fight → crownPath → trait → speed). Contract: `useFeatureReveal` blob gains optional `firstDay` (+ `firstPlayDay`/`noteFirstPlayDay`, write-back of the union on hydration; API unchanged); `legion_lessons` stored as `LessonId[]` per keys.ts. Lessons wait for reveals (`pendingNow`), hide on drag/modal/ad/pause/discovery, idle measured from page start.
- 2026-09-23 — scene-ui: LegionScene (portrait: HUD · arena 32–46 % → 60 % in battle, shop folds · bench · shop · [⟳][FIGHT][ad ⟳]; landscape/desktop ≥ 1.15:1: arena | console; sizes from the measured stage; safe areas + androidNavBarPx) + components/legion/{LegionHud, BenchGrid, ShopBar, OfferCard, FightButton, RerollButton, RecapCard, TraitChips, RelicStrip, RelicIcon, UnitToken, FamilyGlyph, ResumeBanner, LegionFxLayer} + `useLegionDrag` (one window-listener pipeline, touch-lifted ghost, tap-to-select, long-press tips) with PURE intents in `src/use/legionDragIntent.ts` (mirrors run.ts: buy-into-twin merges, capstone twins refused, Soul Pact donor rule, relic dupes) + `useLegionFx` (flights/FLIP, `incomingKeys`, `twinPulseDelay()` shared epoch, WAAPI deny/squish/pop) + `useHaptics` + `useLegionText`; tests/legion/scene (30 green). Contract additions: drop key `relics` (RelicStrip, relic cards drop there), drag ghost carries `data-drag-ghost="<key>"`; TierReveal target `{ kind: 'el', key }` (+ ghost follow; tier pill hidden for 'el'). Reroll sits left of FIGHT (not in the shop row) so 5 cards + relic fit 320 px. i18n `legion.*` (+ reuses `continue`, `options.title`). OPEN (not scene-ui): `useSound.playSound` still gates on MIW `tutorialActive`, which is true on every fresh profile ⇒ all SFX except the reveal sting are silent in run 1.
- 2026-09-23 — meta: components/legion/meta/{RunEndModal, GarrisonReportModal, SecondChanceOffer, AdRerollButton, LeagueBadge, MetaButtons, LegionCodexModal} + new {LeagueEmblem, LeaderboardModal, RewardButton, FeatureGlyph, metaText.ts}; `useLegionMeta` (run-end ledger + view, war-chest economy 12/win +100 crown, 2× claim, early unlocks via core's unlockFamily/unlockRelic, battle-pass XP from the bus, best-trophies board via reportRun + `submitBestScore`, the between-runs interstitial with capped awaits, and it OWNS the shared interstitial clock's tick: 1 s of shop/battle while !isGamePaused → `tickBreakInterstitial` — nobody else should tick it); `useGarrison` (best line of the day on round wins, 30 s heartbeat + suspend checkpoint, ≥20 min away → live tally else ≤24 local `simulateBattle` defences vs `botSide`, pending report persisted, 4/1 gold per defence won/lost); leaf `useLegionStats` + `useDailyRewards`; achievements (34, legion events, first completion reveals) + battle pass (war-chest gold, chest every 5th tier, no units) re-pointed; `BattlePass`/`DailyRewards` gain `buttonless` + `v-model:open`; platforms/leaderboard `submitBestScore` with console board id `bestTrophies` (old names aliased). CONTRACT: new key `LEGION_META_KEY = 'legion_meta'` (core owns `legion_stats`, meta's own counters + run ledger live here). en.ts: `legionMeta.*` + t12–t20 renamed per GDD §3. DEV hook `window.__legionMeta` (previewRunEnd / closePreview / stats / legion). tests/legion/meta (49 green) + updated useBattlePass / battlePassUnitReward / achievementsOrder; vue-tsc 0 errors.
- 2026-09-23 — (main) integration fixes: `useSound` no longer gates SFX on MIW's dormant coach-mark
  tutorial (every SFX was silent on a fresh profile); `TierRevealFx` decoupled from it too (fixed
  z 71, bench labels below / line labels above); `useAds` hard ceilings on every ad await
  (rewarded 90 s → no grant, interstitial 75 s) + `tests/platforms/useAdsCeiling.test.ts`; seeded
  leaderboard restated in best TROPHIES (`scripts/leaderboard-seed.mjs`, peak quit at 2 trophies =
  run 1's first loss) and copied over the stale MIW snapshot; the interstitial pacing clock is
  ticked by `useLegionMeta` ONLY (the arena must not tick it).
- 2026-09-23 — arena: `LegionArena` (self-driving per §3.2c, `defineExpose({ rootEl })`) + components/legion/arena/{ArenaBackdrop, ArenaUnit, ArenaFilters, LineView, BattleView, VsBanner, ResultBanner, arenaLook, arenaSfx, arenaParticles, fxClock, battleDirector, arenaTypes, arenaSources} + DEV `/legion-arena-lab` (15 presets incl. every boss, drag-highlight preview, 0.25–2×, step, recap-hold, walk-back; `window.__arenaLab`) + tests/legion/arena (29 green); vue-tsc 0. Verified in a real browser (lab + `/` at 390×844 and 844×390: shop line → FIGHT → intro/vs → fight → banner → one `finishBattle` → recap → walk-back; mid-battle reload replays, recap reload holds; modal pause freezes; 2× reveals in battle 2 and persists). Renderer follows battle.ts RENDERER NOTES (feet vs body height, sim-timed meteor falls + black holes, `tell`/`burrowed` boss specials, slime births). Killing blow in slow-mo via a deterministic look-ahead copy of the battle (`factory` = createBattle). Painted `legion-arena-*` fitted per painting (ember/stone horizon ≈ 50 % → 1.5× + anchored low; others plain cover) so y 34–70 stands on ground at every aspect. Deviations: reload passes `run.battleInputs` as the replay when non-empty (core clears them on resume, so normally none); HP bars sit one chip-row below the top edge (the scene's TraitChips/RelicStrip ride it); player trait chips are the scene's, the arena pops the ENEMY's; `meteorCast` is emitted by core's `recordMeteor`, not the arena. Never ticks the interstitial clock.
- 2026-09-23 — (main) phase 2: all 20 locales translated (262 new keys + codex t12–t20), pinned by
  `tests/legion/i18nParity.test.ts` (keys, no extras, interpolation slots, no blanks — 81/81).
  Dormant MIW engine removed from the Legions graph: App.vue installs the "cmarc" unlock from the new
  leaf `useDebugUnlock.ts` (no more `useCheats()` → useBattle/useEpicGame at boot); TierRevealFx reads
  the legacy grid through `setRevealGridProbe` instead of importing usePrismGame. Arena units ~25%
  larger in portrait (`--u` / `uPx` min(17.5cqw, 21cqh)), portal 40cqmin. Store copy + README rewritten.
  Verified (prod build, own ports, title-checked): fresh first run end-to-end with 0 console errors at
  390×844 / 320×658 / 844×390; 7-round autoplay (forgiven R3 near-miss, R5 boss + relic, R7 heart
  lost); shop idle 60 fps at 4× CPU; round-1 battle ~46 fps at 4× CPU → perf pass delegated.
- 2026-09-24 — (main) `art-style.md` added: the binding art reference (three loudness layers, character /
  backdrop / VFX / icon / UI rules, family + league + UI colour tokens, sizes & pipeline, review checklist,
  known deviations). Keep it in agreement with `STYLE` / `STYLE_BACKDROP` in `src/game/artSheet.ts`.
- 2026-09-24 — (perf) measured pass, see `PERF-LEDGER.md`: idle shop main thread 868 → 216 ms/s at 4× CPU
  (ParticleCanvas sleeps with no live particles; looping shop glows moved to compositor-only
  animations). Battle frames cost ~25 ms at 4× spread evenly over units / statuses / VFX / numbers —
  no hot spot; ≥55 fps at 4× needs the battle WORLD drawn into one canvas (DOM kept for HUD + banners).
  OPEN DECISION for the user. (main) obfuscator now excludes `use/lessons/runWorld.ts` and
  `use/useFeatureRevealRules.ts` (their lazy imports broke in obfuscated builds → lessons fell back to
  the saved run); verified clean on an obfuscated production build.
- 2026-09-24 — (main) art pass through the pipeline: 7 icon/decal sets (league badges, family glyphs, HUD
  icons, result emblems, meta icons, status sprites, ground decals — 52 files), 8 VFX (water flight + splash,
  heal, regrow, frost nova, revive, summon, execute), the black hole as one painted vortex spun in code,
  and the fighter-2 ink repaint. Every return reviewed; 9 rejected and re-rolled (placeholder traces, panel
  borders, style-ref subject leaks, translucent fades). 154/154 catalogue slots painted. Rules folded into
  `art-style.md` §12 and the manifest's STYLE_FX. Desk: multi-attachment finish refs, daily cap 120.
- 2026-09-24 — (main) sound pass: 93 new synthesised SFX in D major / B minor (`pnpm sfx:legion`, QA gate
  `pnpm sfx:qa`), 0 placeholders/duplicates across the 99 names the game triggers (pinned by
  `tests/legionSfxShipped.test.ts`), merge chime on a musical rank ladder (`legionSfxPitch.ts`).
  Legions Theme: 38 bars / 87.7 s / 104 BPM seamless loop, composed in code (`scripts/music/compose.mjs`),
  rendered with MuseScore_General (MIT) via spessasynth_core + own synthesis, mastered −16 LUFS; gapless
  Web Audio loop (`musicLoop.ts`), default track, loudness-matched music bed at −47 LUFS in game.
- 2026-09-24 — (main) Worker DEPLOYED: merge-legions-leaderboard.rodent-race.workers.dev, new D1
  9a83abf8-… (MIW's DB untouched), schema + ghost migration applied, smoke-tested and wiped; `.env`
  VITE_LEADERBOARD_URL / VITE_GHOST_URL restored (Poki / Yandex / Playgama stay blank). Verified on a
  production build: CSP connect-src carries the origin, a first-round win POSTs /score → 200, 0 errors.
  Skills harvested: art-generation-pipeline, web-game-performance-optimize, new-web-game-playbook,
  leaderboard-badge, casual-game-onboarding-player-optimization.
- 2026-09-24 — (main) leaderboard → HUD: the meta-stack leaderboard button and `LeaderboardModal` are
  gone (plus the modal's `legionMeta.leaderboard.*` copy in all 21 locales). The rank lives in the HUD
  as `RankBadge variant="chip"` left of the league badge, always on once `leaderboard` is revealed,
  with a pre-drawn gold bloom + rising chevron when the placing improves (opacity/transform only).
  Placement is MEASURED (ResizeObserver): in the row where it fits (desktop, landscape, tablets, 390 px
  portrait), otherwise tucked — hanging from behind the league badge over the arena's top strip (a
  portrait row is 56 px short at 430 wide with a five-digit rank). Tests: tests/legion/meta/hudRank,
  tests/leaderboard/rankBadge (chip, tucked, glow).
- 2026-09-24 — (ux-fix) two currencies, the Armory, viewport-safe tips, wordless traits + rank diamonds.
  WAR CHEST (`epic_coins`) wears the painted chest on royal violet everywhere (art-style §4 "war chest",
  `IconWarChest`, `CoinBadge variant="chest"`, `spawnCoinExplosion({ variant: 'warChest' })` violet gems,
  RewardButton coin-mode price; `warChest` prop on AchievementsModal/BattlePass/DailyRewards — MIW keeps the
  coin); the coin is round gold only. ARMORY: `ArmoryModal` from a MetaButtons entry (chest + balance plate,
  dot when affordable), pure `game/legion/armory.ts` (prices moved there, re-exported by useLegionMeta):
  every locked family/relic with price AND free route, flap-flip + gems + sparks on buy, nothing sold that
  the free route already earned. Contract: FeatureId `armory` (reveal: chest can afford the cheapest
  unlock OR first run end), LessonWorld `warChest` + profile unlock lists, LegionEvent `traitEffect` /
  `metaOpen`, LessonAnchor `trait-chip-<f>` / `armory-btn` / `fighter-<slot>` / `entity-<id>`, `x~pips`
  anchor part. TIPS: `use/tipPlacement.ts` (measure → clamp 8 px inside the safe viewport → flip → arrow
  on anchor) for the FX-layer tip (trait chips, relics, long-press) and the LeagueBadge popover (now on
  <body>); verified DE at 1280×800/1920×1080/390×844/320×658/844×390. LESSONS: retired `trait`; new
  `traitHint`/`traitHint4` (anticipation, pips 1/2 · 3/4), `traitOn-<f>` (effect glyph big, thread),
  `traitFx-<f>` (battle payoff via `lessons/battleTap.ts` ← BattleView + `lessons/traitEffects.ts`
  scanner), `rank` (+ the same pip fusion inside the NEW UNIT label), `rankOffer`, `rankBattle`, `armory`
  (first war-chest gold; the chest badge swells when the gems land); chip ignition now flashes the effect
  glyph (`TraitEffectGlyph`). Rank diamonds legible (≥ 4.5 px, ink edge, dark rimmed plate; arena pips on a
  plate; codex shows diamonds). Coin-mode free reroll is `stacked` (fits the 56 px slot at 320). i18n: 19
  keys in all 21 locales. Tests: lessons/traitRankLessons, lessons/traitEffects, scene/tipPlacement,
  meta/armory, revealRules armory. OPEN: an Armory purchase mid-run joins the pool from the next shop
  roll (core reads the profile per roll) — families/relics are power-balanced, but say if unlocks should
  wait for the next run.
- 2026-09-24 — (main) evolution lines designed: 8 families × 5 stages drawn in code
  (`src/game/legion/evolution/**`, bible `docs/evolution-bible.md`, DEV panel `/#/units`); NOT wired to
  gameplay yet — the switch (5 ranks/family, new art keys, codex, i18n names, balance) waits for the user's
  approval + the paint pass (bible §7). Mute button got an accessible name (`options.mute/unmute`, 21 locales)
  after the painted horn replaced its emoji text.
